package com.agroai.monitoring;

import com.agroai.exception.InvalidStateTransitionException;
import com.agroai.model.Field;
import com.agroai.repository.CursorPage;
import com.agroai.repository.FieldMonitoringRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.mock.web.MockMultipartFile;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class DiseaseImagePermanenceTest {

    @TempDir
    Path tempDir;

    private FieldMonitoringRepository repository;
    private MonitoringAuthorizationService authorization;
    private LocalDevelopmentImageStorage storage;
    private CropImageService cropImageService;

    private static final String FARM_ID = "farm-perm-01";
    private static final String FIELD_ID = "field-perm-01";
    private static final String UID = "manager-uid-1";

    @BeforeEach
    void setUp() throws IOException {
        repository = mock(FieldMonitoringRepository.class);
        authorization = mock(MonitoringAuthorizationService.class);
        storage = new LocalDevelopmentImageStorage(tempDir.toString());

        when(authorization.requireWriteAccess(FARM_ID, FIELD_ID, UID)).thenReturn(new Field());
        when(authorization.requireReadAccess(FARM_ID, FIELD_ID, UID)).thenReturn(new Field());

        @SuppressWarnings("unchecked")
        ObjectProvider<ImageStorage> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(storage);
        cropImageService = new CropImageService(repository, authorization, provider);
    }

    private static byte[] validPngBytes() throws IOException {
        BufferedImage img = new BufferedImage(80, 80, BufferedImage.TYPE_INT_RGB);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(img, "png", out);
        return out.toByteArray();
    }

    @Test
    void rejectsDeletionWhenImageHasAnalysisId() throws Exception {
        String imageId = "11111111-1111-4111-8111-111111111111";
        String storageKey = imageId + ".png";
        storage.put(storageKey, validPngBytes());

        Map<String, Object> imageDoc = new LinkedHashMap<>();
        imageDoc.put("imageId", imageId);
        imageDoc.put("farmId", FARM_ID);
        imageDoc.put("fieldId", FIELD_ID);
        imageDoc.put("storageKey", storageKey);
        imageDoc.put("analysisId", "analysis_1");
        imageDoc.put("deleted", false);

        when(repository.find("field_images", imageId)).thenReturn(Optional.of(imageDoc));

        assertThrows(InvalidStateTransitionException.class,
                () -> cropImageService.delete(FARM_ID, FIELD_ID, imageId, UID));
        assertTrue(storage.get(storageKey).isPresent(), "Storage object must remain intact");
        verify(repository, never()).updateWithActivity(eq("field_images"), eq(imageId), anyMap(), anyMap());
    }

    @Test
    void rejectsDeletionWhenReferencedByAnalysisRecordEvenWithoutAnalysisIdField() throws Exception {
        String imageId = "22222222-2222-4222-8222-222222222222";
        String storageKey = imageId + ".png";
        storage.put(storageKey, validPngBytes());

        Map<String, Object> imageDoc = new LinkedHashMap<>();
        imageDoc.put("imageId", imageId);
        imageDoc.put("farmId", FARM_ID);
        imageDoc.put("fieldId", FIELD_ID);
        imageDoc.put("storageKey", storageKey);
        imageDoc.put("analysisId", null);
        imageDoc.put("deleted", false);

        when(repository.find("field_images", imageId)).thenReturn(Optional.of(imageDoc));
        when(repository.page(eq("ai_analysis_results"), eq(FARM_ID), eq(FIELD_ID), isNull(), eq(1),
                eq(Map.of("imageId", imageId)), isNull(), isNull()))
                .thenReturn(new CursorPage<>(List.of(Map.of("analysisId", "analysis_2", "imageId", imageId)), null, false));

        assertThrows(InvalidStateTransitionException.class,
                () -> cropImageService.delete(FARM_ID, FIELD_ID, imageId, UID));
        assertTrue(storage.get(storageKey).isPresent(), "Storage object must remain intact");
    }

    @Test
    void allowsDeletionOfUnlinkedImageAndRemovesStorageObject() throws Exception {
        String imageId = "33333333-3333-4333-8333-333333333333";
        String storageKey = imageId + ".png";
        storage.put(storageKey, validPngBytes());

        Map<String, Object> imageDoc = new LinkedHashMap<>();
        imageDoc.put("imageId", imageId);
        imageDoc.put("farmId", FARM_ID);
        imageDoc.put("fieldId", FIELD_ID);
        imageDoc.put("storageKey", storageKey);
        imageDoc.put("analysisId", null);
        imageDoc.put("deleted", false);

        when(repository.find("field_images", imageId)).thenReturn(Optional.of(imageDoc));
        when(repository.page(eq("ai_analysis_results"), eq(FARM_ID), eq(FIELD_ID), isNull(), eq(1), anyMap(), isNull(), isNull()))
                .thenReturn(new CursorPage<>(List.of(), null, false));

        cropImageService.delete(FARM_ID, FIELD_ID, imageId, UID);

        assertTrue(storage.get(storageKey).isEmpty(), "Unlinked image object must be deleted from storage");
        assertEquals(Boolean.TRUE, imageDoc.get("deleted"));
        assertNull(imageDoc.get("storageKey"));
    }

    @Test
    void multipleUploadsRetainSeparatePermanentObjects() throws Exception {
        MockMultipartFile f1 = new MockMultipartFile("file", "leaf1.png", "image/png", validPngBytes());
        MockMultipartFile f2 = new MockMultipartFile("file", "leaf2.png", "image/png", validPngBytes());

        Map<String, Object> m1 = cropImageService.upload(FARM_ID, FIELD_ID, UID, f1, "LEAF");
        Map<String, Object> m2 = cropImageService.upload(FARM_ID, FIELD_ID, UID, f2, "LEAF");

        String k1 = String.valueOf(m1.get("storageKey"));
        String k2 = String.valueOf(m2.get("storageKey"));
        assertNotEquals(k1, k2);
        assertTrue(storage.get(k1).isPresent());
        assertTrue(storage.get(k2).isPresent());
    }

    @Test
    void metadataPersistenceFailureCleansUpUploadedStorageObject() throws Exception {
        doThrow(new RuntimeException("Firestore unavailable"))
                .when(repository).createWithActivity(eq("field_images"), anyString(), anyMap(), anyMap());

        MockMultipartFile file = new MockMultipartFile("file", "leaf.png", "image/png", validPngBytes());
        assertThrows(RuntimeException.class,
                () -> cropImageService.upload(FARM_ID, FIELD_ID, UID, file, "LEAF"));

        long remaining = Files.walk(tempDir).filter(Files::isRegularFile).count();
        assertEquals(0L, remaining, "Uploaded storage object must be cleaned up when metadata persistence fails");
    }
}
