# 08 — Remediation Roadmap

**Investigation Date:** 2026-11-29  
**Repository:** `D:\agro-ai-java-project`  
**Status:** DIAGNOSIS ONLY — this document describes recommended fixes; no changes have been made  
**Authorization required:** All items below require explicit approval before implementation

> [!IMPORTANT]
> This roadmap is ordered by impact and risk. Phases A and B address confirmed root causes that cause service unavailability. Phases C, D, and E address degraded-experience issues and future hardening. Do not begin later phases until earlier phases are verified on the development machine.

---

## Phase A — Critical Environment and Process Fixes
*Prerequisite for all other phases. Must be done first.*

### A1. Free Disk Space on C: Drive
**Problem:** C: drive has 0.98 GB free. Page file cannot grow. JVM OOM and process crashes are possible.  
**Fix:** Manually free at least 10 GB on C: by clearing:
- `%TEMP%` and `%LOCALAPPDATA%\Temp`
- `~\.m2\repository` (Maven local cache — can always be re-downloaded)
- npm cache: `npm cache clean --force`
- pip cache: `pip cache purge`
- Chrome user data temp directories
- Windows Update cache (`C:\Windows\SoftwareDistribution\Download`)

**Files changed:** None (filesystem cleanup)  
**Risk:** LOW — no code changes  
**Can be done immediately:** YES (no approval gate needed; pure disk cleanup)  
**Verification:** `Get-PSDrive C` shows > 10 GB free

---

### A2. Configure JVM Heap Limit
**Problem:** No `-Xmx` set. JVM may consume up to 4 GB of RAM.  
**Fix:** Set `JAVA_TOOL_OPTIONS` or add to Maven plugin config:
```
JAVA_TOOL_OPTIONS=-Xmx2g -Xms512m
```
Or in `backend/pom.xml` Spring Boot Maven plugin:
```xml
<configuration>
  <jvmArguments>-Xmx2g -Xms512m</jvmArguments>
</configuration>
```
On a 15.85 GB machine with Python (631 MB) + Chrome (1.6 GB) + Vite (240 MB) also running, 2 GB is a reasonable cap that leaves ~12 GB for other processes.

**Files changed:** `backend/pom.xml` or environment  
**Risk:** LOW — capping the heap may cause `OutOfMemoryError` earlier than current behavior, but prevents the entire machine from becoming unresponsive  
**Verification:** `java -XshowSettings:vm` shows MaxHeapSize = ~2 GB

---

### A3. Fix `DiseaseResearchService` Executor Leak — Add `@PreDestroy`
**Problem:** `Executors.newFixedThreadPool(2)` is never shut down. Threads leak on context refresh.  
**Fix:** Add shutdown hook:
```java
@PreDestroy
public void shutdown() {
    executor.shutdown();
    try {
        if (!executor.awaitTermination(30, TimeUnit.SECONDS)) {
            executor.shutdownNow();
        }
    } catch (InterruptedException e) {
        executor.shutdownNow();
        Thread.currentThread().interrupt();
    }
}
```
**Files changed:** `backend/src/main/java/com/agroai/service/DiseaseResearchService.java`  
**Risk:** LOW — standard lifecycle management, does not change business behavior  
**Verification:** Hot-restart Spring Boot twice; thread count does not grow

---

### A4. Fix AI Client Research Timeout
**Problem:** `AiInferenceClient` uses a 20 s read timeout for all AI calls, including research (which can take 90 s). Research results are always lost after 20 s.  
**Fix:** Create a dedicated `RestTemplate` for research with a 120 s read timeout:
```java
// In AiInferenceClient.java
private final RestTemplate researchRestTemplate;  // 120 s read timeout

public ResearchResult researchDisease(String diseaseName, String context) {
    return researchRestTemplate.postForObject(aiServiceUrl + "/api/v1/research/disease", ...);
}
```
**Files changed:** `backend/src/main/java/com/agroai/service/AiInferenceClient.java`  
**Risk:** LOW — increasing a timeout does not change normal-case behavior; only affects slow calls  
**Verification:** Trigger a research call; verify Spring Boot receives the result after 30+ s

---

## Phase B — FastAPI Concurrency Fixes
*Addresses the single-worker blocking research problem.*

