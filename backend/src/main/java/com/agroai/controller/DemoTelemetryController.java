package com.agroai.controller;

import com.agroai.dto.ApiResponse;
import com.agroai.security.FirebaseUserDetails;
import com.agroai.service.DemoTelemetryService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/** Read-only dashboard endpoint for clearly marked simulated measurements. */
@RestController
@RequestMapping("/api/v1/farms/{farmId}/fields/{fieldId}/monitoring/demo-telemetry")
public class DemoTelemetryController {
    private final DemoTelemetryService demoTelemetry;

    public DemoTelemetryController(DemoTelemetryService demoTelemetry) {
        this.demoTelemetry = demoTelemetry;
    }

    @GetMapping
    public ResponseEntity<ApiResponse<Map<String, Object>>> snapshot(
            @PathVariable String farmId,
            @PathVariable String fieldId,
            @AuthenticationPrincipal FirebaseUserDetails user) {
        return ResponseEntity.ok(ApiResponse.success(
                demoTelemetry.snapshot(farmId, fieldId, user.getUid()),
                "Simulated dashboard values retrieved"));
    }
}
