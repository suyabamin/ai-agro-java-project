package com.agroai.service;

import com.agroai.config.FirebaseConfig;
import com.agroai.dto.SubmitTelemetryRequest;
import com.agroai.exception.FieldNotFoundException;
import com.agroai.model.CropType;
import com.agroai.model.Field;
import com.agroai.model.FieldStatus;
import com.agroai.monitoring.CropImageService;
import com.agroai.monitoring.ImageStorage;
import com.agroai.monitoring.LocalDevelopmentImageStorage;
import com.agroai.monitoring.MonitoringAuthorizationService;
import com.agroai.repository.CursorPage;
import com.agroai.repository.FieldMonitoringRepository;
import com.agroai.repository.FirestoreFieldMonitoringRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.mock.web.MockMultipartFile;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Path;
import java.time.Instant;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class FieldUploadHistoryServiceTest {

    @TempDir
    Path tempDir;

    private FieldMonitoringRepository repository;
    private MonitoringAuthorizationService authorization;
    private LocalDevelopmentImageStorage storage;
    private FieldUploadHistoryService uploadHistoryService;
    private SoilTelemetryService telemetryService;
    private CropImageService cropImageService;

    private static final String FARM_ID = "farm-hist-1";
    private static final String FIELD_A = "farm-hist-1--field-a";
    private static final String FIELD_B = "farm-hist-1--field-b";
    private static final String FARMER_UID = "uid-farmer-1";

    @BeforeEach
    void setUp() throws IOException {
        repository = new FirestoreFieldMonitoringRepository(new FirebaseConfig());
        authorization = mock(MonitoringAuthorizationService.class);
        storage = new LocalDevelopmentImageStorage(tempDir.toString());

        @SuppressWarnings("unchecked")
        ObjectProvider<ImageStorage> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(storage);

        uploadHistoryService = new FieldUploadHistoryService(repository, authorization, provider);
        telemetryService = new SoilTelemetryService(repository, authorization, null, uploadHistoryService);
        cropImageService = new CropImageService(repository, authorization, provider, uploadHistoryService);

        Field fieldA = new Field(FIELD_A, "field-a", FARM_ID, "North Paddy Plot", 2.5);
        fieldA.setStatus(FieldStatus.ACTIVE);
        fieldA.setCropType(CropType.RICE);

        Field fieldB = new Field(FIELD_B, "field-b", FARM_ID, "South Potato Plot", 1.8);
        fieldB.setStatus(FieldStatus.ACTIVE);
        fieldB.setCropType(CropType.POTATO);

        when(authorization.requireWriteAccess(FARM_ID, FIELD_A, FARMER_UID)).thenReturn(fieldA);
        when(authorization.requireReadAccess(FARM_ID, FIELD_A, FARMER_UID)).thenReturn(fieldA);
        when(authorization.requireWriteAccess(FARM_ID, "field-a", FARMER_UID)).thenReturn(fieldA);
        when(authorization.requireReadAccess(FARM_ID, "field-a", FARMER_UID)).thenReturn(fieldA);
        when(authorization.requireWriteAccess(FARM_ID, FIELD_B, FARMER_UID)).thenReturn(fieldB);
        when(authorization.requireReadAccess(FARM_ID, FIELD_B, FARMER_UID)).thenReturn(fieldB);
        when(authorization.resolveActorRole(FARM_ID, FIELD_A, FARMER_UID)).thenReturn("FARMER");
        when(authorization.resolveActorRole(FARM_ID, FIELD_B, FARMER_UID)).thenReturn("FARMER");
    }

    private static byte[] validPngBytes() throws IOException {
        BufferedImage img = new BufferedImage(80, 80, BufferedImage.TYPE_INT_RGB);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(img, "png", out);
        return out.toByteArray();
    }

    @Test
    void successfulTelemetryBatchUploadCreatesSinglePermanentHistoryRecord() {
        Instant now = Instant.now().minusSeconds(10);
        List<SubmitTelemetryRequest> batch = List.of(
                new SubmitTelemetryRequest("NITROGEN", 90.0, "mg/kg", now, "MANUAL", null, "b1_NITROGEN"),
                new SubmitTelemetryRequest("PHOSPHORUS", 42.0, "mg/kg", now, "MANUAL", null, "b1_PHOSPHORUS"),
                new SubmitTelemetryRequest("SOIL_MOISTURE", 45.0, "%", now, "MANUAL", null, "b1_SOIL_MOISTURE")
        );

        List<Map<String, Object>> saved = telemetryService.submitBatch(
                FARM_ID, "field-a", FARMER_UID, batch, "AI Analysis", "batch-idem-1");
        assertEquals(3, saved.size());

        CursorPage<Map<String, Object>> history = uploadHistoryService.list(
                FARM_ID, "field-a", FARMER_UID, null, 25, null, null, null, null);
        assertEquals(1, history.items().size());
        Map<String, Object> record = history.items().get(0);
        assertEquals(FARM_ID, record.get("farmId"));
        assertEquals(FIELD_A, record.get("fieldId"));
        assertEquals("North Paddy Plot", record.get("fieldName"));
        assertEquals("FARMER", record.get("uploaderRole"));
        assertEquals("Crop Health Data", record.get("dataType"));
        assertEquals("AI Analysis", record.get("destination"));
        assertEquals("COMPLETED", record.get("status"));
        assertEquals(Boolean.FALSE, record.get("hasFile"));
    }

    @Test
    void failedBatchValidationCreatesZeroTelemetryAndZeroHistoryRecords() {
        Instant now = Instant.now().minusSeconds(10);
        List<SubmitTelemetryRequest> invalidBatch = List.of(
                new SubmitTelemetryRequest("NITROGEN", 90.0, "mg/kg", now, "MANUAL", null, "bad_N"),
                new SubmitTelemetryRequest("SOIL_MOISTURE", 40.0, "INVALID_UNIT", now, "MANUAL", null, "bad_SM")
        );

        assertThrows(IllegalArgumentException.class, () ->
                telemetryService.submitBatch(FARM_ID, FIELD_A, FARMER_UID, invalidBatch, "AI Analysis", "bad-batch"));

        CursorPage<Map<String, Object>> history = uploadHistoryService.list(
                FARM_ID, FIELD_A, FARMER_UID, null, 25, null, null, null, null);
        assertTrue(history.items().isEmpty(), "Failed batch upload must not create any upload history record");
        assertTrue(telemetryService.latest(FARM_ID, FIELD_A, FARMER_UID).isEmpty(),
                "Upfront validation must prevent partial reading persistence on failed batch");
    }

    @Test
    void duplicateIdempotentBatchRetryDoesNotCreateDuplicateHistoryRecords() {
        Instant now = Instant.now().minusSeconds(5);
        List<SubmitTelemetryRequest> batch = List.of(
                new SubmitTelemetryRequest("NITROGEN", 80.0, "mg/kg", now, "MANUAL", null, "idem_N")
        );

        telemetryService.submitBatch(FARM_ID, FIELD_A, FARMER_UID, batch, "AI Analysis", "retry-key-42");
        telemetryService.submitBatch(FARM_ID, FIELD_A, FARMER_UID, batch, "AI Analysis", "retry-key-42");

        CursorPage<Map<String, Object>> history = uploadHistoryService.list(
                FARM_ID, FIELD_A, FARMER_UID, null, 25, null, null, null, null);
        assertEquals(1, history.items().size());
    }

    @Test
    void imageUploadRecordsHistoryAndStreamsAuthorizedContent() throws Exception {
        byte[] bytes = validPngBytes();
        MockMultipartFile file = new MockMultipartFile("file", "leaf-sample.png", "image/png", bytes);

        Map<String, Object> uploaded = cropImageService.upload(
                FARM_ID, FIELD_A, FARMER_UID, file, "LEAF", "Disease Detection", "img-idem-1");
        Map<String, Object> retry = cropImageService.upload(
                FARM_ID, FIELD_A, FARMER_UID, file, "LEAF", "Disease Detection", "img-idem-1");
        assertEquals(uploaded.get("imageId"), retry.get("imageId"));

        CursorPage<Map<String, Object>> history = uploadHistoryService.list(
                FARM_ID, FIELD_A, FARMER_UID, null, 25, "Disease Detection", "Field Photo", null, null);
        assertEquals(1, history.items().size());
        Map<String, Object> rec = history.items().get(0);
        assertEquals("leaf-sample.png", rec.get("originalFilename"));
        assertEquals("Field Photo", rec.get("dataType"));
        assertEquals("Disease Detection", rec.get("destination"));
        assertEquals(Boolean.TRUE, rec.get("hasFile"));

        ImageStorage.StoredImage stored = uploadHistoryService.content(
                FARM_ID, FIELD_A, String.valueOf(rec.get("recordId")), FARMER_UID);
        assertEquals("image/png", stored.contentType());
        assertTrue(stored.content().length > 0);
    }

    @Test
    void recordsAreIsolatedByFieldAndRejectCrossFieldLookup() throws Exception {
        byte[] bytes = validPngBytes();
        MockMultipartFile fileA = new MockMultipartFile("file", "field-a.png", "image/png", bytes);
        MockMultipartFile fileB = new MockMultipartFile("file", "field-b.png", "image/png", bytes);

        cropImageService.upload(FARM_ID, FIELD_A, FARMER_UID, fileA, "CROP", "Monitoring", "key-a");
        cropImageService.upload(FARM_ID, FIELD_B, FARMER_UID, fileB, "CROP", "Monitoring", "key-b");

        CursorPage<Map<String, Object>> pageA = uploadHistoryService.list(
                FARM_ID, FIELD_A, FARMER_UID, null, 25, null, null, null, null);
        CursorPage<Map<String, Object>> pageB = uploadHistoryService.list(
                FARM_ID, FIELD_B, FARMER_UID, null, 25, null, null, null, null);

        assertEquals(1, pageA.items().size());
        assertEquals("field-a.png", pageA.items().get(0).get("originalFilename"));
        assertEquals(1, pageB.items().size());
        assertEquals("field-b.png", pageB.items().get(0).get("originalFilename"));

        String recordIdFromA = String.valueOf(pageA.items().get(0).get("recordId"));
        assertThrows(FieldNotFoundException.class, () ->
                uploadHistoryService.get(FARM_ID, FIELD_B, recordIdFromA, FARMER_UID));
    }

    @Test
    void rejectsUnsupportedDestinationAndInvertedDateRange() {
        assertThrows(IllegalArgumentException.class, () ->
                FieldUploadHistoryService.normalizeDestination("../../bad", "Monitoring"));
        assertThrows(IllegalArgumentException.class, () ->
                uploadHistoryService.list(FARM_ID, FIELD_A, FARMER_UID, null, 10, null, null, 5000L, 1000L));
    }
}
