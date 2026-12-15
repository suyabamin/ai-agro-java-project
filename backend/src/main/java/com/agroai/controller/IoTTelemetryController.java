package com.agroai.controller;

import com.agroai.dto.ApiResponse;
import com.agroai.dto.IoTTelemetryRequest;
import com.agroai.service.IoTDeviceService;
import com.agroai.service.SoilTelemetryService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/iot")
public class IoTTelemetryController {
    private final IoTDeviceService devices;
    private final SoilTelemetryService telemetry;

    public IoTTelemetryController(IoTDeviceService devices, SoilTelemetryService telemetry) {
        this.devices = devices; this.telemetry = telemetry;
    }

    @PostMapping("/telemetry")
    public ResponseEntity<ApiResponse<Map<String, Object>>> ingest(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @Valid @RequestBody IoTTelemetryRequest request) {
        IoTDeviceService.DeviceIdentity identity = devices.authenticate(authorization);
        if (!request.dht11Healthy() || !request.soilSensorHealthy()) {
            devices.markSeen(identity.deviceId(), Instant.now(), request.dht11Healthy(), request.soilSensorHealthy());
            throw new IllegalArgumentException("Device reports a sensor error; readings were not stored");
        }
        var readings = telemetry.submitFromIoTDevice(identity.farmId(), identity.fieldId(), identity.deviceId(), request);
        devices.markSeen(identity.deviceId(), Instant.now(), true, true);
        return ResponseEntity.ok(ApiResponse.success(Map.of("sampleId", request.sampleId(), "acceptedReadings", readings.size()), "IoT telemetry accepted"));
    }
}
