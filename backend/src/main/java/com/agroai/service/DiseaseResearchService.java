package com.agroai.service;

import com.agroai.exception.FieldNotFoundException;
import com.agroai.model.Field;
import com.agroai.monitoring.MonitoringActivity;
import com.agroai.monitoring.MonitoringAuthorizationService;
import com.agroai.repository.CursorPage;
import com.agroai.repository.FieldMonitoringRepository;
import com.agroai.util.CursorPagination;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import jakarta.annotation.PreDestroy;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

@Service
public class DiseaseResearchService {
    private static final Logger log = LoggerFactory.getLogger(DiseaseResearchService.class);
    public static final String COLLECTION = "disease_research_reports";
    private static final int MAX_ATTEMPTS_PER_ANALYSIS = 3;
    private static final int RESEARCH_WORKER_THREADS = 2;
    private static final int RESEARCH_QUEUE_CAPACITY = 16;

    private final FieldMonitoringRepository repository;
    private final MonitoringAuthorizationService authorization;
    private final AiInferenceClient aiClient;
    private final ExecutorService executor;

    public DiseaseResearchService(FieldMonitoringRepository repository,
                                  MonitoringAuthorizationService authorization,
                                  AiInferenceClient aiClient) {
        this.repository = repository;
        this.authorization = authorization;
        this.aiClient = aiClient;
        AtomicInteger threadIndex = new AtomicInteger(1);
        this.executor = new ThreadPoolExecutor(
                RESEARCH_WORKER_THREADS,
                RESEARCH_WORKER_THREADS,
                0L,
                TimeUnit.MILLISECONDS,
                new ArrayBlockingQueue<>(RESEARCH_QUEUE_CAPACITY),
                r -> {
                    Thread t = new Thread(r, "agroai-research-worker-" + threadIndex.getAndIncrement());
                    t.setDaemon(false);
                    return t;
                },
                new ThreadPoolExecutor.AbortPolicy()
        );
    }

    @PreDestroy
    public void shutdown() {
        executor.shutdown();
        try {
            if (!executor.awaitTermination(15, TimeUnit.SECONDS)) {
                executor.shutdownNow();
            }
        } catch (InterruptedException e) {
            executor.shutdownNow();
            Thread.currentThread().interrupt();
        }
    }

    public Map<String, Object> triggerAsync(String farmId, String fieldId, String analysisId, String uid) {
        return triggerInternal(farmId, fieldId, analysisId, uid, true);
    }

    public Map<String, Object> triggerSyncForTest(String farmId, String fieldId, String analysisId, String uid) {
        return triggerInternal(farmId, fieldId, analysisId, uid, false);
    }

