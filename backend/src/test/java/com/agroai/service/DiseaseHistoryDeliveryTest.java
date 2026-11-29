package com.agroai.service;

import com.agroai.exception.FieldNotFoundException;
import com.agroai.exception.UnauthorizedResourceAccessException;
import com.agroai.model.Field;
import com.agroai.model.FieldStatus;
import com.agroai.monitoring.CropImageService;
import com.agroai.monitoring.ImageStorage;
import com.agroai.monitoring.LocalDevelopmentImageStorage;
import com.agroai.monitoring.MonitoringAuthorizationService;
import com.agroai.monitoring.StorageKeyValidator;
import com.agroai.repository.CursorPage;
import com.agroai.repository.FieldMonitoringRepository;
import com.agroai.repository.FieldRepository;
import com.agroai.util.CursorPagination;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.ObjectProvider;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class DiseaseHistoryDeliveryTest {

    @TempDir
    Path tempDir;

    private FieldMonitoringRepository repository;
    private CropImageService cropImageService;
    private MonitoringAuthorizationService authorization;
    private AiInferenceClient aiClient;
    private FieldRepository fieldRepository;
    private LocalDevelopmentImageStorage storage;
    private DiseaseAnalysisService service;

    private static final String FARM_ID = "farm-hist-01";
    private static final String FIELD_A = "field-a";
    private static final String FIELD_B = "field-b";
    private static final String OWNER_UID = "owner-1";
    private static final String FARMER_UID = "farmer-1";

    @BeforeEach
    void setUp() throws IOException {
        repository = mock(FieldMonitoringRepository.class);
        cropImageService = mock(CropImageService.class);
        authorization = mock(MonitoringAuthorizationService.class);
        aiClient = mock(AiInferenceClient.class);
        fieldRepository = mock(FieldRepository.class);
        storage = new LocalDevelopmentImageStorage(tempDir.toString());

        service = new DiseaseAnalysisService(repository, cropImageService, authorization, aiClient, fieldRepository, null);
        @SuppressWarnings("unchecked")
        ObjectProvider<ImageStorage> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(storage);
        service.setStorageProvider(provider);
    }

    private static Field field(String id, FieldStatus status) {
        Field f = new Field();
        f.setFieldId(id);
        f.setFarmId(FARM_ID);
        f.setStatus(status);
        return f;
    }

    private static byte[] validPngBytes() throws IOException {
        BufferedImage img = new BufferedImage(80, 80, BufferedImage.TYPE_INT_RGB);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(img, "png", out);
        return out.toByteArray();
    }

    @Test
    void ownerReceivesFarmWideDiseaseHistorySortedNewestFirstWithPagination() {
        Field fA = field(FIELD_A, FieldStatus.ACTIVE);
        Field fB = field(FIELD_B, FieldStatus.ACTIVE);
        Field fArch = field("field-arch", FieldStatus.ARCHIVED);

        when(fieldRepository.findByFarmId(FARM_ID)).thenReturn(List.of(fA, fB, fArch));
        when(authorization.requireReadAccess(FARM_ID, FIELD_A, OWNER_UID)).thenReturn(fA);
        when(authorization.requireReadAccess(FARM_ID, FIELD_B, OWNER_UID)).thenReturn(fB);

        Map<String, Object> a1 = Map.of("analysisId", "an-1", "analysisType", DiseaseAnalysisService.ANALYSIS_TYPE,
                "farmId", FARM_ID, "fieldId", FIELD_A, "createdAtEpochMs", 1000L);
        Map<String, Object> a2 = Map.of("analysisId", "an-2", "analysisType", DiseaseAnalysisService.ANALYSIS_TYPE,
                "farmId", FARM_ID, "fieldId", FIELD_B, "createdAtEpochMs", 3000L);
        Map<String, Object> a3 = Map.of("analysisId", "an-3", "analysisType", DiseaseAnalysisService.ANALYSIS_TYPE,
                "farmId", FARM_ID, "fieldId", FIELD_A, "createdAtEpochMs", 2000L);
        Map<String, Object> nonDisease = Map.of("analysisId", "ag-1", "analysisType", "SOIL_ADVISORY",
                "farmId", FARM_ID, "fieldId", FIELD_A, "createdAtEpochMs", 4000L);

        when(repository.page(eq("ai_analysis_results"), eq(FARM_ID), eq(FIELD_A), isNull(), anyInt(), anyMap(), isNull(), isNull()))
                .thenReturn(new CursorPage<>(List.of(a1, a3, nonDisease), null, false));
        when(repository.page(eq("ai_analysis_results"), eq(FARM_ID), eq(FIELD_B), isNull(), anyInt(), anyMap(), isNull(), isNull()))
                .thenReturn(new CursorPage<>(List.of(a2), null, false));

        CursorPage<Map<String, Object>> page1 = service.listForFarm(FARM_ID, OWNER_UID, null, null, 2);
        assertEquals(2, page1.items().size());
        assertEquals("an-2", page1.items().get(0).get("analysisId"));
        assertEquals("an-3", page1.items().get(1).get("analysisId"));
        assertTrue(page1.hasNext());
        assertNotNull(page1.nextCursor());

        CursorPage<Map<String, Object>> page2 = service.listForFarm(
                FARM_ID, OWNER_UID, null, CursorPagination.encode(page1.nextCursor()), 2);
        assertEquals(1, page2.items().size());
        assertEquals("an-1", page2.items().get(0).get("analysisId"));
        assertFalse(page2.hasNext());
    }

    @Test
    void farmerOnlySeesAnalysesFromAssignedFields() {
        Field fA = field(FIELD_A, FieldStatus.ACTIVE);
        Field fB = field(FIELD_B, FieldStatus.ACTIVE);

        when(fieldRepository.findByFarmId(FARM_ID)).thenReturn(List.of(fA, fB));
        when(authorization.requireReadAccess(FARM_ID, FIELD_A, FARMER_UID)).thenReturn(fA);
        when(authorization.requireReadAccess(FARM_ID, FIELD_B, FARMER_UID))
                .thenThrow(new UnauthorizedResourceAccessException("field", FIELD_B, "Denied"));

        Map<String, Object> a1 = Map.of("analysisId", "an-1", "analysisType", DiseaseAnalysisService.ANALYSIS_TYPE,
                "farmId", FARM_ID, "fieldId", FIELD_A, "createdAtEpochMs", 1000L);
        when(repository.page(eq("ai_analysis_results"), eq(FARM_ID), eq(FIELD_A), isNull(), anyInt(), anyMap(), isNull(), isNull()))
                .thenReturn(new CursorPage<>(List.of(a1), null, false));

        CursorPage<Map<String, Object>> page = service.listForFarm(FARM_ID, FARMER_UID, null, null, 20);
        assertEquals(1, page.items().size());
        assertEquals("an-1", page.items().get(0).get("analysisId"));
        verify(repository, never()).page(eq("ai_analysis_results"), eq(FARM_ID), eq(FIELD_B), any(), anyInt(), anyMap(), any(), any());
    }

    @Test
    void deliversHistoricalAnalysisImageDirectlyFromAnalysisStorageKey() throws Exception {
        Field fA = field(FIELD_A, FieldStatus.ACTIVE);
        when(authorization.requireReadAccess(FARM_ID, FIELD_A, OWNER_UID)).thenReturn(fA);

        String legacyUuidKey = "11111111-1111-4111-8111-111111111111.png";
        byte[] bytes = validPngBytes();
        storage.put(legacyUuidKey, bytes);

        when(repository.find("ai_analysis_results", "an-legacy")).thenReturn(Optional.of(Map.of(
                "analysisId", "an-legacy",
                "analysisType", DiseaseAnalysisService.ANALYSIS_TYPE,
                "farmId", FARM_ID,
                "fieldId", FIELD_A,
                "imageStorageKey", legacyUuidKey
        )));

        ImageStorage.StoredImage result = service.getAnalysisImage(FARM_ID, FIELD_A, "an-legacy", OWNER_UID);
        assertEquals("image/png", result.contentType());
        assertArrayEquals(bytes, result.content());
        verifyNoInteractions(cropImageService);

        String namespacedKey = StorageKeyValidator.generateKey(StorageKeyValidator.NAMESPACE_CROP_IMAGES, "png");
        storage.put(namespacedKey, bytes);
        when(repository.find("ai_analysis_results", "an-ns")).thenReturn(Optional.of(Map.of(
                "analysisId", "an-ns",
                "analysisType", DiseaseAnalysisService.ANALYSIS_TYPE,
                "farmId", FARM_ID,
                "fieldId", FIELD_A,
                "imageStorageKey", namespacedKey
        )));
        ImageStorage.StoredImage nsResult = service.getAnalysisImage(FARM_ID, FIELD_A, "an-ns", OWNER_UID);
        assertEquals("image/png", nsResult.contentType());
        assertArrayEquals(bytes, nsResult.content());
    }

    @Test
    void rejectsUnauthorizedOrCrossFarmAnalysisImageAccess() {
        when(authorization.requireReadAccess(FARM_ID, FIELD_A, FARMER_UID))
                .thenThrow(new UnauthorizedResourceAccessException("field", FIELD_A, "Denied"));
        assertThrows(UnauthorizedResourceAccessException.class,
                () -> service.getAnalysisImage(FARM_ID, FIELD_A, "an-1", FARMER_UID));

        Field fA = field(FIELD_A, FieldStatus.ACTIVE);
        when(authorization.requireReadAccess(FARM_ID, FIELD_A, OWNER_UID)).thenReturn(fA);
        when(repository.find("ai_analysis_results", "an-other-farm")).thenReturn(Optional.of(Map.of(
                "analysisId", "an-other-farm",
                "analysisType", DiseaseAnalysisService.ANALYSIS_TYPE,
                "farmId", "other-farm",
                "fieldId", FIELD_A,
                "imageStorageKey", "11111111-1111-4111-8111-111111111111.png"
        )));
        assertThrows(FieldNotFoundException.class,
                () -> service.getAnalysisImage(FARM_ID, FIELD_A, "an-other-farm", OWNER_UID));
    }
}
