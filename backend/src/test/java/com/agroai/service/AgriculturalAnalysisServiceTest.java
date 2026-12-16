package com.agroai.service;

import com.agroai.model.CropType;
import com.agroai.model.Field;
import com.agroai.monitoring.MonitoringAuthorizationService;
import com.agroai.repository.CursorPage;
import com.agroai.repository.FieldMonitoringRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class AgriculturalAnalysisServiceTest {
    private FieldMonitoringRepository repository;
    private MonitoringAuthorizationService authorization;
    private AiInferenceClient aiClient;
    private AgriculturalAnalysisService service;

    @BeforeEach
    void setUp() {
        repository = mock(FieldMonitoringRepository.class);
        authorization = mock(MonitoringAuthorizationService.class);
        aiClient = mock(AiInferenceClient.class);
        service = new AgriculturalAnalysisService(repository, authorization, aiClient);
    }

    @Test
    void createsAgriculturalAnalysisWithTabularInferenceWhenReadingsPresent() {
        Field mockField = new Field();
        mockField.setFieldId("field-1");
        mockField.setFarmId("farm-1");
        mockField.setCropType(CropType.RICE);
        mockField.setAreaHectares(5.0);
        when(authorization.requireWriteAccess("farm-1", "field-1", "uid-1")).thenReturn(mockField);

        List<Map<String, Object>> telemetryItems = List.of(
                Map.of("measurementType", "NITROGEN", "rawValue", 90.0, "unit", "mg/kg", "observedAt", Instant.now().toString(), "validationStatus", "VALID", "source", "MANUAL", "telemetryId", "t-1"),
                Map.of("measurementType", "PHOSPHORUS", "rawValue", 42.0, "unit", "mg/kg", "observedAt", Instant.now().toString(), "validationStatus", "VALID", "source", "MANUAL", "telemetryId", "t-2"),
                Map.of("measurementType", "POTASSIUM", "rawValue", 43.0, "unit", "mg/kg", "observedAt", Instant.now().toString(), "validationStatus", "VALID", "source", "MANUAL", "telemetryId", "t-3"),
                Map.of("measurementType", "AIR_TEMPERATURE", "rawValue", 24.5, "unit", "C", "observedAt", Instant.now().toString(), "validationStatus", "VALID", "source", "MANUAL", "telemetryId", "t-4"),
                Map.of("measurementType", "RELATIVE_HUMIDITY", "rawValue", 78.0, "unit", "%", "observedAt", Instant.now().toString(), "validationStatus", "VALID", "source", "MANUAL", "telemetryId", "t-5"),
                Map.of("measurementType", "SOIL_PH", "rawValue", 6.5, "unit", "pH", "observedAt", Instant.now().toString(), "validationStatus", "VALID", "source", "MANUAL", "telemetryId", "t-6"),
                Map.of("measurementType", "RAINFALL", "rawValue", 150.0, "unit", "mm", "observedAt", Instant.now().toString(), "validationStatus", "VALID", "source", "MANUAL", "telemetryId", "t-7"),
                Map.of("measurementType", "SOIL_MOISTURE", "rawValue", 45.0, "unit", "%", "observedAt", Instant.now().toString(), "validationStatus", "VALID", "source", "MANUAL", "telemetryId", "t-8")
        );

        CursorPage<Map<String, Object>> page = new CursorPage<>(telemetryItems, null, false);
        when(repository.page(eq("soil_telemetry"), eq("farm-1"), eq("field-1"), isNull(), anyInt(), anyMap(), isNull(), isNull()))
                .thenReturn(page);

        when(aiClient.inferTabular(anyMap())).thenReturn(Map.of(
                "water_need", "Low",
                "field_status", "Healthy",
                "water_need_confidence", 0.98,
                "field_status_confidence", 0.95,
                "recommended_crop", "rice",
                "crop_confidence", 0.99,
                "model_version", "tabular-pipeline-v2.0",
                "disclaimer", "Agronomic rule-derived model notice"
        ));

        Map<String, Object> result = service.create("farm-1", "field-1", "uid-1");

        assertNotNull(result);
        assertEquals("COMPLETED", result.get("status"));
        assertEquals("COMPLETED", result.get("tabularStatus"));
        assertEquals("Low", result.get("predictedWaterNeed"));
        assertEquals("Healthy", result.get("predictedFieldStatus"));
        assertEquals("rice", result.get("recommendedCrop"));
        assertEquals(0.98, result.get("waterNeedConfidence"));
        assertEquals("tabular-pipeline-v2.0", result.get("tabularModelVersion"));
        assertEquals("rule_derived", result.get("labelProvenance"));
        assertEquals("MODEL_UNAVAILABLE", result.get("diseaseDetectionStatus"));
        assertNull(result.get("predictedDisease"));

        verify(aiClient).inferTabular(anyMap());
        verify(repository).createWithActivity(eq("ai_analysis_results"), anyString(), anyMap(), anyMap());
    }

    @Test
    void createsAgriculturalAnalysisWithInsufficientTelemetryWhenReadingsEmpty() {
        Field mockField = new Field();
        mockField.setFieldId("field-1");
        mockField.setFarmId("farm-1");
        when(authorization.requireWriteAccess("farm-1", "field-1", "uid-1")).thenReturn(mockField);

        CursorPage<Map<String, Object>> emptyPage = new CursorPage<>(List.of(), null, false);
        when(repository.page(eq("soil_telemetry"), eq("farm-1"), eq("field-1"), isNull(), anyInt(), anyMap(), isNull(), isNull()))
                .thenReturn(emptyPage);

        Map<String, Object> result = service.create("farm-1", "field-1", "uid-1");

        assertNotNull(result);
        assertEquals("INSUFFICIENT_DATA", result.get("status"));
        assertEquals("INSUFFICIENT_DATA", result.get("tabularStatus"));
        verify(aiClient, never()).inferTabular(anyMap());
        verify(repository).createWithActivity(eq("ai_analysis_results"), anyString(), anyMap(), anyMap());
    }

    @Test
    void importedMeasurementsAreNotEligibleForFieldAiInference() {
        Field field = new Field();
        field.setFieldId("field-1");
        field.setFarmId("farm-1");
        when(authorization.requireWriteAccess("farm-1", "field-1", "uid-1")).thenReturn(field);

        String[] types = {"NITROGEN", "PHOSPHORUS", "POTASSIUM", "AIR_TEMPERATURE",
                "RELATIVE_HUMIDITY", "SOIL_PH", "RAINFALL", "SOIL_MOISTURE"};
        String[] units = {"mg/kg", "mg/kg", "mg/kg", "C", "%", "pH", "mm", "%"};
        List<Map<String, Object>> readings = new ArrayList<>();
        for (int i = 0; i < types.length; i++) {
            readings.add(Map.of("measurementType", types[i], "rawValue", 10.0 + i,
                    "unit", units[i], "observedAt", Instant.now().toString(),
                    "validationStatus", "VALID", "source", i == 0 ? "IMPORT" : "MANUAL",
                    "telemetryId", "import-test-" + i));
        }
        when(repository.page(eq("soil_telemetry"), eq("farm-1"), eq("field-1"), isNull(), anyInt(), anyMap(), isNull(), isNull()))
                .thenReturn(new CursorPage<>(readings, null, false));

        Map<String, Object> result = service.create("farm-1", "field-1", "uid-1");

        assertEquals("INSUFFICIENT_DATA", result.get("status"));
        assertEquals("INSUFFICIENT_DATA", result.get("tabularStatus"));
        assertTrue(((List<?>) result.get("missingMeasurements")).contains("NITROGEN"));
        verify(aiClient, never()).inferTabular(anyMap());
    }

    @Test
    void automaticEvaluationQueuesOnlyCompleteFreshValidFieldEvidence() {
        var fields = mock(com.agroai.repository.FieldRepository.class);
        Field field = new Field("farm-1--field-1", "field-1", "farm-1", "Field 1", 1.0);
        when(fields.findById("farm-1--field-1")).thenReturn(java.util.Optional.of(field));
        var queued = new AgriculturalAnalysisService(repository, authorization, aiClient, task -> { }, fields);
        List<Map<String, Object>> items = new ArrayList<>();
        String[] types = {"NITROGEN", "PHOSPHORUS", "POTASSIUM", "AIR_TEMPERATURE", "RELATIVE_HUMIDITY", "SOIL_PH", "RAINFALL", "SOIL_MOISTURE"};
        for (int i = 0; i < types.length; i++) {
            items.add(Map.of("farmId", "farm-1", "fieldId", "farm-1--field-1", "telemetryId", "t-" + i,
                    "measurementType", types[i], "rawValue", 1.0, "validationStatus", "VALID", "source", "SENSOR",
                    "sensorId", "FC28", "observedAt", Instant.now().toString()));
        }
        when(repository.page(eq("soil_telemetry"), eq("farm-1"), eq("farm-1--field-1"), isNull(), anyInt(), anyMap(), isNull(), isNull()))
                .thenReturn(new CursorPage<>(items, null, false));
        when(repository.page(eq("ai_analysis_results"), eq("farm-1"), eq("farm-1--field-1"), isNull(), eq(20), anyMap(), isNull(), isNull()))
                .thenReturn(new CursorPage<>(List.of(), null, false));
        var persistedAutomaticRecord = new java.util.concurrent.atomic.AtomicReference<Map<String, Object>>();
        when(repository.find(eq("ai_analysis_results"), startsWith("analysis_auto_")))
                .thenAnswer(call -> java.util.Optional.ofNullable(persistedAutomaticRecord.get()));
        doAnswer(call -> {
            persistedAutomaticRecord.set(new java.util.LinkedHashMap<>(call.getArgument(2)));
            return null;
        }).when(repository).createWithActivity(eq("ai_analysis_results"), startsWith("analysis_auto_"), anyMap(), anyMap());

        queued.triggerAutomaticEvaluation("farm-1", "farm-1--field-1", "device:dev-1");
        queued.triggerAutomaticEvaluation("farm-1", "farm-1--field-1", "device:dev-1");

        verify(repository).createWithActivity(eq("ai_analysis_results"), startsWith("analysis_auto_"),
                argThat(record -> "AUTOMATIC_REAL_TELEMETRY".equals(record.get("evaluationTrigger"))
                        && "PENDING".equals(record.get("status"))), anyMap());
        verify(authorization, never()).requireWriteAccess(anyString(), anyString(), anyString());
    }

    @Test
    void automaticEvaluationSendsOnlyCompleteRealFeatureVectorToExistingModelClient() {
        var fields = mock(com.agroai.repository.FieldRepository.class);
        Field field = new Field("farm-1--field-1", "field-1", "farm-1", "Field 1", 1.0);
        when(fields.findById("farm-1--field-1")).thenReturn(java.util.Optional.of(field));
        var automatic = new AgriculturalAnalysisService(repository, authorization, aiClient, Runnable::run, fields);
        String[] types = {"NITROGEN", "PHOSPHORUS", "POTASSIUM", "AIR_TEMPERATURE", "RELATIVE_HUMIDITY", "SOIL_PH", "RAINFALL", "SOIL_MOISTURE"};
        double[] values = {12.0, 22.0, 32.0, 24.0, 65.0, 6.5, 110.0, 42.0};
        List<Map<String, Object>> items = new ArrayList<>();
        for (int i = 0; i < types.length; i++) {
            items.add(Map.of("farmId", "farm-1", "fieldId", "farm-1--field-1", "telemetryId", "real-" + types[i],
                    "measurementType", types[i], "rawValue", values[i], "unit", "sensor-unit",
                    "validationStatus", "VALID", "source", "SENSOR", "sensorId", "validated-sensor",
                    "observedAt", Instant.now().toString()));
        }
        when(repository.page(eq("soil_telemetry"), eq("farm-1"), eq("farm-1--field-1"), isNull(), anyInt(), anyMap(), isNull(), isNull()))
                .thenReturn(new CursorPage<>(items, null, false));
        when(repository.page(eq("ai_analysis_results"), eq("farm-1"), eq("farm-1--field-1"), isNull(), eq(20), anyMap(), isNull(), isNull()))
                .thenReturn(new CursorPage<>(List.of(), null, false));
        when(repository.find(eq("ai_analysis_results"), startsWith("analysis_auto_"))).thenReturn(java.util.Optional.empty());
        when(aiClient.inferTabular(anyMap())).thenReturn(Map.of(
                "water_need", "Low", "field_status", "Healthy", "water_need_confidence", 0.8,
                "field_status_confidence", 0.9, "recommended_crop", "rice", "crop_confidence", 0.7,
                "model_version", "contract-test", "disclaimer", "test response"));

        automatic.triggerAutomaticEvaluation("farm-1", "farm-1--field-1", "device:dev-1");

        verify(aiClient).inferTabular(argThat(features -> features.size() == 8
                && Double.valueOf(12.0).equals(features.get("n"))
                && Double.valueOf(22.0).equals(features.get("p"))
                && Double.valueOf(32.0).equals(features.get("k"))
                && Double.valueOf(24.0).equals(features.get("temperature"))
                && Double.valueOf(65.0).equals(features.get("humidity"))
                && Double.valueOf(6.5).equals(features.get("ph"))
                && Double.valueOf(110.0).equals(features.get("rainfall"))
                && Double.valueOf(42.0).equals(features.get("soil_moisture"))));
        org.mockito.ArgumentCaptor<Map> savedStates = org.mockito.ArgumentCaptor.forClass(Map.class);
        verify(repository, times(2)).updateWithActivity(eq("ai_analysis_results"), startsWith("analysis_auto_"),
                savedStates.capture(), anyMap());
        Map completed = savedStates.getAllValues().get(1);
        assertEquals("COMPLETED", completed.get("tabularStatus"), String.valueOf(completed.get("errorMessage")));
        assertEquals("contract-test", completed.get("tabularModelVersion"));
    }

    @Test
    void automaticEvaluationDoesNotUseOutOfRangeOrStaleTelemetry() {
        var fields = mock(com.agroai.repository.FieldRepository.class);
        var queued = new AgriculturalAnalysisService(repository, authorization, aiClient, task -> { }, fields);
        List<Map<String, Object>> items = List.of(
                Map.of("farmId", "farm-1", "fieldId", "field-1", "telemetryId", "t-old", "measurementType", "NITROGEN",
                        "rawValue", 1.0, "validationStatus", "VALID", "source", "SENSOR", "sensorId", "FC28",
                        "observedAt", Instant.now().minusSeconds(90000).toString()),
                Map.of("farmId", "farm-1", "fieldId", "field-1", "telemetryId", "t-invalid", "measurementType", "PHOSPHORUS",
                        "rawValue", 1.0, "validationStatus", "OUT_OF_RANGE", "source", "MANUAL", "observedAt", Instant.now().toString()));
        when(repository.page(eq("soil_telemetry"), eq("farm-1"), eq("field-1"), isNull(), anyInt(), anyMap(), isNull(), isNull()))
                .thenReturn(new CursorPage<>(items, null, false));

        queued.triggerAutomaticEvaluation("farm-1", "field-1", "device:dev-1");

        verify(repository, never()).createWithActivity(eq("ai_analysis_results"), anyString(), anyMap(), anyMap());
        verify(aiClient, never()).inferTabular(anyMap());
    }

    @Test
    void automaticEvaluationPersistsBoundedInsufficientDataForRealMoistureOnly() {
        var fields = mock(com.agroai.repository.FieldRepository.class);
        Field field = new Field("farm-1--field-1", "field-1", "farm-1", "Field 1", 1.0);
        when(fields.findById("farm-1--field-1")).thenReturn(java.util.Optional.of(field));
        var queued = new AgriculturalAnalysisService(repository, authorization, aiClient, task -> { }, fields);
        Map<String, Object> moisture = Map.of(
                "farmId", "farm-1", "fieldId", "farm-1--field-1", "telemetryId", "soil-real-1",
                "measurementType", "SOIL_MOISTURE", "rawValue", 42.0, "unit", "%",
                "validationStatus", "VALID", "source", "SENSOR", "sensorId", "dev-1:FC-28",
                "observedAt", Instant.now().toString());
        when(repository.page(eq("soil_telemetry"), eq("farm-1"), eq("farm-1--field-1"), isNull(), anyInt(), anyMap(), isNull(), isNull()))
                .thenReturn(new CursorPage<>(List.of(moisture), null, false));
        when(repository.page(eq("ai_analysis_results"), eq("farm-1"), eq("farm-1--field-1"), isNull(), eq(20), anyMap(), isNull(), isNull()))
                .thenReturn(new CursorPage<>(List.of(), null, false));
        var persistedAutomaticRecord = new java.util.concurrent.atomic.AtomicReference<Map<String, Object>>();
        when(repository.find(eq("ai_analysis_results"), startsWith("analysis_auto_")))
                .thenAnswer(call -> java.util.Optional.ofNullable(persistedAutomaticRecord.get()));
        doAnswer(call -> {
            persistedAutomaticRecord.set(new java.util.LinkedHashMap<>(call.getArgument(2)));
            return null;
        }).when(repository).createWithActivity(eq("ai_analysis_results"), startsWith("analysis_auto_"), anyMap(), anyMap());

        queued.triggerAutomaticEvaluation("farm-1", "farm-1--field-1", "device:dev-1");
        queued.triggerAutomaticEvaluation("farm-1", "farm-1--field-1", "device:dev-1");

        verify(repository).createWithActivity(eq("ai_analysis_results"), startsWith("analysis_auto_"),
                argThat(record -> "INSUFFICIENT_DATA".equals(record.get("status"))
                        && "INSUFFICIENT_DATA".equals(record.get("tabularStatus"))
                        && List.of("AIR_TEMPERATURE", "NITROGEN", "PHOSPHORUS", "POTASSIUM", "RAINFALL",
                        "RELATIVE_HUMIDITY", "SOIL_PH").equals(record.get("missingMeasurements"))
                        && List.of("soil-real-1").equals(record.get("telemetryReferences"))
                        && "dev-1:FC-28".equals(((Map<?, ?>) ((List<?>) record.get("measurements")).get(0)).get("sensorId"))),
                anyMap());
        verify(aiClient, never()).inferTabular(anyMap());
    }

    @Test
    void recentInsufficientSnapshotDoesNotBlockEvaluationWhenMissingRealInputsArrive() {
        var fields = mock(com.agroai.repository.FieldRepository.class);
        Field field = new Field("farm-1--field-1", "field-1", "farm-1", "Field 1", 1.0);
        when(fields.findById("farm-1--field-1")).thenReturn(java.util.Optional.of(field));
        var automatic = new AgriculturalAnalysisService(repository, authorization, aiClient, task -> { }, fields);
        String[] types = {"NITROGEN", "PHOSPHORUS", "POTASSIUM", "AIR_TEMPERATURE", "RELATIVE_HUMIDITY", "SOIL_PH", "RAINFALL", "SOIL_MOISTURE"};
        List<Map<String, Object>> evidence = new ArrayList<>();
        for (int i = 0; i < types.length; i++) {
            String reference = "new-" + i;
            evidence.add(Map.of("farmId", "farm-1", "fieldId", "farm-1--field-1", "telemetryId", reference,
                    "measurementType", types[i], "rawValue", 2.0, "validationStatus", "VALID", "source", "MANUAL",
                    "observedAt", Instant.now().toString()));
        }
        when(repository.page(eq("soil_telemetry"), eq("farm-1"), eq("farm-1--field-1"), isNull(), anyInt(), anyMap(), isNull(), isNull()))
                .thenReturn(new CursorPage<>(evidence, null, false));
        List<String> missing = List.of("AIR_TEMPERATURE", "NITROGEN", "PHOSPHORUS", "POTASSIUM", "RAINFALL", "RELATIVE_HUMIDITY", "SOIL_PH");
        Map<String, Object> recentInsufficient = Map.of("farmId", "farm-1", "fieldId", "farm-1--field-1",
                "evaluationTrigger", "AUTOMATIC_REAL_TELEMETRY", "status", "INSUFFICIENT_DATA",
                "missingMeasurements", missing, "createdAt", Instant.now().toString());
        when(repository.page(eq("ai_analysis_results"), eq("farm-1"), eq("farm-1--field-1"), isNull(), eq(20), anyMap(), isNull(), isNull()))
                .thenReturn(new CursorPage<>(List.of(recentInsufficient), null, false));
        when(repository.find(eq("ai_analysis_results"), startsWith("analysis_auto_"))).thenReturn(java.util.Optional.empty());

        automatic.triggerAutomaticEvaluation("farm-1", "farm-1--field-1", "owner-1");

        verify(repository).createWithActivity(eq("ai_analysis_results"), startsWith("analysis_auto_"),
                argThat(record -> "PENDING".equals(record.get("status")) && List.of().equals(record.get("missingMeasurements"))), anyMap());
    }

    @Test
    void automaticEvaluationExcludesSimulatedAndDisabledDht11Measurements() {
        var fields = mock(com.agroai.repository.FieldRepository.class);
        Field field = new Field("farm-1--field-1", "field-1", "farm-1", "Field 1", 1.0);
        when(fields.findById("field-1")).thenReturn(java.util.Optional.of(field));
        var queued = new AgriculturalAnalysisService(repository, authorization, aiClient, task -> { }, fields);
        String[] types = {"NITROGEN", "PHOSPHORUS", "POTASSIUM", "AIR_TEMPERATURE", "RELATIVE_HUMIDITY", "SOIL_PH", "RAINFALL", "SOIL_MOISTURE"};
        List<Map<String, Object>> items = new ArrayList<>();
        for (int i = 0; i < types.length; i++) {
            boolean simulated = "AIR_TEMPERATURE".equals(types[i]);
            boolean disabledSensor = "RELATIVE_HUMIDITY".equals(types[i]);
            items.add(Map.of("farmId", "farm-1", "fieldId", "field-1", "telemetryId", "t-" + i,
                    "measurementType", types[i], "rawValue", 1.0, "validationStatus", "VALID",
                    "source", simulated ? "SIMULATED" : "SENSOR", "sensorId", disabledSensor ? "DHT11" : "FC28",
                    "observedAt", Instant.now().toString()));
        }
        when(repository.page(eq("soil_telemetry"), eq("farm-1"), eq("field-1"), isNull(), anyInt(), anyMap(), isNull(), isNull()))
                .thenReturn(new CursorPage<>(items, null, false));
        when(repository.page(eq("ai_analysis_results"), eq("farm-1"), eq("field-1"), isNull(), eq(20), anyMap(), isNull(), isNull()))
                .thenReturn(new CursorPage<>(List.of(), null, false));
        when(repository.find(eq("ai_analysis_results"), startsWith("analysis_auto_"))).thenReturn(java.util.Optional.empty());

        queued.triggerAutomaticEvaluation("farm-1", "field-1", "device:dev-1");

        verify(repository).createWithActivity(eq("ai_analysis_results"), startsWith("analysis_auto_"),
                argThat(record -> "INSUFFICIENT_DATA".equals(record.get("status"))
                        && List.of("AIR_TEMPERATURE", "RELATIVE_HUMIDITY").equals(record.get("missingMeasurements"))), anyMap());
        verify(aiClient, never()).inferTabular(anyMap());
    }

    @Test
    void automaticEvaluationRecoversAStaleFailedRecordWithABoundedRetryCount() {
        var fields = mock(com.agroai.repository.FieldRepository.class);
        Field field = new Field("farm-1--field-1", "field-1", "farm-1", "Field 1", 1.0);
        when(fields.findById("farm-1--field-1")).thenReturn(java.util.Optional.of(field));
        var queued = new AgriculturalAnalysisService(repository, authorization, aiClient, task -> { }, fields);
        String[] types = {"NITROGEN", "PHOSPHORUS", "POTASSIUM", "AIR_TEMPERATURE", "RELATIVE_HUMIDITY", "SOIL_PH", "RAINFALL", "SOIL_MOISTURE"};
        List<Map<String, Object>> items = new ArrayList<>();
        List<String> references = new ArrayList<>();
        for (int i = 0; i < types.length; i++) {
            String ref = "t-" + i;
            references.add(ref);
            items.add(Map.of("farmId", "farm-1", "fieldId", "farm-1--field-1", "telemetryId", ref,
                    "measurementType", types[i], "rawValue", 1.0, "validationStatus", "VALID", "source", "SENSOR",
                    "sensorId", "FC28", "observedAt", Instant.now().toString()));
        }
        when(repository.page(eq("soil_telemetry"), eq("farm-1"), eq("farm-1--field-1"), isNull(), anyInt(), anyMap(), isNull(), isNull()))
                .thenReturn(new CursorPage<>(items, null, false));
        references.sort(String::compareTo);
        String signature = "farm-1|farm-1--field-1|" + String.join("|", references) + "|missing=";
        String analysisId = "analysis_auto_" + java.util.UUID.nameUUIDFromBytes(signature.getBytes(java.nio.charset.StandardCharsets.UTF_8));
        Map<String, Object> staleFailed = new java.util.LinkedHashMap<>(Map.of(
                "analysisId", analysisId, "farmId", "farm-1", "fieldId", "farm-1--field-1",
                "evaluationTrigger", "AUTOMATIC_REAL_TELEMETRY", "status", "FAILED", "tabularStatus", "FAILED",
                "automaticRetryCount", 1, "updatedAt", Instant.now().minusSeconds(600).toString()));
        when(repository.find("ai_analysis_results", analysisId)).thenReturn(java.util.Optional.of(staleFailed));

        queued.triggerAutomaticEvaluation("farm-1", "farm-1--field-1", "device:dev-1");

        verify(repository).updateWithActivity(eq("ai_analysis_results"), eq(analysisId),
                argThat(record -> "PENDING".equals(record.get("status"))
                        && Integer.valueOf(2).equals(record.get("automaticRetryCount"))), anyMap());
        verify(repository, never()).createWithActivity(eq("ai_analysis_results"), anyString(), anyMap(), anyMap());
    }

    @Test
    void createsAnalysisAsynchronouslyWithPendingInitialState() {
        Field mockField = new Field();
        mockField.setFieldId("field-1");
        mockField.setFarmId("farm-1");
        when(authorization.requireWriteAccess("farm-1", "field-1", "uid-1")).thenReturn(mockField);

        // Async executor that delays execution
        java.util.concurrent.Executor delayedExecutor = task -> { /* do not run immediately */ };
        AgriculturalAnalysisService asyncService = new AgriculturalAnalysisService(repository, authorization, aiClient, delayedExecutor);

        Map<String, Object> result = asyncService.create("farm-1", "field-1", "uid-1", true);

        assertNotNull(result);
        assertEquals("PENDING", result.get("status"));
        assertEquals("PENDING", result.get("tabularStatus"));
        verify(repository).createWithActivity(eq("ai_analysis_results"), anyString(), anyMap(), anyMap());
    }

    @Test
    void handlesInferenceFailureGracefully() {
        Field mockField = new Field();
        mockField.setFieldId("field-1");
        mockField.setFarmId("farm-1");
        when(authorization.requireWriteAccess("farm-1", "field-1", "uid-1")).thenReturn(mockField);

        List<Map<String, Object>> telemetryItems = List.of(
                Map.of("measurementType", "NITROGEN", "rawValue", 90.0, "unit", "mg/kg", "observedAt", Instant.now().toString(), "validationStatus", "VALID", "source", "MANUAL", "telemetryId", "t-1"),
                Map.of("measurementType", "PHOSPHORUS", "rawValue", 42.0, "unit", "mg/kg", "observedAt", Instant.now().toString(), "validationStatus", "VALID", "source", "MANUAL", "telemetryId", "t-2"),
                Map.of("measurementType", "POTASSIUM", "rawValue", 43.0, "unit", "mg/kg", "observedAt", Instant.now().toString(), "validationStatus", "VALID", "source", "MANUAL", "telemetryId", "t-3"),
                Map.of("measurementType", "AIR_TEMPERATURE", "rawValue", 24.5, "unit", "C", "observedAt", Instant.now().toString(), "validationStatus", "VALID", "source", "MANUAL", "telemetryId", "t-4"),
                Map.of("measurementType", "RELATIVE_HUMIDITY", "rawValue", 78.0, "unit", "%", "observedAt", Instant.now().toString(), "validationStatus", "VALID", "source", "MANUAL", "telemetryId", "t-5"),
                Map.of("measurementType", "SOIL_PH", "rawValue", 6.5, "unit", "pH", "observedAt", Instant.now().toString(), "validationStatus", "VALID", "source", "MANUAL", "telemetryId", "t-6"),
                Map.of("measurementType", "RAINFALL", "rawValue", 150.0, "unit", "mm", "observedAt", Instant.now().toString(), "validationStatus", "VALID", "source", "MANUAL", "telemetryId", "t-7"),
                Map.of("measurementType", "SOIL_MOISTURE", "rawValue", 45.0, "unit", "%", "observedAt", Instant.now().toString(), "validationStatus", "VALID", "source", "MANUAL", "telemetryId", "t-8")
        );
        when(repository.page(eq("soil_telemetry"), eq("farm-1"), eq("field-1"), isNull(), anyInt(), anyMap(), isNull(), isNull()))
                .thenReturn(new CursorPage<>(telemetryItems, null, false));

        when(aiClient.inferTabular(anyMap())).thenThrow(new RuntimeException("AI inference timeout"));

        Map<String, Object> result = service.create("farm-1", "field-1", "uid-1");

        assertNotNull(result);
        assertEquals("COMPLETED", result.get("status"));
        assertEquals("FAILED", result.get("tabularStatus"));
        assertEquals("AI inference timeout", result.get("tabularErrorMessage"));
        verify(repository, atLeastOnce()).updateWithActivity(eq("ai_analysis_results"), anyString(), anyMap(), anyMap());
    }

    @Test
    void getRetrievesExistingAnalysisForAuthorizedUser() {
        Field mockField = new Field();
        mockField.setFieldId("field-1");
        mockField.setFarmId("farm-1");
        when(authorization.requireReadAccess("farm-1", "field-1", "uid-1")).thenReturn(mockField);

        Map<String, Object> stored = Map.of("analysisId", "an-123", "farmId", "farm-1", "fieldId", "field-1", "status", "COMPLETED");
        when(repository.find("ai_analysis_results", "an-123")).thenReturn(java.util.Optional.of(stored));

        Map<String, Object> result = service.get("farm-1", "field-1", "an-123", "uid-1");
        assertNotNull(result);
        assertEquals("an-123", result.get("analysisId"));
    }

    @Test
    void getThrowsWhenFieldMismatch() {
        Field mockField = new Field();
        mockField.setFieldId("field-1");
        mockField.setFarmId("farm-1");
        when(authorization.requireReadAccess("farm-1", "field-1", "uid-1")).thenReturn(mockField);

        Map<String, Object> stored = Map.of("analysisId", "an-123", "farmId", "farm-1", "fieldId", "other-field", "status", "COMPLETED");
        when(repository.find("ai_analysis_results", "an-123")).thenReturn(java.util.Optional.of(stored));

        assertThrows(com.agroai.exception.FieldNotFoundException.class,
                () -> service.get("farm-1", "field-1", "an-123", "uid-1"));
    }

    @Test
    void listPagesAnalysesForField() {
        Field mockField = new Field();
        mockField.setFieldId("field-1");
        mockField.setFarmId("farm-1");
        when(authorization.requireReadAccess("farm-1", "field-1", "uid-1")).thenReturn(mockField);

        CursorPage<Map<String, Object>> page = new CursorPage<>(
                List.of(Map.of("analysisId", "an-1", "farmId", "farm-1", "fieldId", "field-1")), null, false);
        when(repository.page(eq("ai_analysis_results"), eq("farm-1"), eq("field-1"), isNull(), eq(25), anyMap(), isNull(), isNull()))
                .thenReturn(page);

        CursorPage<Map<String, Object>> result = service.list("farm-1", "field-1", "uid-1", null, 25);
        assertNotNull(result);
        assertEquals(1, result.items().size());
    }

    @Test
    void getLatestForFarmReturnsMapOfAnalysesForActiveFields() {
        com.agroai.repository.FieldRepository mockFieldRepo = mock(com.agroai.repository.FieldRepository.class);
        AgriculturalAnalysisService farmService = new AgriculturalAnalysisService(
                repository, authorization, aiClient, java.util.concurrent.ForkJoinPool.commonPool(), mockFieldRepo);

        Field f1 = new Field();
        f1.setFieldId("farm-1--f-1");
        f1.setLocalFieldId("f-1");
        f1.setFarmId("farm-1");
        f1.setStatus(com.agroai.model.FieldStatus.ACTIVE);

        Field f2 = new Field();
        f2.setFieldId("farm-1--f-2");
        f2.setLocalFieldId("f-2");
        f2.setFarmId("farm-1");
        f2.setStatus(com.agroai.model.FieldStatus.ACTIVE);

        when(mockFieldRepo.findByFarmId("farm-1")).thenReturn(List.of(f1, f2));
        when(authorization.requireReadAccess("farm-1", "farm-1--f-1", "uid-1")).thenReturn(f1);
        when(authorization.requireReadAccess("farm-1", "farm-1--f-2", "uid-1")).thenReturn(f2);

        Map<String, Object> analysis1 = Map.of(
                "analysisId", "an-1",
                "fieldId", "farm-1--f-1",
                "status", "COMPLETED",
                "predictedWaterNeed", "Low"
        );
        Map<String, Object> analysis2 = Map.of(
                "analysisId", "an-2",
                "fieldId", "farm-1--f-2",
                "status", "PENDING"
        );

        when(repository.page(eq("ai_analysis_results"), eq("farm-1"), eq("farm-1--f-1"), isNull(), anyInt(), anyMap(), isNull(), isNull()))
                .thenReturn(new CursorPage<>(List.of(analysis1), null, false));
        when(repository.page(eq("ai_analysis_results"), eq("farm-1"), eq("farm-1--f-2"), isNull(), anyInt(), anyMap(), isNull(), isNull()))
                .thenReturn(new CursorPage<>(List.of(analysis2), null, false));

        Map<String, Map<String, Object>> latest = farmService.getLatestForFarm("farm-1", "uid-1");

        assertNotNull(latest);
        assertTrue(latest.containsKey("farm-1--f-1"));
        assertTrue(latest.containsKey("f-1")); // localFieldId alias
        assertEquals("Low", latest.get("farm-1--f-1").get("predictedWaterNeed"));
        assertTrue(latest.containsKey("farm-1--f-2"));
        assertEquals("PENDING", latest.get("farm-1--f-2").get("status"));
        verify(authorization).requireFarmReadAccess("farm-1", "uid-1");
    }

    @Test
    void getLatestForFarmThrowsWhenUserUnauthorized() {
        doThrow(new com.agroai.exception.UnauthorizedResourceAccessException("farm", "farm-other", "Denied"))
                .when(authorization).requireFarmReadAccess("farm-other", "uid-bad");

        assertThrows(com.agroai.exception.UnauthorizedResourceAccessException.class,
                () -> service.getLatestForFarm("farm-other", "uid-bad"));
    }
}