    private Map<String, Object> triggerInternal(String farmId, String fieldId, String analysisId, String uid, boolean async) {
        Field authorizedField = authorization.requireWriteAccess(farmId, fieldId, uid);
        String canonicalFieldId = authorizedField != null && authorizedField.getFieldId() != null
                ? authorizedField.getFieldId()
                : fieldId;

        Map<String, Object> analysis = repository.find("ai_analysis_results", analysisId)
                .orElseThrow(() -> new FieldNotFoundException(analysisId));
        if (!farmId.equals(analysis.get("farmId")) || !canonicalFieldId.equals(analysis.get("fieldId"))) {
            throw new FieldNotFoundException(analysisId);
        }
        if (!DiseaseAnalysisService.ANALYSIS_TYPE.equals(analysis.get("analysisType")) ||
                !"COMPLETED".equals(analysis.get("status"))) {
            throw new IllegalStateException("Disease research requires a COMPLETED disease analysis");
        }

        String currentResearchStatus = String.valueOf(analysis.getOrDefault("researchStatus", ""));
        if ("PENDING".equals(currentResearchStatus) || "PROCESSING".equals(currentResearchStatus)) {
            return analysis;
        }

        List<Map<String, Object>> priorReports = listRawForAnalysis(farmId, canonicalFieldId, analysisId);
        if (priorReports.size() >= MAX_ATTEMPTS_PER_ANALYSIS) {
            throw new IllegalArgumentException("Maximum disease research retry limit (" + MAX_ATTEMPTS_PER_ANALYSIS + ") reached for this analysis");
        }

        Instant now = Instant.now();
        String researchId = "research_" + UUID.randomUUID();
        String diseaseName = String.valueOf(analysis.getOrDefault("diseaseName", analysis.get("predictedClass")));
        String cropName = authorizedField != null && authorizedField.getCropType() != null
                ? authorizedField.getCropType().name()
                : null;
        Double confidence = analysis.get("confidence") instanceof Number n ? n.doubleValue() : null;
        Boolean isHealthy = analysis.get("isHealthy") instanceof Boolean b ? b : null;

        Map<String, Object> report = new LinkedHashMap<>();
        report.put("researchId", researchId);
        report.put("id", researchId);
        report.put("analysisId", analysisId);
        report.put("farmId", farmId);
        report.put("fieldId", canonicalFieldId);
        report.put("requestedByUid", uid);
        report.put("diseaseName", diseaseName);
        report.put("cropName", cropName);
        report.put("confidence", confidence);
        report.put("isHealthy", isHealthy);
        report.put("researchStatus", "PENDING");
        report.put("sources", List.of());
        report.put("bengaliReport", null);
        report.put("queriesUsed", List.of());
        report.put("attemptNumber", priorReports.size() + 1);
        report.put("createdAt", now.toString());
        report.put("createdAtEpochMs", now.toEpochMilli());

        repository.createWithActivity(COLLECTION, researchId, report,
                MonitoringActivity.create(farmId, canonicalFieldId, uid, "DISEASE_RESEARCH_REQUESTED", "RESEARCH", researchId,
                        "Disease research requested for " + analysisId));

        analysis.put("researchStatus", "PENDING");
        analysis.put("latestResearchId", researchId);
        analysis.put("updatedAt", now.toString());
        analysis.put("updatedAtEpochMs", now.toEpochMilli());
        repository.updateWithActivity("ai_analysis_results", analysisId, analysis,
                MonitoringActivity.create(farmId, canonicalFieldId, uid, "DISEASE_RESEARCH_LINKED", "ANALYSIS", analysisId,
                        "Linked research job " + researchId));

        if (async) {
            Map<String, Object> reportCopy = new LinkedHashMap<>(report);
            try {
                CompletableFuture.runAsync(() -> executeWorker(farmId, canonicalFieldId, analysisId, researchId, uid, reportCopy), executor);
            } catch (RejectedExecutionException ex) {
                report.put("researchStatus", "FAILED");
                report.put("errorCode", "RESEARCH_QUEUE_FULL");
                report.put("errorMessage", "Research worker queue is full; please try again shortly.");
                report.put("updatedAt", Instant.now().toString());
                repository.updateWithActivity(COLLECTION, researchId, report,
                        MonitoringActivity.create(farmId, canonicalFieldId, uid, "DISEASE_RESEARCH_FAILED", "RESEARCH", researchId,
                                "Research queue full"));
                updateAnalysisResearchSnapshot(farmId, canonicalFieldId, analysisId, uid, "FAILED", researchId, report);
                throw new IllegalStateException("Disease research queue is currently busy; please retry shortly", ex);
            }
            return new LinkedHashMap<>(report);
        } else {
            executeWorker(farmId, canonicalFieldId, analysisId, researchId, uid, report);
            return report;
        }
    }

