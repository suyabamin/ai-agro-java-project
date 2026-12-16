package com.agroai.service;

import com.agroai.dto.SubmitTelemetryRequest;
import com.agroai.exception.UnauthorizedResourceAccessException;
import com.agroai.model.Field;
import com.agroai.model.FieldStatus;
import com.agroai.model.FieldSource;
import com.agroai.monitoring.MonitoringActivity;
import com.agroai.monitoring.MonitoringAuthorizationService;
import com.agroai.repository.CursorPage;
import com.agroai.repository.FieldMonitoringRepository;
import com.agroai.repository.FieldRepository;
import com.agroai.util.CursorPagination;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
public class SoilTelemetryService {
    private final FieldMonitoringRepository repository;
    private final MonitoringAuthorizationService authorization;
    private final FieldRepository fieldRepository;
    private final FieldUploadHistoryService uploadHistoryService;
    private final AgriculturalAnalysisService agriculturalAnalysisService;

    public SoilTelemetryService(FieldMonitoringRepository repository, MonitoringAuthorizationService authorization) {
        this(repository, authorization, null, null);
    }

    public SoilTelemetryService(FieldMonitoringRepository repository,
                                MonitoringAuthorizationService authorization,
                                FieldRepository fieldRepository) {
        this(repository, authorization, fieldRepository, null);
    }

    public SoilTelemetryService(FieldMonitoringRepository repository,
                                MonitoringAuthorizationService authorization,
                                @Autowired(required = false) FieldRepository fieldRepository,
                                @Autowired(required = false) FieldUploadHistoryService uploadHistoryService) {
        this(repository, authorization, fieldRepository, uploadHistoryService, null);
    }

    @Autowired
    public SoilTelemetryService(FieldMonitoringRepository repository,
                                MonitoringAuthorizationService authorization,
                                @Autowired(required = false) FieldRepository fieldRepository,
                                @Autowired(required = false) FieldUploadHistoryService uploadHistoryService,
                                @Autowired(required = false) AgriculturalAnalysisService agriculturalAnalysisService) {
        this.repository = repository;
        this.authorization = authorization;
        this.fieldRepository = fieldRepository;
        this.uploadHistoryService = uploadHistoryService;
        this.agriculturalAnalysisService = agriculturalAnalysisService;
    }

    public Map<String, Object> submit(String farmId, String fieldId, String uid, SubmitTelemetryRequest request) {
        return submit(farmId, fieldId, uid, request, null, null);
    }

    public Map<String, Object> submit(String farmId, String fieldId, String uid, SubmitTelemetryRequest request,
                                      String destination, String idempotencyKey) {
        Field authorizedField = authorization.requireWriteAccess(farmId, fieldId, uid);
        String resolvedFieldId = authorizedField != null && authorizedField.getFieldId() != null
                ? authorizedField.getFieldId() : fieldId;
        validateReadingRequest(request);
        FieldUploadHistoryService.validateIdempotencyKey(idempotencyKey);
        ReadingOutcome outcome = processReading(farmId, resolvedFieldId, uid, request);
        if (!outcome.replayed()) triggerAutomaticEvaluation(farmId, resolvedFieldId, uid);
        if (uploadHistoryService != null && !outcome.replayed()) {
            String actorRole = authorization.resolveActorRole(farmId, resolvedFieldId, uid);
            uploadHistoryService.recordTelemetrySingleUpload(
                    authorizedField, farmId, resolvedFieldId, uid, actorRole, outcome.reading(), destination, idempotencyKey);
        }
        return outcome.reading();
    }

    public List<Map<String, Object>> submitBatch(String farmId, String fieldId, String uid, List<SubmitTelemetryRequest> requests) {
        return submitBatch(farmId, fieldId, uid, requests, null, null);
    }

