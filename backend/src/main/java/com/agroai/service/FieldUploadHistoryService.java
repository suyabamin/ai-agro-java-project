package com.agroai.service;

import com.agroai.exception.FieldNotFoundException;
import com.agroai.exception.MonitoringServiceUnavailableException;
import com.agroai.model.Field;
import com.agroai.monitoring.ImageStorage;
import com.agroai.monitoring.MonitoringActivity;
import com.agroai.monitoring.MonitoringAuthorizationService;
import com.agroai.monitoring.StorageKeyValidator;
import com.agroai.repository.CursorPage;
import com.agroai.repository.FieldMonitoringRepository;
import com.agroai.util.CursorPagination;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * Manages permanent, field-isolated Field Data Upload History records for both
 * agronomic telemetry uploads ("Upload Agricultural Field Data") and field/crop media uploads.
 */
@Service
public class FieldUploadHistoryService {
    public static final String COLLECTION = "field_upload_history";
    public static final String SOURCE_IMAGE = "IMAGE";
    public static final String SOURCE_TELEMETRY_BATCH = "TELEMETRY_BATCH";
    public static final String SOURCE_TELEMETRY_SINGLE = "TELEMETRY_SINGLE";

    public static final String DATA_TYPE_FIELD_PHOTO = "Field Photo";
    public static final String DATA_TYPE_CROP_HEALTH = "Crop Health Data";
    public static final String DATA_TYPE_SOIL_READING = "Soil Telemetry Reading";

    private static final Map<String, String> ALLOWED_DESTINATIONS = Map.of(
            "disease detection", "Disease Detection",
            "disease_detection", "Disease Detection",
            "monitoring", "Monitoring",
            "ai analysis", "AI Analysis",
            "ai_analysis", "AI Analysis",
            "soil telemetry", "Soil Telemetry",
            "soil_telemetry", "Soil Telemetry",
            "field inspection", "Field Inspection",
            "field_inspection", "Field Inspection"
    );

    private static final Map<String, String> ALLOWED_DATA_TYPES = Map.of(
            "field photo", DATA_TYPE_FIELD_PHOTO,
            "crop health data", DATA_TYPE_CROP_HEALTH,
            "soil telemetry reading", DATA_TYPE_SOIL_READING
    );

    private final FieldMonitoringRepository repository;
    private final MonitoringAuthorizationService authorization;
    private final ObjectProvider<ImageStorage> storageProvider;

    public FieldUploadHistoryService(FieldMonitoringRepository repository,
                                    MonitoringAuthorizationService authorization) {
        this(repository, authorization, null);
    }

    @Autowired
    public FieldUploadHistoryService(FieldMonitoringRepository repository,
                                    MonitoringAuthorizationService authorization,
                                    @Autowired(required = false) ObjectProvider<ImageStorage> storageProvider) {
        this.repository = repository;
        this.authorization = authorization;
        this.storageProvider = storageProvider;
    }

    public static String normalizeDestination(String rawDestination, String defaultDestination) {
        if (rawDestination == null || rawDestination.isBlank()) {
            return defaultDestination;
        }
        String normalized = ALLOWED_DESTINATIONS.get(rawDestination.trim().toLowerCase(Locale.ROOT));
        if (normalized == null) {
            throw new IllegalArgumentException("Unsupported upload destination");
        }
        return normalized;
    }

    public static void validateIdempotencyKey(String idempotencyKey) {
        if (idempotencyKey != null && !idempotencyKey.isBlank()
                && !idempotencyKey.matches("[A-Za-z0-9._:-]{1,100}")) {
            throw new IllegalArgumentException("Idempotency key contains unsupported characters");
        }
    }

    public Optional<Map<String, Object>> findExistingByIdempotency(
            String farmId, String fieldId, String uid, String sourceType, String idempotencyKey) {
        if (idempotencyKey == null || idempotencyKey.isBlank()) {
            return Optional.empty();
        }
        validateIdempotencyKey(idempotencyKey);
        String recordId = deterministicId(farmId, fieldId, uid, sourceType, idempotencyKey);
        Optional<Map<String, Object>> existing = repository.find(COLLECTION, recordId);
        if (existing.isPresent()) {
            Map<String, Object> prior = existing.get();
            if (!farmId.equals(prior.get("farmId"))
                    || !fieldId.equals(prior.get("fieldId"))
                    || !uid.equals(prior.get("uploadedByUid"))
                    || !sourceType.equals(prior.get("sourceType"))) {
                throw new IllegalArgumentException("Idempotency key was already used for a different upload");
            }
        }
        return existing;
    }