    private void executeWorker(String farmId, String canonicalFieldId, String analysisId, String researchId, String uid, Map<String, Object> report) {
        try {
            report.put("researchStatus", "PROCESSING");
            report.put("updatedAt", Instant.now().toString());
            repository.updateWithActivity(COLLECTION, researchId, report,
                    MonitoringActivity.create(farmId, canonicalFieldId, uid, "DISEASE_RESEARCH_PROCESSING", "RESEARCH", researchId,
                            "Selenium disease research started"));

            updateAnalysisResearchSnapshot(farmId, canonicalFieldId, analysisId, uid, "PROCESSING", researchId, null);

            Map<String, Object> reqPayload = new LinkedHashMap<>();
            reqPayload.put("analysisId", analysisId);
            reqPayload.put("diseaseName", report.get("diseaseName"));
            if (report.get("cropName") != null) reqPayload.put("cropName", report.get("cropName"));
            if (report.get("confidence") != null) reqPayload.put("confidence", report.get("confidence"));
            if (report.get("isHealthy") != null) reqPayload.put("isHealthy", report.get("isHealthy"));
            reqPayload.put("maxResults", 5);
            Map<String, Object> telemetryCtx = buildTelemetryContext(farmId, canonicalFieldId);
            if (!telemetryCtx.isEmpty()) {
                reqPayload.put("telemetryContext", telemetryCtx);
            }

            Map<String, Object> aiResp = aiClient.researchDisease(reqPayload);
            String rStatus = normalizeResearchStatus(
                    String.valueOf(aiResp.getOrDefault("researchStatus", "FAILED")),
                    aiResp);

            report.put("researchStatus", rStatus);
            report.put("lowConfidenceWarning", Boolean.TRUE.equals(aiResp.get("lowConfidenceWarning")));
            report.put("queriesUsed", aiResp.getOrDefault("queriesUsed", List.of()));
            report.put("sources", aiResp.getOrDefault("sources", List.of()));
            report.put("bengaliReport", aiResp.get("bengaliReport"));
            report.put("advisory", aiResp.get("advisory"));
            report.put("englishRecommendations", extractEnglishRecommendations(aiResp));
            report.put("banglaRecommendations", extractBanglaRecommendations(aiResp));
            report.put("errorCode", aiResp.get("errorCode"));
            report.put("errorMessage", aiResp.get("errorMessage"));
            report.put("seleniumVersion", aiResp.get("seleniumVersion"));
            report.put("browserInfo", aiResp.get("browserInfo"));
            report.put("searchProvidersAttempted", aiResp.getOrDefault("searchProvidersAttempted", List.of()));
            report.put("successfulProvider", aiResp.get("successfulProvider"));
            report.put("fallbackUsed", Boolean.TRUE.equals(aiResp.get("fallbackUsed")));
            report.put("fallbackReason", aiResp.get("fallbackReason"));
            report.put("sourceCount", aiResp.getOrDefault("sourceCount", 0));
            report.put("validatedSourceCount", aiResp.getOrDefault("validatedSourceCount", 0));
            report.put("providersAttempted", aiResp.getOrDefault("providersAttempted", List.of()));
            report.put("successfulProviders", aiResp.getOrDefault("successfulProviders", List.of()));
            report.put("failedProviders", aiResp.getOrDefault("failedProviders", List.of()));
            report.put("providerFailureReasons", aiResp.getOrDefault("providerFailureReasons", Map.of()));
            report.put("providerStatuses", aiResp.getOrDefault("providerStatuses", Map.of()));
            report.put("duplicateCount", aiResp.getOrDefault("duplicateCount", 0));
            report.put("researchPapers", aiResp.getOrDefault("researchPapers", List.of()));
            report.put("sourceReferences", aiResp.getOrDefault("sourceReferences", aiResp.getOrDefault("sources", List.of())));
            report.put("evidenceQuality", aiResp.getOrDefault("evidenceQuality", "LIMITED"));
            report.put("bamisStatus", aiResp.getOrDefault("bamisStatus", Map.of()));
            report.put("retrievalTimestamp", aiResp.getOrDefault("retrievalTimestamp", Instant.now().toString()));
            report.put("retrievedAt", aiResp.get("retrievedAt") != null ? String.valueOf(aiResp.get("retrievedAt")) : Instant.now().toString());
        } catch (Exception e) {
            log.warn("Disease research failed for analysis={} research={}: {}", analysisId, researchId, e.getMessage());
            report.put("researchStatus", "FAILED");
            report.put("errorCode", "RESEARCH_WORKER_FAILED");
            report.put("errorMessage", "Background research service failed; disease prediction remains valid.");
            report.put("sources", List.of());
            report.put("bengaliReport", null);
        }

        Instant doneAt = Instant.now();
        report.put("updatedAt", doneAt.toString());
        report.put("updatedAtEpochMs", doneAt.toEpochMilli());
        repository.updateWithActivity(COLLECTION, researchId, report,
                MonitoringActivity.create(farmId, canonicalFieldId, uid, "DISEASE_RESEARCH_" + report.get("researchStatus"), "RESEARCH", researchId,
                        "Disease research status: " + report.get("researchStatus")));

        updateAnalysisResearchSnapshot(farmId, canonicalFieldId, analysisId, uid,
                String.valueOf(report.get("researchStatus")), researchId, report);
    }