    public List<Map<String, Object>> submitBatch(String farmId, String fieldId, String uid,
                                                 List<SubmitTelemetryRequest> requests,
                                                 String destination, String idempotencyKey) {
        Field authorizedField = authorization.requireWriteAccess(farmId, fieldId, uid);
        String resolvedFieldId = authorizedField != null && authorizedField.getFieldId() != null
                ? authorizedField.getFieldId() : fieldId;
        if (requests == null || requests.isEmpty()) {
            throw new IllegalArgumentException("Readings batch cannot be empty");
        }
        if (requests.size() > 50) {
            throw new IllegalArgumentException("Maximum 50 readings per batch");
        }
        FieldUploadHistoryService.validateIdempotencyKey(idempotencyKey);
        for (SubmitTelemetryRequest req : requests) {
            validateReadingRequest(req);
        }
        List<Map<String, Object>> results = new ArrayList<>();
        boolean anyNew = false;
        for (SubmitTelemetryRequest req : requests) {
            ReadingOutcome outcome = processReading(farmId, resolvedFieldId, uid, req);
            results.add(outcome.reading());
            if (!outcome.replayed()) {
                anyNew = true;
            }
        }
        if (uploadHistoryService != null && (anyNew || (idempotencyKey != null && !idempotencyKey.isBlank()))) {
            String actorRole = authorization.resolveActorRole(farmId, resolvedFieldId, uid);
            uploadHistoryService.recordTelemetryBatchUpload(
                    authorizedField, farmId, resolvedFieldId, uid, actorRole, results, destination, idempotencyKey);
        }
        if (anyNew) triggerAutomaticEvaluation(farmId, resolvedFieldId, uid);
        return results;
    }

    /** Device-only ingestion path; farm and canonical field are taken from the authenticated registration. */
    public List<Map<String, Object>> submitFromIoTDevice(String farmId, String fieldId, String deviceId,
                                                         com.agroai.dto.IoTTelemetryRequest request) {
        Field field = authorization.requireDeviceWriteAccess(farmId, fieldId);
        if (request == null || request.sampleId() == null || !request.sampleId().matches("[A-Za-z0-9._:-]{1,100}"))
            throw new IllegalArgumentException("A valid device sample ID is required");
        if (request.observedAt() == null || request.observedAt().isAfter(Instant.now().plusSeconds(300)))
            throw new IllegalArgumentException("Invalid device sample timestamp");
        requireSensorRange(request.soilMoisturePercent(), 0, 100, "soil moisture");
        String actor = "device:" + deviceId;
        SubmitTelemetryRequest reading = new SubmitTelemetryRequest("SOIL_MOISTURE", request.soilMoisturePercent(), "%",
                request.observedAt(), "SENSOR", deviceId + ":FC-28", request.sampleId() + ":moisture");
        validateReadingRequest(reading);
        ReadingOutcome outcome = processReading(farmId, field.getFieldId(), actor, reading);
        if (!outcome.replayed()) triggerAutomaticEvaluation(farmId, field.getFieldId(), actor);
        return List.of(outcome.reading());
    }

    private void triggerAutomaticEvaluation(String farmId, String fieldId, String actorUid) {
        if (agriculturalAnalysisService == null) return;
        try {
            agriculturalAnalysisService.triggerAutomaticEvaluation(farmId, fieldId, actorUid);
        } catch (RuntimeException ignored) {
            // Telemetry is already persisted; an evaluation outage must not reject the sensor submission.
        }
    }

    private static void requireSensorRange(Double value, double min, double max, String label) {
        if (value == null || !Double.isFinite(value) || value < min || value > max)
            throw new IllegalArgumentException("Invalid " + label + " sensor value");
    }

    private Measurement validateReadingRequest(SubmitTelemetryRequest request) {
        if (request == null || request.measurementType() == null || request.value() == null || request.observedAt() == null) {
            throw new IllegalArgumentException("Measurement type, numeric value and observation time are required");
        }
        if (!Double.isFinite(request.value())) throw new IllegalArgumentException("Telemetry value must be a finite number");
        if (request.observedAt().isAfter(Instant.now().plusSeconds(300))) throw new IllegalArgumentException("Future telemetry timestamps are not accepted");
        Measurement measurement;
        try { measurement = Measurement.valueOf(request.measurementType().trim().toUpperCase()); }
        catch (IllegalArgumentException e) { throw new IllegalArgumentException("Unsupported soil measurement type"); }
        String unit = request.unit().trim();
        if (!measurement.unit.equalsIgnoreCase(unit)) throw new IllegalArgumentException("Expected unit " + measurement.unit + " for " + measurement.name());
        String source = request.source().trim().toUpperCase();
        if (!List.of("MANUAL", "SENSOR", "IMPORT").contains(source)) throw new IllegalArgumentException("Source must be MANUAL, SENSOR, or IMPORT");
        if (source.equals("SENSOR") && (request.sensorId() == null || request.sensorId().isBlank())) throw new IllegalArgumentException("Sensor ID is required for SENSOR readings");
        if (request.clientEventId() != null && !request.clientEventId().isBlank() && !request.clientEventId().matches("[A-Za-z0-9._:-]{1,100}")) {
            throw new IllegalArgumentException("clientEventId contains unsupported characters");
        }
        return measurement;
    }

