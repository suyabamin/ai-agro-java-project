# Milestone B — Spring Boot Backend Stability Report

**Date:** 2026-11-29  
**Commits:** `a7d183a`, `8867e77`, `55a874d`, `14e0143`

---

## 1. Thread Management & Graceful Shutdown
- **`backend/src/main/resources/application.yml`** (`a7d183a`):
  - Bounded Tomcat request threads: `threads.max: 64`, `threads.min-spare: 8`, `max-connections: 512`, `accept-count: 50`.
  - Enabled `server.shutdown: graceful` with `spring.lifecycle.timeout-per-shutdown-phase: 20s`.
- **`backend/src/main/java/com/agroai/service/DiseaseResearchService.java`** (`8867e77`):
  - Replaced unbounded `Executors.newFixedThreadPool(2)` with a bounded `ThreadPoolExecutor(2, 2, 0L, MILLISECONDS, new ArrayBlockingQueue<>(16))` using named worker threads (`agroai-research-worker-*`).
  - Added `@PreDestroy` graceful shutdown (`shutdown()`, 15s `awaitTermination`, then `shutdownNow()`).
  - Handled `RejectedExecutionException` cleanly by marking the research report `FAILED` (`RESEARCH_QUEUE_FULL`) and updating the analysis snapshot instead of leaving orphaned `PENDING` records.
- **`AgriculturalAnalysisService.java` (Verified):**
  - Confirmed `@Autowired` constructor injects `@Qualifier("analysisTaskExecutor")` (`corePoolSize=4, maxPoolSize=8, queueCapacity=50`); `ForkJoinPool.commonPool()` is only used by the 3-arg unit-test constructor.

## 2. HTTP Client & AI Availability Separation
- **`backend/src/main/java/com/agroai/service/AiInferenceClient.java`** (`55a874d`):
  - Separated `researchTemplate` (`readTimeout = 110000 ms`, `connectTimeout = 5000 ms`) from `restTemplate` (`20000 ms` for inference) and `availabilityTemplate` (`5000 ms` for readiness probes).
  - Added bounded 15s TTL in-memory cache (`agroai.ai-service.availability-cache-ms: 15000`) for `availability()` so repeated `fieldIntelligence` and `disease/availability` calls do not hammer FastAPI; cache is cleared on failure (never fabricates `AVAILABLE`).
  - Propagated/generated `X-Request-Id` header on all AI service requests.

## 3. Firestore & Repository Contention
- **`backend/src/main/java/com/agroai/repository/FirestoreFieldMonitoringRepository.java`** (`14e0143`):
  - Removed global `synchronized` lock from `createWithActivity` and `updateWithActivity` on the Firestore path (retained synchronization only around the in-memory `memory` map for dev/test mode).
  - Added bounded 15s `.get(15, TimeUnit.SECONDS)` timeout on Firestore `batch.commit()` and `document().get()` calls.
  - Preserved existing notification indexed-query and transactional-outbox architecture without modification.
