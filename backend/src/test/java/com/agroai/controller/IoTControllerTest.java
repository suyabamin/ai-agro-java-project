package com.agroai.controller;

import com.agroai.dto.CreateFieldRequest;
import com.agroai.dto.FieldResponseDTO;
import com.agroai.dto.IoTTelemetryRequest;
import com.agroai.model.Field;
import com.agroai.security.FirebaseUserDetails;
import com.agroai.service.FieldService;
import com.agroai.service.IoTDeviceService;
import com.agroai.service.SoilTelemetryService;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.junit.jupiter.api.Test;
import org.springframework.http.converter.json.MappingJackson2HttpMessageConverter;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.time.Instant;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class IoTControllerTest {
    @Test
    void IoTFieldCreationAndProvisioningAreRestrictedToFarmOwners() throws Exception {
        var create = IoTFieldController.class.getMethod("create", String.class, CreateFieldRequest.class, FirebaseUserDetails.class);
        assertEquals("@farmSecurity.isFarmOwner(authentication, #farmId)", create.getAnnotation(PreAuthorize.class).value());
    }

    @Test
    void IoTFieldCreationReturnsSecretOnlyInCreationResponse() {
        FieldService fields = mock(FieldService.class);
        IoTDeviceService devices = mock(IoTDeviceService.class);
        var controller = new IoTFieldController(fields, devices);
        var request = new CreateFieldRequest("plot-1", "Plot One", null, null, null, 1.0, null);
        var user = new FirebaseUserDetails("owner-1", "owner@example.test", "Owner", true, Map.of());
        FieldResponseDTO field = FieldResponseDTO.fromEntity(new Field("farm-1--plot-1", "plot-1", "farm-1", "Plot One", 1.0));
        var provision = new IoTDeviceService.Provisioning("dev-1", "secret-once", "Device dev-1.secret-once", "/api/v1/iot/telemetry", 20);
        when(devices.prepareRegistration("farm-1", "farm-1--plot-1")).thenReturn(provision);
        when(fields.createIoTField("farm-1", request, user)).thenReturn(field);

        var response = controller.create("farm-1", request, user);

        assertEquals(201, response.getStatusCode().value());
        assertEquals("secret-once", ((Map<?, ?>) response.getBody().getData().get("provisioning")).get("deviceSecret"));
        verify(fields).createIoTField("farm-1", request, user);
        verify(devices).activateRegistration("farm-1", "farm-1--plot-1", "dev-1");
        verify(devices, never()).status(anyString(), anyString());
    }

    @Test
    void failedIoTFieldCreationCancelsOnlyThePendingRegistration() {
        FieldService fields = mock(FieldService.class);
        IoTDeviceService devices = mock(IoTDeviceService.class);
        var controller = new IoTFieldController(fields, devices);
        var request = new CreateFieldRequest("plot-1", "Plot One", null, null, null, 1.0, null);
        var user = new FirebaseUserDetails("owner-1", "owner@example.test", "Owner", true, Map.of());
        var provision = new IoTDeviceService.Provisioning("dev-1", "secret-once", "Device dev-1.secret-once", "/api/v1/iot/telemetry", 20);
        when(devices.prepareRegistration("farm-1", "farm-1--plot-1")).thenReturn(provision);
        when(fields.createIoTField("farm-1", request, user)).thenThrow(new IllegalArgumentException("field exists"));

        assertThrows(IllegalArgumentException.class, () -> controller.create("farm-1", request, user));
        verify(devices).cancelPendingRegistration("farm-1", "farm-1--plot-1", "dev-1");
        verify(devices, never()).revoke(anyString(), anyString());
        verify(devices, never()).activateRegistration(anyString(), anyString(), anyString());
    }

    @Test
    void telemetryUsesRegisteredFieldAndRejectsDeviceAuthenticationFailure() {
        IoTDeviceService devices = mock(IoTDeviceService.class);
        SoilTelemetryService telemetry = mock(SoilTelemetryService.class);
        var controller = new IoTTelemetryController(devices, telemetry);
        var request = new IoTTelemetryRequest("sample-1", Instant.now(), 25.0, 70.0, 42.0, true, true);
        when(devices.authenticate("Device dev-1.secret")).thenReturn(new IoTDeviceService.DeviceIdentity("dev-1", "farm-1", "farm-1--plot-1"));
        when(telemetry.submitFromIoTDevice("farm-1", "farm-1--plot-1", "dev-1", request)).thenReturn(List.of(Map.of("measurementType", "AIR_TEMPERATURE")));

        var response = controller.ingest("Device dev-1.secret", request);
        assertEquals(1, response.getBody().getData().get("acceptedReadings"));
        verify(devices).markSeen(eq("dev-1"), any(Instant.class), eq(true), eq(true));

        when(devices.authenticate("Device unknown.secret")).thenThrow(new IllegalArgumentException("invalid"));
        assertThrows(IllegalArgumentException.class, () -> controller.ingest("Device unknown.secret", request));
        verify(telemetry, never()).submitFromIoTDevice(eq("farm-x"), anyString(), anyString(), any());
    }

    @Test
    void telemetryContractWorksOverLocalHttpAndProductionHttpsTransports() throws Exception {
        IoTDeviceService devices = mock(IoTDeviceService.class);
        SoilTelemetryService telemetry = mock(SoilTelemetryService.class);
        var controller = new IoTTelemetryController(devices, telemetry);
        var request = new IoTTelemetryRequest("sample-local-1", Instant.now(), 24.5, 68.0, 41.0, true, true);
        var identity = new IoTDeviceService.DeviceIdentity("dev-1", "farm-1", "farm-1--plot-1");
        when(devices.authenticate("Device dev-1.secret")).thenReturn(identity);
        when(telemetry.submitFromIoTDevice("farm-1", "farm-1--plot-1", "dev-1", request)).thenReturn(List.of(
                Map.of("measurementType", "AIR_TEMPERATURE"),
                Map.of("measurementType", "RELATIVE_HUMIDITY"),
                Map.of("measurementType", "SOIL_MOISTURE")));
        ObjectMapper mapper = new ObjectMapper().registerModule(new JavaTimeModule());
        MockMvc mvc = MockMvcBuilders.standaloneSetup(controller)
                .setMessageConverters(new MappingJackson2HttpMessageConverter(mapper))
                .build();

        for (boolean secure : List.of(false, true)) {
            mvc.perform(post("/api/v1/iot/telemetry").secure(secure)
                            .header("Authorization", "Device dev-1.secret")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(mapper.writeValueAsString(request)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.success").value(true))
                    .andExpect(jsonPath("$.data.sampleId").value("sample-local-1"))
                    .andExpect(jsonPath("$.data.acceptedReadings").value(3));
        }
        verify(devices, times(2)).authenticate("Device dev-1.secret");
        verify(telemetry, times(2)).submitFromIoTDevice("farm-1", "farm-1--plot-1", "dev-1", request);
    }

    @Test
    void reportsSensorFaultWithoutPersistingFakeReadings() {
        IoTDeviceService devices = mock(IoTDeviceService.class);
        SoilTelemetryService telemetry = mock(SoilTelemetryService.class);
        var controller = new IoTTelemetryController(devices, telemetry);
        var request = new IoTTelemetryRequest("sample-error", Instant.now(), null, null, null, false, true);
        when(devices.authenticate("Device dev-1.secret")).thenReturn(new IoTDeviceService.DeviceIdentity("dev-1", "farm-1", "field-1"));

        assertThrows(IllegalArgumentException.class, () -> controller.ingest("Device dev-1.secret", request));
        verify(devices).markSeen(eq("dev-1"), org.mockito.ArgumentMatchers.any(Instant.class), eq(false), eq(true));
        verifyNoInteractions(telemetry);
    }
}
