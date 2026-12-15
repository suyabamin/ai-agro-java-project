package com.agroai.service;

import com.agroai.repository.IoTDeviceRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class IoTDeviceServiceTest {
    @Mock IoTDeviceRepository repository;

    @Test
    void createsUniqueFieldRegistrationAndAuthenticatesOnlyMatchingSecret() {
        IoTDeviceService service = new IoTDeviceService(repository);
        var first = service.register("farm-1", "farm-1--F-1");
        var second = service.register("farm-1", "farm-1--F-2");

        assertNotEquals(first.deviceId(), second.deviceId());
        assertNotEquals(first.deviceSecret(), second.deviceSecret());
        assertTrue(first.authorizationHeader().startsWith("Device " + first.deviceId() + "."));
        ArgumentCaptor<String> hash = ArgumentCaptor.forClass(String.class);
        verify(repository, times(2)).register(eq("farm-1"), anyString(), anyString(), hash.capture());
        assertNotEquals(first.deviceSecret(), hash.getAllValues().getFirst());
        assertTrue(hash.getAllValues().getFirst().startsWith("$2a$"));

        when(repository.findActive(first.deviceId())).thenReturn(Optional.of(Map.of(
                "deviceId", first.deviceId(), "farmId", "farm-1", "fieldId", "farm-1--F-1",
                "status", "ACTIVE", "secretHash", hash.getAllValues().getFirst())));
        var identity = service.authenticate(first.authorizationHeader());
        assertEquals("farm-1", identity.farmId());
        assertEquals("farm-1--F-1", identity.fieldId());
        assertThrows(IllegalArgumentException.class,
                () -> service.authenticate("Device " + first.deviceId() + ".wrong-secret"));
    }

    @Test
    void statusSeparatesRegisteredFromConnectedAndStale() {
        IoTDeviceService service = new IoTDeviceService(repository);
        when(repository.findForField("farm-1", "field-1")).thenReturn(Optional.of(Map.of(
                "deviceId", "dev-1", "status", "ACTIVE", "lastSeenAt", Instant.now().toString(),
                "sensorHealth", Map.of("DHT11", "HEALTHY", "FC-28", "HEALTHY"))));
        var connected = service.status("farm-1", "field-1");
        assertEquals("CONNECTED", connected.get("connectionStatus"));
        assertEquals("DISABLED", ((Map<?, ?>) connected.get("sensorHealth")).get("DHT11"));
        assertEquals(1, ((java.util.List<?>) connected.get("components")).size());

        when(repository.findForField("farm-1", "field-1")).thenReturn(Optional.of(Map.of(
                "deviceId", "dev-1", "status", "ACTIVE", "lastSeenAt", Instant.now().minusSeconds(180).toString())));
        assertEquals("STALE", service.status("farm-1", "field-1").get("connectionStatus"));

        when(repository.findForField("farm-1", "field-1")).thenReturn(Optional.of(Map.of(
                "deviceId", "dev-1", "status", "ACTIVE")));
        assertEquals("REGISTERED", service.status("farm-1", "field-1").get("connectionStatus"));

        when(repository.findForField("farm-1", "field-1")).thenReturn(Optional.of(Map.of(
                "deviceId", "dev-1", "status", "REVOKED")));
        assertEquals("REVOKED", service.status("farm-1", "field-1").get("registrationStatus"));

        when(repository.findForField("farm-1", "field-1")).thenReturn(Optional.of(Map.of(
                "deviceId", "dev-1", "status", "PENDING")));
        assertEquals("RECOVERY_REQUIRED", service.status("farm-1", "field-1").get("registrationStatus"));
    }
}
