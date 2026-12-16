package com.agroai.service;

import com.agroai.monitoring.MonitoringAuthorizationService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Generates dashboard-only measurements. This service never reads or writes telemetry storage. */
@Service
public class DemoTelemetryService {
    private static final long REFRESH_INTERVAL_SECONDS = 20;
    private final MonitoringAuthorizationService authorization;
    private final Clock clock;

    @Autowired
    public DemoTelemetryService(MonitoringAuthorizationService authorization) {
        this(authorization, Clock.systemUTC());
    }

    DemoTelemetryService(MonitoringAuthorizationService authorization, Clock clock) {
        this.authorization = authorization;
        this.clock = clock;
    }

    public Map<String, Object> snapshot(String farmId, String fieldId, String uid) {
        authorization.requireReadAccess(farmId, fieldId, uid);
        long now = clock.instant().toEpochMilli();
        long fieldOffset = Integer.toUnsignedLong((farmId + ":" + fieldId).hashCode());
        double time = now / 1000.0;

        List<Map<String, Object>> measurements = List.of(
                measurement("TEMPERATURE", wave(24.0, 3.5, time, fieldOffset, 7200), "°C"),
                measurement("HUMIDITY", wave(68.0, 12.0, time, fieldOffset, 5400), "%"),
                measurement("NITROGEN", wave(88.0, 18.0, time, fieldOffset, 10800), "mg/kg"),
                measurement("PHOSPHORUS", wave(42.0, 9.0, time, fieldOffset, 12600), "mg/kg"),
                measurement("POTASSIUM", wave(156.0, 28.0, time, fieldOffset, 14400), "mg/kg"),
                measurement("PH", wave(6.4, 0.35, time, fieldOffset, 16200), "pH"),
                measurement("RAINFALL", wave(3.0, 2.5, time, fieldOffset, 3600), "mm")
        );

        Map<String, Object> snapshot = new LinkedHashMap<>();
        snapshot.put("farmId", farmId);
        snapshot.put("fieldId", fieldId);
        snapshot.put("source", "SIMULATED");
        snapshot.put("isDemo", true);
        snapshot.put("generatedAtEpochMs", now);
        snapshot.put("refreshIntervalSeconds", REFRESH_INTERVAL_SECONDS);
        snapshot.put("measurements", measurements);
        return snapshot;
    }

    private static Map<String, Object> measurement(String type, double value, String unit) {
        return Map.of("measurementType", type, "value", value, "unit", unit, "source", "SIMULATED", "isDemo", true);
    }

    private static double wave(double center, double amplitude, double seconds, long offset, long periodSeconds) {
        double phase = ((seconds + offset % periodSeconds) % periodSeconds) / periodSeconds * Math.PI * 2;
        return Math.round((center + amplitude * Math.sin(phase)) * 100.0) / 100.0;
    }
}
