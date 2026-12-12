package com.agroai.controller;

import com.agroai.dto.ApiResponse;
import com.agroai.dto.CursorPageResponse;
import com.agroai.monitoring.MonitoringResponseSanitizer;
import com.agroai.repository.CursorPage;
import com.agroai.security.FirebaseUserDetails;
import com.agroai.service.AgriculturalAnalysisService;
import com.agroai.service.DiseaseAnalysisService;
import com.agroai.service.SoilTelemetryService;
import com.agroai.util.CursorPagination;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

/**
 * Farm-level monitoring aggregation controller.
 * Provides high-efficiency batch retrieval of latest field-wise telemetry, AI agronomic decisions,
 * and disease analyses, avoiding N+1 requests from dashboard clients.
 */
@RestController
@RequestMapping("/api/v1/farms/{farmId}/monitoring")
public class FarmMonitoringController {

    private final AgriculturalAnalysisService agriculturalAnalysis;
    private final SoilTelemetryService telemetry;
    private final DiseaseAnalysisService diseaseAnalysis;

    public FarmMonitoringController(AgriculturalAnalysisService agriculturalAnalysis,
                                    SoilTelemetryService telemetry) {
        this(agriculturalAnalysis, telemetry, null);
    }

    @Autowired
    public FarmMonitoringController(AgriculturalAnalysisService agriculturalAnalysis,
                                    SoilTelemetryService telemetry,
                                    DiseaseAnalysisService diseaseAnalysis) {
        this.agriculturalAnalysis = agriculturalAnalysis;
        this.telemetry = telemetry;
        this.diseaseAnalysis = diseaseAnalysis;
    }

    /**
     * Retrieves the latest persisted agricultural AI decision for each active field under this farm.
     * Accessible to active farm members (owners, managers, assigned farmers).
     */
    @GetMapping("/agricultural-analyses/latest")
    public ResponseEntity<ApiResponse<Map<String, Map<String, Object>>>> getLatestAgriculturalAnalyses(
            @PathVariable String farmId,
            @AuthenticationPrincipal FirebaseUserDetails user) {
        Map<String, Map<String, Object>> latest = agriculturalAnalysis.getLatestForFarm(farmId, user.getUid());
        return ResponseEntity.ok(ApiResponse.success(latest, "Latest agricultural analyses retrieved"));
    }

    /**
     * Retrieves paginated crop leaf disease analyses across all authorized fields of the farm,
     * optionally filtered to a specific fieldId.
     */
    @GetMapping("/disease-analyses")
    public ResponseEntity<ApiResponse<CursorPageResponse<Map<String, Object>>>> listFarmDiseaseAnalyses(
            @PathVariable String farmId,
            @RequestParam(required = false) String fieldId,
            @RequestParam(required = false) String cursor,
            @RequestParam(required = false) Integer size,
            @AuthenticationPrincipal FirebaseUserDetails user) {
        CursorPage<Map<String, Object>> page = diseaseAnalysis != null
                ? MonitoringResponseSanitizer.sanitizePage(diseaseAnalysis.listForFarm(farmId, user.getUid(), fieldId, cursor, size))
                : new CursorPage<>(List.of(), null, false);
        int validatedSize = CursorPagination.validatePageSize(size);
        return ResponseEntity.ok(ApiResponse.success(
                CursorPageResponse.map(page, validatedSize, value -> value, CursorPagination::encode),
                "Farm disease analyses retrieved"));
    }

    /**
     * Retrieves the latest persisted crop leaf disease analysis for each active field under this farm.
     * Accessible to active farm members (owners, managers, assigned farmers).
     */
    @GetMapping("/disease-analyses/latest")
    public ResponseEntity<ApiResponse<Map<String, Map<String, Object>>>> getLatestDiseaseAnalyses(
            @PathVariable String farmId,
            @AuthenticationPrincipal FirebaseUserDetails user) {
        Map<String, Map<String, Object>> rawLatest = diseaseAnalysis != null
                ? diseaseAnalysis.getLatestForFarm(farmId, user.getUid())
                : Map.of();
        Map<String, Map<String, Object>> latest = new java.util.LinkedHashMap<>();
        rawLatest.forEach((k, v) -> latest.put(k, MonitoringResponseSanitizer.sanitizeRecord(v)));
        return ResponseEntity.ok(ApiResponse.success(latest, "Latest disease analyses retrieved"));
    }

    /**
     * Retrieves the latest telemetry readings for each active field under this farm.
     * Accessible to active farm members (owners, managers, assigned farmers).
     */
    @GetMapping("/telemetry/latest")
    public ResponseEntity<ApiResponse<Map<String, List<Map<String, Object>>>>> getLatestFarmTelemetry(
            @PathVariable String farmId,
            @AuthenticationPrincipal FirebaseUserDetails user) {
        Map<String, List<Map<String, Object>>> latest = telemetry.latestForFarm(farmId, user.getUid());
        return ResponseEntity.ok(ApiResponse.success(latest, "Latest farm telemetry retrieved"));
    }
}
