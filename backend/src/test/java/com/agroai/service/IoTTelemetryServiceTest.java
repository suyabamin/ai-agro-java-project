package com.agroai.service;

import com.agroai.config.FirebaseConfig;
import com.agroai.dto.IoTTelemetryRequest;
import com.agroai.model.Field;
import com.agroai.model.FieldSource;
import com.agroai.model.FieldStatus;
import com.agroai.monitoring.MonitoringAuthorizationService;
import com.agroai.repository.FieldMonitoringRepository;
import com.agroai.repository.FieldRepository;
import com.agroai.repository.IoTDeviceRepository;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class IoTTelemetryServiceTest {
    @Test
    void validRegisteredIotSampleUsesExistingFieldTelemetryStore() {
        var monitoring = mock(FieldMonitoringRepository.class);
        var fields = mock(FieldRepository.class);
        var auth = mock(MonitoringAuthorizationService.class);
        Field field = new Field("farm-1--plot-a", "plot-a", "farm-1", "Plot A", 1.0);
        field.setSource(FieldSource.AUTOMATIC_IOT);
        when(auth.requireDeviceWriteAccess("farm-1", "farm-1--plot-a")).thenReturn(field);
        when(monitoring.find(eq("soil_telemetry"), anyString())).thenReturn(Optional.empty());
        var service = new SoilTelemetryService(monitoring, auth, fields, null);

        var saved = service.submitFromIoTDevice("farm-1", "farm-1--plot-a", "dev-a",
                new IoTTelemetryRequest("sample-1", Instant.now().minusSeconds(1), 42.0));

        assertEquals(1, saved.size());
        assertEquals("farm-1--plot-a", saved.get(0).get("fieldId"));
        assertEquals("device:dev-a", saved.get(0).get("submittedByUid"));
        assertEquals("SOIL_MOISTURE", saved.get(0).get("measurementType"));
        assertEquals(42.0, saved.get(0).get("rawValue"));
        verify(monitoring).createWithActivity(eq("soil_telemetry"), anyString(), anyMap(), anyMap());
        verify(auth).requireDeviceWriteAccess("farm-1", "farm-1--plot-a");
    }

    @Test
    void rejectsCrossFarmAndRegularFieldAndInvalidSensorReadings() {
        var monitoring = mock(FieldMonitoringRepository.class);
        var fields = mock(FieldRepository.class);
        var auth = mock(MonitoringAuthorizationService.class);
        var service = new SoilTelemetryService(monitoring, auth, fields, null);
        var sample = new IoTTelemetryRequest("sample-1", Instant.now(), 42.0);
        when(auth.requireDeviceWriteAccess("farm-2", "farm-1--plot-a")).thenThrow(new RuntimeException("cross farm"));
        when(auth.requireDeviceWriteAccess("farm-1", "farm-1--plot-a")).thenThrow(new RuntimeException("regular or inactive field"));
        assertThrows(RuntimeException.class, () -> service.submitFromIoTDevice("farm-2", "farm-1--plot-a", "dev-a", sample));
        assertThrows(RuntimeException.class, () -> service.submitFromIoTDevice("farm-1", "farm-1--plot-a", "dev-a", sample));

        reset(auth);
        when(auth.requireDeviceWriteAccess("farm-1", "farm-1--plot-a")).thenReturn(
                new Field("farm-1--plot-a", "plot-a", "farm-1", "Plot A", 1.0));
        var invalid = new IoTTelemetryRequest("sample-2", Instant.now(), 101.0);
        assertThrows(IllegalArgumentException.class, () -> service.submitFromIoTDevice("farm-1", "farm-1--plot-a", "dev-a", invalid));
        verify(monitoring, never()).createWithActivity(anyString(), anyString(), anyMap(), anyMap());
    }
}