    public Map<String, Object> recordTelemetryBatchUpload(
            Field field,
            String farmId,
            String canonicalFieldId,
            String uid,
            String uploaderRole,
            List<Map<String, Object>> savedReadings,
            String rawDestination,
            String idempotencyKey) {
        if (savedReadings == null || savedReadings.isEmpty()) {
            throw new IllegalArgumentException("Cannot record upload history for empty telemetry batch");
        }
        String effectiveKey = (idempotencyKey != null && !idempotencyKey.isBlank())
                ? idempotencyKey
                : extractBatchKey(savedReadings);
        Optional<Map<String, Object>> existing = findExistingByIdempotency(
                farmId, canonicalFieldId, uid, SOURCE_TELEMETRY_BATCH, effectiveKey);
        if (existing.isPresent()) {
            return existing.get();
        }

        String recordId = (effectiveKey != null && !effectiveKey.isBlank())
                ? deterministicId(farmId, canonicalFieldId, uid, SOURCE_TELEMETRY_BATCH, effectiveKey)
                : "upload_" + UUID.randomUUID();
        String destination = normalizeDestination(rawDestination, "AI Analysis");

        List<String> telemetryIds = new ArrayList<>();
        List<Map<String, Object>> summaries = new ArrayList<>();
        for (Map<String, Object> r : savedReadings) {
            if (r.get("telemetryId") != null) {
                telemetryIds.add(String.valueOf(r.get("telemetryId")));
            }
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("measurementType", r.get("measurementType"));
            item.put("value", r.get("rawValue"));
            item.put("unit", r.get("unit"));
            item.put("validationStatus", r.get("validationStatus"));
            summaries.add(item);
        }

        Map<String, Object> metadata = new LinkedHashMap<>();
        metadata.put("readingCount", savedReadings.size());
        metadata.put("telemetryIds", telemetryIds);
        metadata.put("measurements", summaries);
        if (effectiveKey != null && !effectiveKey.isBlank()) {
            metadata.put("clientBatchId", effectiveKey);
        }

        Instant now = Instant.now();
        Map<String, Object> record = new LinkedHashMap<>();
        record.put("recordId", recordId);
        record.put("farmId", farmId);
        record.put("fieldId", canonicalFieldId);
        record.put("fieldName", field != null ? field.getName() : null);
        record.put("uploadedByUid", uid);
        record.put("uploaderRole", uploaderRole);
        record.put("sourceType", SOURCE_TELEMETRY_BATCH);
        record.put("dataType", DATA_TYPE_CROP_HEALTH);
        record.put("originalFilename", null);
        record.put("contentType", "application/json");
        record.put("fileSizeBytes", null);
        record.put("destination", destination);
        record.put("storageKey", null);
        record.put("imageId", null);
        record.put("hasFile", false);
        record.put("status", "COMPLETED");
        record.put("metadata", metadata);
        record.put("uploadedAt", now.toString());
        record.put("uploadedAtEpochMs", now.toEpochMilli());
        record.put("createdAt", now.toString());
        record.put("createdAtEpochMs", now.toEpochMilli());

        repository.createWithActivity(COLLECTION, recordId, record,
                MonitoringActivity.create(farmId, canonicalFieldId, uid, "FIELD_DATA_UPLOAD_RECORDED",
                        "UPLOAD_HISTORY", recordId, "Recorded field data batch upload (" + destination + ")"));
        record.put("id", recordId);
        return record;
    }

