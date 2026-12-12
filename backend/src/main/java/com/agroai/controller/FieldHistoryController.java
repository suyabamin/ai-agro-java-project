package com.agroai.controller;

import com.agroai.dto.ApiResponse;
import com.agroai.dto.CursorPageResponse;
import com.agroai.monitoring.ImageStorage;
import com.agroai.monitoring.MonitoringResponseSanitizer;
import com.agroai.repository.CursorPage;
import com.agroai.security.FirebaseUserDetails;
import com.agroai.service.DiseaseAnalysisService;
import com.agroai.service.FieldUploadHistoryService;
import com.agroai.util.CursorPagination;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;
import java.util.concurrent.TimeUnit;

/**
 * Field-scoped permanent history endpoints for Agricultural Field Data uploads
 * and Disease Detection history + authorized media delivery.
 */
@RestController
@RequestMapping("/api/v1/farms/{farmId}/fields/{fieldId}")
public class FieldHistoryController {

    private final FieldUploadHistoryService uploadHistory;
    private final DiseaseAnalysisService diseaseAnalysis;

    public FieldHistoryController(FieldUploadHistoryService uploadHistory,
                                  DiseaseAnalysisService diseaseAnalysis) {
        this.uploadHistory = uploadHistory;
        this.diseaseAnalysis = diseaseAnalysis;
    }

    @GetMapping("/uploads")
    public ResponseEntity<ApiResponse<CursorPageResponse<Map<String, Object>>>> listUploads(
            @PathVariable String farmId,
            @PathVariable String fieldId,
            @RequestParam(required = false) String cursor,
            @RequestParam(required = false) Integer size,
            @RequestParam(required = false) String destination,
            @RequestParam(required = false) String dataType,
            @RequestParam(required = false) Long fromEpochMs,
            @RequestParam(required = false) Long toEpochMs,
            @AuthenticationPrincipal FirebaseUserDetails user) {
        CursorPage<Map<String, Object>> page = MonitoringResponseSanitizer.sanitizePage(
                uploadHistory.list(farmId, fieldId, user.getUid(), cursor, size, destination, dataType, fromEpochMs, toEpochMs));
        return ResponseEntity.ok(ApiResponse.success(response(page, size), "Field upload history retrieved"));
    }

    @GetMapping("/uploads/{recordId}")
    public ResponseEntity<ApiResponse<Map<String, Object>>> getUploadRecord(
            @PathVariable String farmId,
            @PathVariable String fieldId,
            @PathVariable String recordId,
            @AuthenticationPrincipal FirebaseUserDetails user) {
        Map<String, Object> record = MonitoringResponseSanitizer.sanitizeRecord(
                uploadHistory.get(farmId, fieldId, recordId, user.getUid()));
        return ResponseEntity.ok(ApiResponse.success(record, "Field upload record retrieved"));
    }

    @GetMapping("/uploads/{recordId}/content")
    public ResponseEntity<ByteArrayResource> getUploadContent(
            @PathVariable String farmId,
            @PathVariable String fieldId,
            @PathVariable String recordId,
            @AuthenticationPrincipal FirebaseUserDetails user) {
        ImageStorage.StoredImage file = uploadHistory.content(farmId, fieldId, recordId, user.getUid());
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(file.contentType()))
                .cacheControl(CacheControl.maxAge(300, TimeUnit.SECONDS).cachePrivate())
                .header(HttpHeaders.CONTENT_DISPOSITION, "inline; filename=\"" + recordId + "\"")
                .header("X-Content-Type-Options", "nosniff")
                .body(new ByteArrayResource(file.content()));
    }

    @GetMapping("/disease-detections")
    public ResponseEntity<ApiResponse<CursorPageResponse<Map<String, Object>>>> listDiseaseDetections(
            @PathVariable String farmId,
            @PathVariable String fieldId,
            @RequestParam(required = false) String cursor,
            @RequestParam(required = false) Integer size,
            @RequestParam(required = false) Long fromEpochMs,
            @RequestParam(required = false) Long toEpochMs,
            @AuthenticationPrincipal FirebaseUserDetails user) {
        CursorPage<Map<String, Object>> page = MonitoringResponseSanitizer.sanitizePage(
                diseaseAnalysis.list(farmId, fieldId, user.getUid(), cursor, size, fromEpochMs, toEpochMs));
        return ResponseEntity.ok(ApiResponse.success(response(page, size), "Disease detection history retrieved"));
    }

    @GetMapping("/disease-detections/{detectionId}")
    public ResponseEntity<ApiResponse<Map<String, Object>>> getDiseaseDetection(
            @PathVariable String farmId,
            @PathVariable String fieldId,
            @PathVariable String detectionId,
            @AuthenticationPrincipal FirebaseUserDetails user) {
        Map<String, Object> record = MonitoringResponseSanitizer.sanitizeRecord(
                diseaseAnalysis.get(farmId, fieldId, detectionId, user.getUid()));
        return ResponseEntity.ok(ApiResponse.success(record, "Disease detection details retrieved"));
    }

    @GetMapping("/disease-detections/{detectionId}/image")
    public ResponseEntity<ByteArrayResource> getDiseaseDetectionImage(
            @PathVariable String farmId,
            @PathVariable String fieldId,
            @PathVariable String detectionId,
            @AuthenticationPrincipal FirebaseUserDetails user) {
        ImageStorage.StoredImage image = diseaseAnalysis.getAnalysisImage(farmId, fieldId, detectionId, user.getUid());
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(image.contentType()))
                .cacheControl(CacheControl.maxAge(300, TimeUnit.SECONDS).cachePrivate())
                .header("X-Content-Type-Options", "nosniff")
                .body(new ByteArrayResource(image.content()));
    }

    private static <T> CursorPageResponse<T> response(CursorPage<T> page, Integer requestedSize) {
        int size = CursorPagination.validatePageSize(requestedSize);
        return CursorPageResponse.map(page, size, value -> value, CursorPagination::encode);
    }
}