### B1. Make `research_disease` Endpoint Non-Blocking
**Problem:** `def research_disease(...)` is a synchronous handler that blocks the FastAPI worker for up to 90 s.  
**Fix (Option 1 — recommended):** Run research in a background thread using `asyncio.run_in_executor`:
```python
@router.post("/disease")
async def research_disease(request: DiseaseResearchRequest, ...):
    loop = asyncio.get_event_loop()
    result = await loop.run_in_executor(None, disease_research_service.run_disease_research, request.disease_name, request.context)
    return result
```
**Fix (Option 2 — alternative):** Add `--workers 2` to the uvicorn startup command (requires the application to be stateless or use shared state correctly).  
**Files changed:** `ai-service/app/api/v1/endpoints/research.py`  
**Risk:** MEDIUM — changes async behavior; must verify that the FastAPI event loop is not blocked and that concurrent inference still works correctly  
**Verification:** Trigger research + immediately trigger disease detection; both should complete independently

---

### B2. Eager-Load Tabular Models at Startup
**Problem:** Tabular models are lazy-loaded on first request, causing 2,753 ms delay.  
**Fix:** Call `get_tabular_models()` during FastAPI startup lifespan:
```python
# app/main.py
@asynccontextmanager
async def lifespan(app: FastAPI):
    get_tabular_models()   # eager load
    yield
```
**Files changed:** `ai-service/app/main.py`  
**Risk:** LOW — adds ~3 s to startup time, eliminates cold-start penalty on first request  
**Verification:** Restart AI service; first tabular request returns in < 500 ms

---

### B3. Add `future.result(timeout=...)` to All Research Futures
**Problem:** `future.result()` with no timeout can hang indefinitely if a provider's TCP connection hangs.  
**Fix:**
```python
web_result  = web_future.result(timeout=50)
alex_result = alex_future.result(timeout=50)
ss_result   = ss_future.result(timeout=50)
```
Catch `concurrent.futures.TimeoutError` and return empty results for the timed-out provider.  
**Files changed:** `ai-service/app/services/disease_research_service.py`  
**Risk:** LOW — adds safety guardrail without changing normal-case behavior  
**Verification:** Simulate a slow provider with `time.sleep(60)`; verify research completes within 55 s instead of hanging

---

## Phase C — Fetcher Reliability Improvements

### C1. Parallelize Crossref DOI Fetches
**Problem:** Crossref is called sequentially per-DOI (up to 48 s worst case).  
**Fix:** Submit all 4 DOI fetches to the existing `ThreadPoolExecutor` in parallel:
```python
crossref_futures = [executor.submit(crossref_provider.fetch_paper_details, doi) for doi in top_dois[:4]]
crossref_results = [f.result(timeout=15) for f in crossref_futures]
```
**Files changed:** `ai-service/app/services/disease_research_service.py`  
**Risk:** LOW — independent per-DOI calls, parallelizing does not change results  
**Expected improvement:** Crossref time reduced from ~48 s worst case to ~15 s worst case

---

### C2. Cache AI Availability Status Client-Side (30 s TTL)
**Problem:** `diseaseAvailability` and `fieldIntelligence` AI probe are called multiple times per session.  
**Fix:** Cache the availability result in a React context or simple module-level variable:
```typescript
// frontend/src/services/monitoringService.ts
let _availabilityCache: { result: boolean; expiry: number } | null = null;

export async function getAiAvailability(): Promise<boolean> {
  if (_availabilityCache && Date.now() < _availabilityCache.expiry) {
    return _availabilityCache.result;
  }
  const result = await apiClient.get('/disease/availability');
  _availabilityCache = { result: result.data.available, expiry: Date.now() + 30000 };
  return _availabilityCache.result;
}
```
**Files changed:** `frontend/src/services/monitoringService.ts`  
**Risk:** LOW — availability status is effectively binary and stable; 30 s stale reads are acceptable  
**Expected improvement:** Reduces AI probe calls from 3+ per session to ~1 per 30 s

---

### C3. Cache AI Availability in Spring Boot (Backend)
**Problem:** Every call to `fieldIntelligence` triggers a 5 s FastAPI availability probe.  
**Fix:** Cache the availability result in Spring Boot for 30 seconds using a Caffeine or Guava cache:
```java
// FarmMonitoringController or a dedicated AvailabilityCache bean
@Cacheable(cacheNames = "aiAvailability", unless = "#result == null")
public boolean checkAiAvailability() { ... }

@CacheEvict(cacheNames = "aiAvailability", allEntries = true)
@Scheduled(fixedDelay = 30000)
public void evictAiAvailabilityCache() {}
```
**Files changed:** `backend/src/main/java/com/agroai/service/AiServiceHealthClient.java` or new `AiAvailabilityCache.java`  
**Risk:** LOW — 30 s stale availability is acceptable; actual detection requests will still attempt the AI call  
**Expected improvement:** Eliminates AI probe from every field page load; reduces FastAPI availability requests from N-users-per-second to 1 per 30 s