    public Map<String, Object> recordTelemetrySingleUpload(
            Field field,
            String farmId,
            String canonicalFieldId,
            String uid,
            String uploaderRole,
            Map<String, Object> savedReading,
            String rawDestination,
            String idempotencyKey) {
        if (savedReading == null || savedReading.isEmpty()) {
            throw new IllegalArgumentException("Cannot record upload history for empty reading");
        }
        String effectiveKey = (idempotencyKey != null && !idempotencyKey.isBlank())
                ? idempotencyKey
                : (savedReading.get("clientEventId") != null ? String.valueOf(savedReading.get("clientEventId")) : null);
        Optional<Map<String, Object>> existing = findExistingByIdempotency(
                farmId, canonicalFieldId, uid, SOURCE_TELEMETRY_SINGLE, effectiveKey);
        if (existing.isPresent()) {
            return existing.get();
        }

        String recordId = (effectiveKey != null && !effectiveKey.isBlank())
                ? deterministicId(farmId, canonicalFieldId, uid, SOURCE_TELEMETRY_SINGLE, effectiveKey)
                : "upload_" + UUID.randomUUID();
        String destination = normalizeDestination(rawDestination, "Soil Telemetry");

        Map<String, Object> metadata = new LinkedHashMap<>();
        metadata.put("readingCount", 1);
        metadata.put("telemetryId", savedReading.get("telemetryId"));
        metadata.put("measurementType", savedReading.get("measurementType"));
        metadata.put("value", savedReading.get("rawValue"));
        metadata.put("unit", savedReading.get("unit"));
        metadata.put("validationStatus", savedReading.get("validationStatus"));

        Instant now = Instant.now();
        Map<String, Object> record = new LinkedHashMap<>();
        record.put("recordId", recordId);
        record.put("farmId", farmId);
        record.put("fieldId", canonicalFieldId);
        record.put("fieldName", field != null ? field.getName() : null);
        record.put("uploadedByUid", uid);
        record.put("uploaderRole", uploaderRole);
        record.put("sourceType", SOURCE_TELEMETRY_SINGLE);
        record.put("dataType", DATA_TYPE_SOIL_READING);
        record.put("originalFilename", null);
        record.put("contentType", "application/json");
        record.put("fileSizeBytes", null);
        record.put("destination", destination);
        record.put("storageKey", null);
        record.put("imageId", null);
        record.put("hasFile", false);
        record.put("status", "COMPLETED");
        record.put("metadata", metadata);
        record.put("uploadedAt", now.toString());
        record.put("uploadedAtEpochMs", now.toEpochMilli());
        record.put("createdAt", now.toString());
        record.put("createdAtEpochMs", now.toEpochMilli());

        repository.createWithActivity(COLLECTION, recordId, record,
                MonitoringActivity.create(farmId, canonicalFieldId, uid, "FIELD_DATA_UPLOAD_RECORDED",
                        "UPLOAD_HISTORY", recordId, "Recorded telemetry reading upload (" + destination + ")"));
        record.put("id", recordId);
        return record;
    }

    public Map<String, Object> recordImageUpload(
            Field field,
            String farmId,
            String canonicalFieldId,
            String uid,
            String uploaderRole,
            Map<String, Object> imageMetadata,
            String rawDestination,
            String idempotencyKey) {
        if (imageMetadata == null || imageMetadata.get("imageId") == null) {
            throw new IllegalArgumentException("Image metadata is required to record upload history");
        }
        String imageId = String.valueOf(imageMetadata.get("imageId"));
        String effectiveKey = (idempotencyKey != null && !idempotencyKey.isBlank()) ? idempotencyKey : imageId;
        Optional<Map<String, Object>> existing = findExistingByIdempotency(
                farmId, canonicalFieldId, uid, SOURCE_IMAGE, effectiveKey);
        if (existing.isPresent()) {
            return existing.get();
        }

        String recordId = deterministicId(farmId, canonicalFieldId, uid, SOURCE_IMAGE, effectiveKey);
        String defaultDest = "LEAF".equals(imageMetadata.get("category")) ? "Disease Detection" : "Monitoring";
        String destination = normalizeDestination(rawDestination, defaultDest);

        Map<String, Object> metadata = new LinkedHashMap<>();
        metadata.put("category", imageMetadata.get("category"));
        metadata.put("width", imageMetadata.get("width"));
        metadata.put("height", imageMetadata.get("height"));
        metadata.put("checksumSha256", imageMetadata.get("checksumSha256"));
        metadata.put("imageId", imageId);

        Instant now = Instant.now();
        Map<String, Object> record = new LinkedHashMap<>();
        record.put("recordId", recordId);
        record.put("farmId", farmId);
        record.put("fieldId", canonicalFieldId);
        record.put("fieldName", field != null ? field.getName() : null);
        record.put("uploadedByUid", uid);
        record.put("uploaderRole", uploaderRole);
        record.put("sourceType", SOURCE_IMAGE);
        record.put("dataType", DATA_TYPE_FIELD_PHOTO);
        record.put("originalFilename", imageMetadata.get("originalFilename"));
        record.put("contentType", imageMetadata.get("contentType"));
        record.put("fileSizeBytes", imageMetadata.get("fileSizeBytes"));
        record.put("destination", destination);
        record.put("storageKey", imageMetadata.get("storageKey"));
        record.put("imageId", imageId);
        record.put("hasFile", true);
        record.put("status", "COMPLETED");
        record.put("metadata", metadata);
        record.put("uploadedAt", imageMetadata.getOrDefault("createdAt", now.toString()));
        record.put("uploadedAtEpochMs", imageMetadata.getOrDefault("createdAtEpochMs", now.toEpochMilli()));
        record.put("createdAt", imageMetadata.getOrDefault("createdAt", now.toString()));
        record.put("createdAtEpochMs", imageMetadata.getOrDefault("createdAtEpochMs", now.toEpochMilli()));

        repository.createWithActivity(COLLECTION, recordId, record,
                MonitoringActivity.create(farmId, canonicalFieldId, uid, "FIELD_DATA_UPLOAD_RECORDED",
                        "UPLOAD_HISTORY", recordId, "Recorded field photo upload (" + destination + ")"));
        record.put("id", recordId);
        return record;
    }