    private void updateAnalysisResearchSnapshot(String farmId, String canonicalFieldId, String analysisId, String uid,
                                                String status, String researchId, Map<String, Object> completedReport) {
        try {
            Map<String, Object> latest = repository.find("ai_analysis_results", analysisId).orElse(null);
            if (latest == null) return;
            if (!farmId.equals(latest.get("farmId")) || !canonicalFieldId.equals(latest.get("fieldId"))) {
                log.warn("Skipped research snapshot sync for analysis {} due to scope mismatch (expected {}/{})",
                        analysisId, farmId, canonicalFieldId);
                return;
            }
            latest.put("researchStatus", status);
            latest.put("latestResearchId", researchId);
            if (completedReport != null) {
                Map<String, Object> snapshot = new LinkedHashMap<>();
                snapshot.put("researchId", researchId);
                snapshot.put("researchStatus", status);
                snapshot.put("lowConfidenceWarning", Boolean.TRUE.equals(completedReport.get("lowConfidenceWarning")));
                snapshot.put("sources", completedReport.getOrDefault("sources", List.of()));
                snapshot.put("bengaliReport", completedReport.get("bengaliReport") != null ? completedReport.get("bengaliReport") : Map.of());
                if (completedReport.get("advisory") != null) {
                    snapshot.put("advisory", completedReport.get("advisory"));
                }
                if (completedReport.get("englishRecommendations") != null) {
                    snapshot.put("englishRecommendations", completedReport.get("englishRecommendations"));
                }
                if (completedReport.get("banglaRecommendations") != null) {
                    snapshot.put("banglaRecommendations", completedReport.get("banglaRecommendations"));
                }
                snapshot.put("errorCode", completedReport.get("errorCode") != null ? completedReport.get("errorCode") : "");
                snapshot.put("errorMessage", completedReport.get("errorMessage") != null ? completedReport.get("errorMessage") : "");
                snapshot.put("searchProvidersAttempted", completedReport.getOrDefault("searchProvidersAttempted", List.of()));
                snapshot.put("successfulProvider", completedReport.get("successfulProvider") != null ? completedReport.get("successfulProvider") : "");
                snapshot.put("fallbackUsed", Boolean.TRUE.equals(completedReport.get("fallbackUsed")));
                snapshot.put("fallbackReason", completedReport.get("fallbackReason") != null ? completedReport.get("fallbackReason") : "");
                snapshot.put("sourceCount", completedReport.getOrDefault("sourceCount", 0));
                snapshot.put("validatedSourceCount", completedReport.getOrDefault("validatedSourceCount", 0));
                snapshot.put("providersAttempted", completedReport.getOrDefault("providersAttempted", List.of()));
                snapshot.put("successfulProviders", completedReport.getOrDefault("successfulProviders", List.of()));
                snapshot.put("failedProviders", completedReport.getOrDefault("failedProviders", List.of()));
                snapshot.put("providerFailureReasons", completedReport.getOrDefault("providerFailureReasons", Map.of()));
                snapshot.put("providerStatuses", completedReport.getOrDefault("providerStatuses", Map.of()));
                snapshot.put("duplicateCount", completedReport.getOrDefault("duplicateCount", 0));
                snapshot.put("researchPapers", completedReport.getOrDefault("researchPapers", List.of()));
                snapshot.put("evidenceQuality", completedReport.getOrDefault("evidenceQuality", "LIMITED"));
                snapshot.put("bamisStatus", completedReport.getOrDefault("bamisStatus", Map.of()));
                snapshot.put("retrievalTimestamp", completedReport.getOrDefault("retrievalTimestamp", ""));
                snapshot.put("retrievedAt", completedReport.get("retrievedAt") != null ? completedReport.get("retrievedAt") : "");
                latest.put("researchReport", snapshot);
            }
            latest.put("updatedAt", Instant.now().toString());
            latest.put("updatedAtEpochMs", Instant.now().toEpochMilli());
            repository.updateWithActivity("ai_analysis_results", analysisId, latest,
                    MonitoringActivity.create(farmId, canonicalFieldId, uid, "DISEASE_RESEARCH_SYNC", "ANALYSIS", analysisId,
                            "Updated research status: " + status));
        } catch (Exception e) {
            log.warn("Could not sync research snapshot onto analysis {}: {}", analysisId, e.getMessage());
        }
    }