    private ReadingOutcome processReading(String farmId, String resolvedFieldId, String uid, SubmitTelemetryRequest request) {
        Measurement measurement = validateReadingRequest(request);
        String unit = request.unit().trim();
        String source = request.source().trim().toUpperCase();

        String id = request.clientEventId() == null || request.clientEventId().isBlank()
                ? "telemetry_" + UUID.randomUUID()
                : "telemetry_" + UUID.nameUUIDFromBytes((farmId + "|" + resolvedFieldId + "|" + uid + "|" + request.clientEventId()).getBytes(java.nio.charset.StandardCharsets.UTF_8));
        var existing = repository.find("soil_telemetry", id);
        if (existing.isPresent()) {
            Map<String, Object> prior = existing.get();
            if (!uid.equals(prior.get("submittedByUid")) || !request.value().equals(prior.get("rawValue")) ||
                    !measurement.name().equals(prior.get("measurementType")) || !measurement.unit.equalsIgnoreCase(unit) ||
                    !request.observedAt().toString().equals(prior.get("observedAt")) || !source.equals(prior.get("source")) ||
                    !java.util.Objects.equals(request.sensorId(), prior.get("sensorId"))) {
                throw new IllegalArgumentException("Idempotency key was already used for a different reading");
            }
            return new ReadingOutcome(prior, true);
        }

        Instant now = Instant.now();
        boolean inRange = request.value() >= measurement.min && request.value() <= measurement.max;
        List<String> warnings = inRange ? List.of() : List.of("Reading is outside the configured physical validation range");
        Map<String, Object> reading = new LinkedHashMap<>();
        reading.put("telemetryId", id);
        reading.put("farmId", farmId);
        reading.put("fieldId", resolvedFieldId);
        reading.put("submittedByUid", uid);
        reading.put("sensorId", request.sensorId());
        reading.put("measurementType", measurement.name());
        reading.put("rawValue", request.value());
        reading.put("value", request.value());
        reading.put("unit", measurement.unit);
        reading.put("observedAt", request.observedAt().toString());
        reading.put("observedAtEpochMs", request.observedAt().toEpochMilli());
        reading.put("source", source);
        reading.put("validationStatus", inRange ? "VALID" : "OUT_OF_RANGE");
        reading.put("warnings", warnings);
        reading.put("createdAt", now.toString());
        // Order telemetry pages by observation time, preserving out-of-order source events.
        reading.put("createdAtEpochMs", request.observedAt().toEpochMilli());
        reading.put("ingestedAtEpochMs", now.toEpochMilli());
        reading.put("clientEventId", request.clientEventId());
        repository.createWithActivity("soil_telemetry", id, reading,
                MonitoringActivity.create(farmId, resolvedFieldId, uid, "SOIL_TELEMETRY_RECORDED", "TELEMETRY", id,
                        measurement.name() + " reading recorded (" + reading.get("validationStatus") + ")"));
        reading.put("id", id);
        return new ReadingOutcome(reading, false);
    }

    private record ReadingOutcome(Map<String, Object> reading, boolean replayed) { }

