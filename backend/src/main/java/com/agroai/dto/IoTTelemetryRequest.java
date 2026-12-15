package com.agroai.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Size;

import java.time.Instant;

public record IoTTelemetryRequest(
        @NotBlank @Size(max = 100) String sampleId,
        @NotNull Instant observedAt,
        @NotNull @DecimalMin("0.0") @DecimalMax("100.0") Double soilMoisturePercent
) { }