    public CursorPage<Map<String, Object>> list(
            String farmId,
            String fieldId,
            String uid,
            String cursor,
            Integer size,
            String destination,
            String dataType,
            Long fromEpochMs,
            Long toEpochMs) {
        Field authorizedField = authorization.requireReadAccess(farmId, fieldId, uid);
        String canonicalFieldId = authorizedField != null && authorizedField.getFieldId() != null
                ? authorizedField.getFieldId()
                : fieldId;
        if (fromEpochMs != null && toEpochMs != null && fromEpochMs > toEpochMs) {
            throw new IllegalArgumentException("fromEpochMs must be earlier than toEpochMs");
        }
        int pageSize = CursorPagination.validatePageSize(size);
        Map<String, Object> filters = new LinkedHashMap<>();
        if (destination != null && !destination.isBlank()) {
            filters.put("destination", normalizeDestination(destination, "Monitoring"));
        }
        if (dataType != null && !dataType.isBlank()) {
            String canonicalType = ALLOWED_DATA_TYPES.get(dataType.trim().toLowerCase(Locale.ROOT));
            if (canonicalType == null) {
                throw new IllegalArgumentException("Unsupported upload data type filter");
            }
            filters.put("dataType", canonicalType);
        }
        CursorPage<Map<String, Object>> page = repository.page(
                COLLECTION, farmId, canonicalFieldId, CursorPagination.decode(cursor), pageSize,
                filters, fromEpochMs, toEpochMs);
        if (page == null) return new CursorPage<>(List.of(), null, false);
        List<Map<String, Object>> scoped = page.items().stream()
                .filter(item -> farmId.equals(item.get("farmId")) && canonicalFieldId.equals(item.get("fieldId")))
                .toList();
        return new CursorPage<>(scoped, page.nextCursor(), page.hasNext());
    }

    public Map<String, Object> get(String farmId, String fieldId, String recordId, String uid) {
        Field authorizedField = authorization.requireReadAccess(farmId, fieldId, uid);
        String canonicalFieldId = authorizedField != null && authorizedField.getFieldId() != null
                ? authorizedField.getFieldId()
                : fieldId;
        Map<String, Object> record = repository.find(COLLECTION, recordId)
                .orElseThrow(() -> new FieldNotFoundException(recordId));
        if (!farmId.equals(record.get("farmId")) || !canonicalFieldId.equals(record.get("fieldId"))) {
            throw new FieldNotFoundException(recordId);
        }
        return record;
    }

    public ImageStorage.StoredImage content(String farmId, String fieldId, String recordId, String uid) {
        Map<String, Object> record = get(farmId, fieldId, recordId, uid);
        Object rawKey = record.get("storageKey");
        String storageKey = rawKey != null ? String.valueOf(rawKey).trim() : null;
        if (storageKey == null || storageKey.isBlank()
                || !StorageKeyValidator.belongsToNamespace(storageKey, StorageKeyValidator.NAMESPACE_CROP_IMAGES)) {
            throw new FieldNotFoundException(recordId);
        }
        ImageStorage storage = storageProvider != null ? storageProvider.getIfAvailable() : null;
        if (storage == null) {
            throw new MonitoringServiceUnavailableException("Image storage provider is not configured");
        }
        try {
            return storage.get(storageKey).orElseThrow(() -> new FieldNotFoundException(recordId));
        } catch (IOException e) {
            throw new MonitoringServiceUnavailableException("Image storage is temporarily unavailable", e);
        }
    }

    private static String deterministicId(String farmId, String fieldId, String uid, String sourceType, String key) {
        return "upload_" + UUID.nameUUIDFromBytes(
                (farmId + "|" + fieldId + "|" + uid + "|" + sourceType + "|" + key)
                        .getBytes(StandardCharsets.UTF_8));
    }

    private static String extractBatchKey(List<Map<String, Object>> readings) {
        Object firstEventId = readings.get(0).get("clientEventId");
        if (firstEventId == null) {
            return null;
        }
        String s = String.valueOf(firstEventId).trim();
        if (s.isBlank()) {
            return null;
        }
        int lastUnderscore = s.lastIndexOf('_');
        return lastUnderscore > 0 ? s.substring(0, lastUnderscore) : s;
    }
}
