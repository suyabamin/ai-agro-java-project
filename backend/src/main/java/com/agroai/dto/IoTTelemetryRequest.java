package com.agroai.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;

public record IoTTelemetryRequest(
        @NotBlank @Size(max = 100) String sampleId,
        @NotNull Instant observedAt,
        @NotNull Double temperatureCelsius,
        @NotNull Double relativeHumidityPercent,
        @NotNull Double soilMoisturePercent,
        boolean dht11Healthy,
        boolean soilSensorHealthy
) { }