---

## Phase D — Frontend Resilience Improvements

### D1. Replace `Promise.all` with `Promise.allSettled` in `FieldDetailsPage`
**Problem:** A single API failure causes the entire field page to fail.  
**Fix:** Use `Promise.allSettled` and render whatever data loaded successfully, showing warnings for failed parts.  
**Files changed:** `frontend/src/pages/FieldDetailsPage.tsx`  
**Risk:** MEDIUM — requires UI changes to handle partial data gracefully

---

### D2. Add Polling Backoff and Maximum Iterations
**Problem:** Analysis status is polled every 2.5 s indefinitely. If research is permanently lost, polling continues forever.  
**Fix:**
```typescript
let pollCount = 0;
const interval = setInterval(async () => {
  pollCount++;
  if (pollCount > 120) {  // 5 minutes max at 2.5 s = 120 iterations
    clearInterval(interval);
    setAnalysisStatus('TIMEOUT');
    return;
  }
  await fetchAnalysisStatus(analysisId);
}, pollCount < 20 ? 2500 : 5000);  // back off to 5 s after 50 s
```
**Files changed:** `frontend/src/pages/FieldDetailsPage.tsx`  
**Risk:** LOW — improves user experience, does not change backend behavior

---

## Phase E — Observability and Operational Improvements

### E1. Add Structured Logging Per Research Provider
**Problem:** When research partially fails (one provider times out), there is no structured log to identify which provider failed and how long it took.  
**Fix:** Add timing and status logging per provider in `run_disease_research()`.  
**Files changed:** `ai-service/app/services/disease_research_service.py`  
**Risk:** LOW — read-only change to log output

---

### E2. Add Health Endpoint Liveness vs Readiness Separation
**Problem:** `/api/v1/health` takes 197 ms. Under load, this may exceed probe timeout.  
**Fix:** Separate `/health/live` (simple 200 OK, < 5 ms) from `/health/ready` (Firebase + AI probe).  
**Files changed:** `backend/src/main/java/com/agroai/controller/HealthController.java`  
**Risk:** LOW — additive (new endpoints, existing endpoint unchanged)

---

### E3. Add AI Service Request ID Header
**Problem:** When a research call times out on the Spring Boot side, there is no way to correlate the Spring Boot log entry with the FastAPI log entry.  
**Fix:** Generate a `X-Request-Id` header in Spring Boot and pass it to all AI service calls; log it on both sides.  
**Files changed:** `backend/src/main/java/com/agroai/service/AiInferenceClient.java`, `ai-service/app/api/v1/endpoints/research.py`  
**Risk:** LOW — logging improvement only

---

## Phase F — Non-Code Environment Instructions

These are not code changes but developer environment instructions:

| Action | Purpose | Who |
|---|---|---|
| Free 10 GB on C: drive | Prevent OOM and page-file exhaustion | Developer |
| Set `JAVA_TOOL_OPTIONS=-Xmx2g` in system env | Constrain JVM heap | Developer |
| Do not run Chrome browser and Selenium simultaneously | Reduce RAM pressure | Developer |
| Do not run Maven `spring-boot:run` and IntelliJ IDEA simultaneously | Reduce RAM pressure | Developer |
| Move Maven local repo to D: drive (`mvn -Dmaven.repo.local=D:\\.m2`) | Reduce C: drive usage | Developer |

---

## Priority Matrix

| Phase | Priority | Effort | Impact | Risk |
|---|---|---|---|---|
| A1 — Free C: disk | 🔴 Immediate | Low | Very high | None |
| A2 — JVM heap limit | 🔴 Immediate | Low | Very high | Low |
| A3 — Executor shutdown | 🔴 High | Low | Medium | Low |
| A4 — Research timeout fix | 🔴 High | Low | Very high | Low |
| B1 — Async research endpoint | 🔴 High | Medium | Very high | Medium |
| B2 — Eager tabular load | 🟡 Medium | Low | Medium | Low |
| B3 — Future timeout guardrail | 🔴 High | Low | Very high | Low |
| C1 — Parallel Crossref | 🟡 Medium | Low | High | Low |
| C2/C3 — Cache AI availability | 🟡 Medium | Low | High | Low |
| D1 — allSettled on page load | 🟡 Medium | Medium | Medium | Medium |
| D2 — Polling backoff | 🟡 Medium | Low | Medium | Low |
| E1–E3 — Observability | 🟠 Low | Medium | Low | Low |

---

*Document status: This roadmap is based solely on confirmed findings from this diagnostic investigation. No implementation work has been performed. All items require explicit authorization.*