    public List<Map<String, Object>> listForAnalysis(String farmId, String fieldId, String analysisId, String uid) {
        Field authorizedField = authorization.requireReadAccess(farmId, fieldId, uid);
        String canonicalFieldId = authorizedField != null && authorizedField.getFieldId() != null
                ? authorizedField.getFieldId()
                : fieldId;
        Map<String, Object> analysis = repository.find("ai_analysis_results", analysisId)
                .orElseThrow(() -> new FieldNotFoundException(analysisId));
        if (!farmId.equals(analysis.get("farmId")) || !canonicalFieldId.equals(analysis.get("fieldId"))) {
            throw new FieldNotFoundException(analysisId);
        }
        return listRawForAnalysis(farmId, canonicalFieldId, analysisId);
    }

    public CursorPage<Map<String, Object>> listForField(String farmId, String fieldId, String uid, String cursor, Integer size) {
        return listForField(farmId, fieldId, uid, cursor, size, null);
    }

    public CursorPage<Map<String, Object>> listForField(String farmId, String fieldId, String uid, String cursor, Integer size, String status) {
        Field authorizedField = authorization.requireReadAccess(farmId, fieldId, uid);
        String canonicalFieldId = authorizedField != null && authorizedField.getFieldId() != null
                ? authorizedField.getFieldId()
                : fieldId;
        int pageSize = CursorPagination.validatePageSize(size);
        Map<String, Object> filters = (status != null && !status.isBlank())
                ? Map.of("researchStatus", status.trim().toUpperCase())
                : Map.of();
        CursorPage<Map<String, Object>> page = repository.page(
                COLLECTION, farmId, canonicalFieldId, CursorPagination.decode(cursor), pageSize, filters, null, null);
        if (page == null) return new CursorPage<>(List.of(), null, false);
        List<Map<String, Object>> scoped = page.items().stream()
                .filter(item -> farmId.equals(item.get("farmId")) && canonicalFieldId.equals(item.get("fieldId")))
                .toList();
        return new CursorPage<>(scoped, page.nextCursor(), page.hasNext());
    }

    private Map<String, Object> buildTelemetryContext(String farmId, String canonicalFieldId) {
        Map<String, Object> ctx = new LinkedHashMap<>();
        try {
            CursorPage<Map<String, Object>> agriPage = repository.page(
                    "ai_analysis_results", farmId, canonicalFieldId, null, 5,
                    Map.of("analysisType", "AGRICULTURAL_EVIDENCE_SUMMARY"), null, null);
            if (agriPage != null && agriPage.items() != null) {
                for (Map<String, Object> item : agriPage.items()) {
                    if ("COMPLETED".equals(item.get("status"))) {
                        if (item.get("predictedFieldStatus") != null) {
                            ctx.put("predictedFieldStatus", item.get("predictedFieldStatus"));
                        }
                        if (item.get("predictedWaterNeed") != null) {
                            ctx.put("predictedWaterNeed", item.get("predictedWaterNeed"));
                        }
                        break;
                    }
                }
            }
            CursorPage<Map<String, Object>> telPage = repository.page(
                    "soil_telemetry", farmId, canonicalFieldId, null, 10, Map.of(), null, null);
            if (telPage != null && telPage.items() != null) {
                for (Map<String, Object> t : telPage.items()) {
                    if (!"VALID".equals(t.get("validationStatus"))) continue;
                    String mType = String.valueOf(t.getOrDefault("measurementType", ""));
                    Object raw = t.get("rawValue");
                    if (!(raw instanceof Number)) continue;
                    if ("SOIL_MOISTURE".equals(mType) && !ctx.containsKey("soilMoisture")) ctx.put("soilMoisture", raw);
                    if ("HUMIDITY".equals(mType) && !ctx.containsKey("humidity")) ctx.put("humidity", raw);
                    if ("PH".equals(mType) && !ctx.containsKey("soilPh")) ctx.put("soilPh", raw);
                }
            }
        } catch (Exception e) {
            log.debug("Could not build telemetry context for field {}: {}", canonicalFieldId, e.getMessage());
        }
        return ctx;
    }

    private List<Map<String, Object>> listRawForAnalysis(String farmId, String canonicalFieldId, String analysisId) {
        // Push the analysisId equality filter to the Firestore query so only matching
        // documents are transferred over the network. Fetching 25 docs and filtering
        // in Java was wasteful when a field can have many research reports.
        CursorPage<Map<String, Object>> page = repository.page(COLLECTION, farmId, canonicalFieldId, null, 25,
                Map.of("analysisId", analysisId), null, null);
        if (page == null || page.items() == null) return List.of();
        return page.items().stream()
                .filter(item -> farmId.equals(item.get("farmId"))
                        && canonicalFieldId.equals(item.get("fieldId"))
                        && analysisId.equals(item.get("analysisId")))
                .toList();
    }

