package com.agroai.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;

public record IoTTelemetryRequest(
        @NotBlank @Size(max = 100) String sampleId,
        @NotNull Instant observedAt,
        Double temperatureCelsius,
        Double relativeHumidityPercent,
        Double soilMoisturePercent,
        boolean dht11Healthy,
        boolean soilSensorHealthy
) { }
