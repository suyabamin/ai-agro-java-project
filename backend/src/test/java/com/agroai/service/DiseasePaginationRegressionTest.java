package com.agroai.service;

import com.agroai.config.FirebaseConfig;
import com.agroai.model.Field;
import com.agroai.model.FieldStatus;
import com.agroai.monitoring.CropImageService;
import com.agroai.monitoring.MonitoringAuthorizationService;
import com.agroai.repository.CursorPage;
import com.agroai.repository.FieldRepository;
import com.agroai.repository.FirestoreFieldMonitoringRepository;
import com.agroai.util.CursorPagination;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.spy;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class DiseasePaginationRegressionTest {

    private FirestoreFieldMonitoringRepository repository;
    private CropImageService images;
    private MonitoringAuthorizationService authorization;
    private AiInferenceClient aiClient;
    private FieldRepository fieldRepository;
    private DiseaseAnalysisService service;

    @BeforeEach
    void setUp() {
        repository = spy(new FirestoreFieldMonitoringRepository(new FirebaseConfig()));
        images = mock(CropImageService.class);
        authorization = mock(MonitoringAuthorizationService.class);
        aiClient = mock(AiInferenceClient.class);
        fieldRepository = mock(FieldRepository.class);

        Field field1 = field("farm-1", "farm-1--f1", "f1", FieldStatus.ACTIVE);
        Field field2 = field("farm-1", "farm-1--f2", "f2", FieldStatus.ACTIVE);
        Field otherFarmField = field("farm-2", "farm-2--f1", "f1", FieldStatus.ACTIVE);

        when(authorization.requireReadAccess("farm-1", "f1", "owner-1")).thenReturn(field1);
        when(authorization.requireReadAccess("farm-1", "farm-1--f1", "owner-1")).thenReturn(field1);
        when(authorization.requireReadAccess("farm-1", "f2", "owner-1")).thenReturn(field2);
        when(authorization.requireReadAccess("farm-1", "farm-1--f2", "owner-1")).thenReturn(field2);
        when(authorization.requireReadAccess("farm-2", "f1", "owner-2")).thenReturn(otherFarmField);
        when(fieldRepository.findByFarmId("farm-1")).thenReturn(List.of(field1, field2));

        service = new DiseaseAnalysisService(repository, images, authorization, aiClient, fieldRepository);
    }

    @Test
    @DisplayName("First disease page still returns older DISEASE_DETECTION records when newer summaries fill a page")
    void returnsDiseaseRecordsBehindFullPageOfNewerSummaries() {
        for (int i = 1; i <= 25; i++) {
            seedAnalysis("farm-1", "farm-1--f1", "summary-" + i, "AGRICULTURAL_EVIDENCE_SUMMARY", 5_000L + i);
        }
        for (int i = 1; i <= 5; i++) {
            seedAnalysis("farm-1", "farm-1--f1", "disease-" + i, DiseaseAnalysisService.ANALYSIS_TYPE, 1_000L + i * 100L);
        }

        CursorPage<Map<String, Object>> page1 = service.list("farm-1", "f1", "owner-1", null, 20);

        verify(repository).page(
                eq("ai_analysis_results"),
                eq("farm-1"),
                eq("farm-1--f1"),
                eq(null),
                eq(20),
                eq(Map.of("analysisType", DiseaseAnalysisService.ANALYSIS_TYPE)),
                eq(null),
                eq(null)
        );
        assertEquals(5, page1.items().size());
        assertFalse(page1.hasNext());
        assertEquals(
                List.of("disease-5", "disease-4", "disease-3", "disease-2", "disease-1"),
                page1.items().stream().map(item -> item.get("analysisId")).toList()
        );
    }

    @Test
    @DisplayName("Multi-page cursor pagination returns newest-first disease records with accurate cursors and zero duplicates")
    void multiPagePaginationPreservesOrderingAndUniqueIds() {
        for (int i = 1; i <= 20; i++) {
            seedAnalysis("farm-1", "farm-1--f1", "summary-" + i, "AGRICULTURAL_EVIDENCE_SUMMARY", 10_000L + i);
        }
        for (int i = 1; i <= 5; i++) {
            seedAnalysis("farm-1", "farm-1--f1", "disease-" + i, DiseaseAnalysisService.ANALYSIS_TYPE, 1_000L + i * 100L);
        }

        List<String> collectedIds = new ArrayList<>();
        String encodedCursor = null;
        int pageCount = 0;

        do {
            CursorPage<Map<String, Object>> page = service.list("farm-1", "f1", "owner-1", encodedCursor, 2);
            pageCount++;
            assertTrue(pageCount <= 5);
            for (Map<String, Object> item : page.items()) {
                assertEquals(DiseaseAnalysisService.ANALYSIS_TYPE, item.get("analysisType"));
                collectedIds.add(String.valueOf(item.get("analysisId")));
            }
            if (page.hasNext()) {
                assertNotNull(page.nextCursor());
                String lastReturnedId = String.valueOf(page.items().getLast().get("analysisId"));
                assertEquals(lastReturnedId, page.nextCursor());
                encodedCursor = CursorPagination.encode(page.nextCursor());
            } else {
                assertNull(page.nextCursor());
                encodedCursor = null;
            }
        } while (encodedCursor != null);

        assertEquals(3, pageCount);
        assertEquals(List.of("disease-5", "disease-4", "disease-3", "disease-2", "disease-1"), collectedIds);
        Set<String> uniqueIds = new HashSet<>(collectedIds);
        assertEquals(5, uniqueIds.size());
    }

    @Test
    @DisplayName("Date filtering, empty results, and field isolation work with server-side analysisType filter")
    void dateFilteringEmptyResultsAndFieldIsolation() {
        seedAnalysis("farm-1", "farm-1--f1", "summary-in-range", "AGRICULTURAL_EVIDENCE_SUMMARY", 2_500L);
        seedAnalysis("farm-1", "farm-1--f1", "disease-old", DiseaseAnalysisService.ANALYSIS_TYPE, 1_000L);
        seedAnalysis("farm-1", "farm-1--f1", "disease-mid", DiseaseAnalysisService.ANALYSIS_TYPE, 2_000L);
        seedAnalysis("farm-1", "farm-1--f1", "disease-new", DiseaseAnalysisService.ANALYSIS_TYPE, 3_000L);
        seedAnalysis("farm-1", "farm-1--f2", "disease-other-field", DiseaseAnalysisService.ANALYSIS_TYPE, 2_200L);
        seedAnalysis("farm-2", "farm-2--f1", "disease-other-farm", DiseaseAnalysisService.ANALYSIS_TYPE, 2_200L);

        CursorPage<Map<String, Object>> filtered = service.list("farm-1", "f1", "owner-1", null, 10, 1_500L, 2_800L);
        assertEquals(List.of("disease-mid"), filtered.items().stream().map(m -> m.get("analysisId")).toList());
        assertFalse(filtered.hasNext());
        assertNull(filtered.nextCursor());

        CursorPage<Map<String, Object>> empty = service.list("farm-1", "f1", "owner-1", null, 10, 9_000L, 10_000L);
        assertTrue(empty.items().isEmpty());
        assertFalse(empty.hasNext());
        assertNull(empty.nextCursor());

        seedAnalysis("farm-1", "farm-1--f2", "summary-only-f2", "AGRICULTURAL_EVIDENCE_SUMMARY", 5_000L);
        CursorPage<Map<String, Object>> f2Page = service.list("farm-1", "f2", "owner-1", null, 10);
        assertEquals(List.of("disease-other-field"), f2Page.items().stream().map(m -> m.get("analysisId")).toList());
    }

    @Test
    @DisplayName("Farm-wide listForFarm and getLatestForFarm filter analysisType at repository query level")
    void farmWideQueriesPushAnalysisTypeFilterToRepository() {
        for (int i = 1; i <= 5; i++) {
            seedAnalysis("farm-1", "farm-1--f1", "summary-" + i, "AGRICULTURAL_EVIDENCE_SUMMARY", 9_000L + i);
        }
        seedAnalysis("farm-1", "farm-1--f1", "disease-f1", DiseaseAnalysisService.ANALYSIS_TYPE, 2_000L);
        seedAnalysis("farm-1", "farm-1--f2", "disease-f2", DiseaseAnalysisService.ANALYSIS_TYPE, 3_000L);

        CursorPage<Map<String, Object>> farmPage = service.listForFarm("farm-1", "owner-1", null, null, 10);
        assertEquals(List.of("disease-f2", "disease-f1"), farmPage.items().stream().map(m -> m.get("analysisId")).toList());

        Map<String, Map<String, Object>> latest = service.getLatestForFarm("farm-1", "owner-1");
        assertEquals("disease-f1", latest.get("farm-1--f1").get("analysisId"));
        assertEquals("disease-f2", latest.get("farm-1--f2").get("analysisId"));

        verify(repository).page(
                eq("ai_analysis_results"),
                eq("farm-1"),
                eq("farm-1--f1"),
                eq(null),
                eq(CursorPagination.MAX_PAGE_SIZE),
                eq(Map.of("analysisType", DiseaseAnalysisService.ANALYSIS_TYPE)),
                eq(null),
                eq(null)
        );
        verify(repository).page(
                eq("ai_analysis_results"),
                eq("farm-1"),
                eq("farm-1--f1"),
                eq(null),
                eq(15),
                eq(Map.of("analysisType", DiseaseAnalysisService.ANALYSIS_TYPE)),
                eq(null),
                eq(null)
        );
        verify(authorization, times(2)).requireFarmReadAccess("farm-1", "owner-1");
    }

    private void seedAnalysis(String farmId, String fieldId, String analysisId, String analysisType, long createdAtEpochMs) {
        Map<String, Object> doc = new LinkedHashMap<>();
        doc.put("analysisId", analysisId);
        doc.put("farmId", farmId);
        doc.put("fieldId", fieldId);
        doc.put("analysisType", analysisType);
        doc.put("createdAtEpochMs", createdAtEpochMs);
        doc.put("diseaseName", "Rice_Blast");

        Map<String, Object> activity = new LinkedHashMap<>();
        activity.put("eventId", "evt-" + analysisId);
        activity.put("farmId", farmId);
        activity.put("fieldId", fieldId);
        activity.put("createdAtEpochMs", createdAtEpochMs);

        repository.createWithActivity("ai_analysis_results", analysisId, doc, activity);
    }

    private static Field field(String farmId, String canonicalId, String localId, FieldStatus status) {
        Field f = new Field();
        f.setFarmId(farmId);
        f.setFieldId(canonicalId);
        f.setLocalFieldId(localId);
        f.setStatus(status);
        return f;
    }
}