    public CursorPage<Map<String, Object>> history(String farmId, String fieldId, String uid,
            String cursor, Integer size, String measurementType, Long fromEpochMs, Long toEpochMs) {
        com.agroai.model.Field authorizedField = authorization.requireReadAccess(farmId, fieldId, uid);
        String resolvedFieldId = authorizedField != null ? authorizedField.getFieldId() : fieldId;
        int pageSize = CursorPagination.validatePageSize(size);
        if (fromEpochMs != null && toEpochMs != null && fromEpochMs > toEpochMs) throw new IllegalArgumentException("from must be earlier than to");
        Map<String, Object> filters = Map.of();
        if (measurementType != null && !measurementType.isBlank()) {
            try { filters = Map.of("measurementType", Measurement.valueOf(measurementType.trim().toUpperCase()).name()); }
            catch (IllegalArgumentException e) { throw new IllegalArgumentException("Unsupported soil measurement type"); }
        }
        CursorPage<Map<String, Object>> page = repository.page(
                "soil_telemetry", farmId, resolvedFieldId, CursorPagination.decode(cursor), pageSize, filters, fromEpochMs, toEpochMs);
        if (page == null) return new CursorPage<>(List.of(), null, false);
        List<Map<String, Object>> scoped = page.items().stream()
                .filter(item -> farmId.equals(item.get("farmId")) && resolvedFieldId.equals(item.get("fieldId")))
                .toList();
        return new CursorPage<>(scoped, page.nextCursor(), page.hasNext());
    }

    public List<Map<String, Object>> latest(String farmId, String fieldId, String uid) {
        com.agroai.model.Field authorizedField = authorization.requireReadAccess(farmId, fieldId, uid);
        String resolvedFieldId = authorizedField != null ? authorizedField.getFieldId() : fieldId;
        CursorPage<Map<String, Object>> first = repository.page("soil_telemetry", farmId, resolvedFieldId, null,
                CursorPagination.MAX_PAGE_SIZE, Map.of(), null, null);
        Map<String, Map<String, Object>> latestByMeasurement = new LinkedHashMap<>();
        for (Map<String, Object> reading : first.items()) {
            if (farmId.equals(reading.get("farmId")) && resolvedFieldId.equals(reading.get("fieldId"))) {
                latestByMeasurement.putIfAbsent(String.valueOf(reading.get("measurementType")), reading);
            }
        }
        return List.copyOf(latestByMeasurement.values());
    }

    public Map<String, List<Map<String, Object>>> latestForFarm(String farmId, String uid) {
        authorization.requireFarmReadAccess(farmId, uid);
        Map<String, List<Map<String, Object>>> results = new LinkedHashMap<>();
        if (fieldRepository == null) {
            return results;
        }
        List<Field> farmFields = fieldRepository.findByFarmId(farmId);
        if (farmFields == null || farmFields.isEmpty()) {
            return results;
        }
        for (Field f : farmFields) {
            if (f.getStatus() == FieldStatus.ARCHIVED) {
                continue;
            }
            String canonicalFieldId = f.getFieldId();
            if (canonicalFieldId == null || canonicalFieldId.isBlank()) {
                continue;
            }
            try {
                List<Map<String, Object>> latestReadings = latest(farmId, canonicalFieldId, uid);
                results.put(canonicalFieldId, latestReadings);
                if (f.getLocalFieldId() != null && !f.getLocalFieldId().isBlank() && !results.containsKey(f.getLocalFieldId())) {
                    results.put(f.getLocalFieldId(), latestReadings);
                }
            } catch (UnauthorizedResourceAccessException ignored) {
                // Assigned farmers can only read their explicitly authorized fields.
            }
        }
        return results;
    }

    private enum Measurement {
        SOIL_MOISTURE("%", 0, 100),
        SOIL_TEMPERATURE("C", -20, 80),
        SOIL_PH("pH", 0, 14),
        ELECTRICAL_CONDUCTIVITY("mS/cm", 0, 100),
        NITROGEN("mg/kg", 0, 10000),
        PHOSPHORUS("mg/kg", 0, 10000),
        POTASSIUM("mg/kg", 0, 10000),
        AIR_TEMPERATURE("C", -20, 60),
        RELATIVE_HUMIDITY("%", 0, 100),
        RAINFALL("mm", 0, 10000);
        private final String unit; private final double min; private final double max;
        Measurement(String unit, double min, double max) { this.unit = unit; this.min = min; this.max = max; }
    }
}