    private static String normalizeResearchStatus(String rawStatus, Map<String, Object> aiResp) {
        if ("COMPLETED".equals(rawStatus)) {
            boolean hasBengali = aiResp.get("bengaliReport") instanceof Map<?, ?> b && !b.isEmpty();
            boolean hasAdvisory = aiResp.get("advisory") instanceof Map<?, ?> a && !a.isEmpty();
            boolean hasSources = aiResp.get("sources") instanceof List<?> s && !s.isEmpty();
            boolean hasPapers = aiResp.get("researchPapers") instanceof List<?> p && !p.isEmpty();
            if (!hasBengali && !hasAdvisory && !hasSources && !hasPapers) {
                return "PARTIALLY_COMPLETED";
            }
        }
        return rawStatus;
    }

    private static Map<String, Object> extractEnglishRecommendations(Map<String, Object> aiResp) {
        Map<String, Object> out = new LinkedHashMap<>();
        if (aiResp.get("advisory") instanceof Map<?, ?> adv) {
            if (adv.get("disclaimerEn") != null) {
                out.put("disclaimer", adv.get("disclaimerEn"));
            }
            if (adv.get("escalationReasonEn") != null) {
                out.put("escalationReason", adv.get("escalationReasonEn"));
            }
            if (adv.get("actionableSteps") instanceof List<?> steps && !steps.isEmpty()) {
                List<String> actions = new java.util.ArrayList<>();
                List<String> prevention = new java.util.ArrayList<>();
                for (Object item : steps) {
                    if (item instanceof Map<?, ?> step) {
                        Object title = step.get("titleEn");
                        Object detail = step.get("detailEn");
                        String line = (title != null ? title + ": " : "") + (detail != null ? detail : "");
                        if (!line.isBlank()) {
                            String prio = String.valueOf(step.get("priority"));
                            if ("PREVENTIVE".equals(prio) || "SHORT_TERM".equals(prio)) {
                                prevention.add(line.trim());
                            } else {
                                actions.add(line.trim());
                            }
                        }
                    }
                }
                if (!actions.isEmpty()) out.put("recommendedActions", actions);
                if (!prevention.isEmpty()) out.put("treatmentAndPrevention", prevention);
            }
        }
        if (aiResp.get("englishRecommendations") instanceof Map<?, ?> explicit) {
            explicit.forEach((k, v) -> out.putIfAbsent(String.valueOf(k), v));
        }
        return out;
    }

    private static Map<String, Object> extractBanglaRecommendations(Map<String, Object> aiResp) {
        Map<String, Object> out = new LinkedHashMap<>();
        if (aiResp.get("bengaliReport") instanceof Map<?, ?> bn) {
            if (bn.get("overviewBn") != null || bn.get("summaryBn") != null) {
                out.put("explanation", bn.get("overviewBn") != null ? bn.get("overviewBn") : bn.get("summaryBn"));
            }
            if (bn.get("immediateActionBn") != null) {
                out.put("recommendedActions", bn.get("immediateActionBn"));
            }
            if (bn.get("managementBn") != null || bn.get("preventionBn") != null) {
                Map<String, Object> tm = new LinkedHashMap<>();
                if (bn.get("managementBn") != null) tm.put("management", bn.get("managementBn"));
                if (bn.get("preventionBn") != null) tm.put("prevention", bn.get("preventionBn"));
                out.put("treatmentAndPrevention", tm);
            }
            if (bn.get("referencesBn") != null) {
                out.put("researchSummary", bn.get("referencesBn"));
            }
            if (bn.get("whenToConsultBn") != null) {
                out.put("whenToConsult", bn.get("whenToConsultBn"));
            }
            if (bn.get("cautionBn") != null) {
                out.put("caution", bn.get("cautionBn"));
            }
        }
        if (aiResp.get("banglaRecommendations") instanceof Map<?, ?> explicit) {
            explicit.forEach((k, v) -> out.putIfAbsent(String.valueOf(k), v));
        }
        return out;
    }
}
