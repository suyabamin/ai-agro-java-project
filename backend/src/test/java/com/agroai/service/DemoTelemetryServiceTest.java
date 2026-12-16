package com.agroai.service;

import com.agroai.monitoring.MonitoringAuthorizationService;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class DemoTelemetryServiceTest {
    private static final long NOW = 1_766_000_000_000L;

    @Test
    void returnsOnlyClearlyMarkedBoundedFieldSpecificDashboardMeasurements() {
        MonitoringAuthorizationService authorization = mock(MonitoringAuthorizationService.class);
        DemoTelemetryService service = new DemoTelemetryService(authorization,
                Clock.fixed(Instant.ofEpochMilli(NOW), ZoneOffset.UTC));

        Map<String, Object> snapshot = service.snapshot("farm-1", "field-a", "user-a");
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> measurements = (List<Map<String, Object>>) snapshot.get("measurements");

        assertEquals("SIMULATED", snapshot.get("source"));
        assertEquals(Boolean.TRUE, snapshot.get("isDemo"));
        assertEquals("farm-1", snapshot.get("farmId"));
        assertEquals("field-a", snapshot.get("fieldId"));
        assertEquals(NOW, snapshot.get("generatedAtEpochMs"));
        assertEquals(7, measurements.size());
        assertTrue(measurements.stream().allMatch(m -> "SIMULATED".equals(m.get("source")) && Boolean.TRUE.equals(m.get("isDemo"))));
        assertEquals(List.of("TEMPERATURE", "HUMIDITY", "NITROGEN", "PHOSPHORUS", "POTASSIUM", "PH", "RAINFALL"),
                measurements.stream().map(m -> String.valueOf(m.get("measurementType"))).toList());
        assertTrue(measurements.stream().allMatch(m -> inRange(String.valueOf(m.get("measurementType")), ((Number) m.get("value")).doubleValue())));
        verify(authorization).requireReadAccess("farm-1", "field-a", "user-a");
        verifyNoMoreInteractions(authorization);
    }

    @Test
    void authorizesEachRequestedFieldBeforeProducingValues() {
        MonitoringAuthorizationService authorization = mock(MonitoringAuthorizationService.class);
        when(authorization.requireReadAccess("farm-1", "private-field", "outsider"))
                .thenThrow(new SecurityException("denied"));
        DemoTelemetryService service = new DemoTelemetryService(authorization,
                Clock.fixed(Instant.ofEpochMilli(NOW), ZoneOffset.UTC));

        assertThrows(SecurityException.class, () -> service.snapshot("farm-1", "private-field", "outsider"));
        verify(authorization).requireReadAccess("farm-1", "private-field", "outsider");
    }

    private boolean inRange(String type, double value) {
        return switch (type) {
            case "TEMPERATURE" -> value >= 20 && value <= 28;
            case "HUMIDITY" -> value >= 55 && value <= 81;
            case "NITROGEN" -> value >= 68 && value <= 108;
            case "PHOSPHORUS" -> value >= 32 && value <= 52;
            case "POTASSIUM" -> value >= 125 && value <= 187;
            case "PH" -> value >= 6 && value <= 6.8;
            case "RAINFALL" -> value >= 0 && value <= 6;
            default -> false;
        };
    }
}
