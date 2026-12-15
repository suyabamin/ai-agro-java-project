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
        when(fields.findById("farm-1--plot-a")).thenReturn(Optional.of(field));
        when(monitoring.find(eq("soil_telemetry"), anyString())).thenReturn(Optional.empty());
        var service = new SoilTelemetryService(monitoring, auth, fields, null);

        var saved = service.submitFromIoTDevice("farm-1", "farm-1--plot-a", "dev-a",
                new IoTTelemetryRequest("sample-1", Instant.now().minusSeconds(1), 25.0, 70.0, 42.0, true, true));

        assertEquals(3, saved.size());
        assertEquals("farm-1--plot-a", saved.get(0).get("fieldId"));
        assertEquals("device:dev-a", saved.get(0).get("submittedByUid"));
        assertEquals("AIR_TEMPERATURE", saved.get(0).get("measurementType"));
        verify(monitoring, times(3)).createWithActivity(eq("soil_telemetry"), anyString(), anyMap(), anyMap());
        verifyNoInteractions(auth);
    }

    @Test
    void rejectsCrossFarmAndRegularFieldAndInvalidSensorReadings() {
        var monitoring = mock(FieldMonitoringRepository.class);
        var fields = mock(FieldRepository.class);
        var service = new SoilTelemetryService(monitoring, mock(MonitoringAuthorizationService.class), fields, null);
        Field regular = new Field("farm-1--plot-a", "plot-a", "farm-1", "Plot A", 1.0);
        when(fields.findById("farm-1--plot-a")).thenReturn(Optional.of(regular));
        var sample = new IoTTelemetryRequest("sample-1", Instant.now(), 25.0, 70.0, 42.0, true, true);
        assertThrows(RuntimeException.class, () -> service.submitFromIoTDevice("farm-2", "farm-1--plot-a", "dev-a", sample));
        assertThrows(RuntimeException.class, () -> service.submitFromIoTDevice("farm-1", "farm-1--plot-a", "dev-a", sample));

        regular.setSource(FieldSource.AUTOMATIC_IOT);
        regular.setStatus(FieldStatus.FALLOW);
        assertThrows(RuntimeException.class, () -> service.submitFromIoTDevice("farm-1", "farm-1--plot-a", "dev-a", sample));
        regular.setStatus(FieldStatus.ACTIVE);
        var invalid = new IoTTelemetryRequest("sample-2", Instant.now(), 25.0, 101.0, 42.0, true, true);
        assertThrows(IllegalArgumentException.class, () -> service.submitFromIoTDevice("farm-1", "farm-1--plot-a", "dev-a", invalid));
        verify(monitoring, never()).createWithActivity(anyString(), anyString(), anyMap(), anyMap());
    }
}
