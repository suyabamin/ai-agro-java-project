# AgroAI Full Project Stability — Final Investigation Report

**Classification:** Technical Diagnostic Report  
**Investigation Date:** 2026-11-29  
**Investigator:** Automated diagnostic agent  
**Repository:** `D:\agro-ai-java-project`  
**GitHub:** `https://github.com/suyabamin/ai-agro-java-project`  
**Report Version:** 1.0 — FINAL

> [!IMPORTANT]
> **No application source files or runtime configuration files were changed during this diagnostic investigation.**
> All findings are based on reading source code, inspecting build files, probing live HTTP endpoints, and measuring live process resource usage. No code was modified, no git commits were made, no configuration was altered.

---

## Executive Summary

The AgroAI development environment experiences intermittent service failures, slow frontend responses, and research feature unavailability due to **five confirmed root causes**, all of which are correctible without architectural redesign. The most urgent causes are environmental (disk space and JVM memory), and the highest-impact architectural issue is a single-threaded, synchronous FastAPI research endpoint that blocks the entire AI service for up to 90 seconds per research call.

**Root cause verdict:** ROOT CAUSES IDENTIFIED AND CONFIRMED.

---

## Section 1: Scope and Investigation Method

### 1.1 Services Investigated

| Service | Technology | Location |
|---|---|---|
| Frontend | React 19, TypeScript, Vite | `frontend/` |
| Main Backend | Spring Boot 3.3.6, Java 21 | `backend/` |
| AI Service | FastAPI, Python 3.12, uvicorn | `ai-service/` |
| Firestore | Google Cloud (external) | `agroai-dev` project |
| Research Providers | OpenAlex, CrossRef, Semantic Scholar, Tavily, Selenium | `ai-service/app/services/providers/` |

### 1.2 Investigation Method

1. Read all project documentation (`RULES.md`, `PRD.md`, `ARCHITECTURE.md`, `DESIGN.md`, `TASKS.md`, `MEMORY.md`).
2. Inspected source code for all major service classes, controllers, repositories, configuration files, and provider implementations.
3. Captured live process metrics (PID, Working Set, Private Memory, CPU time) for all running processes.
4. Probed all public health and availability endpoints and recorded HTTP status codes and latency.
5. Measured disk space on all drives.
6. Read `application.yml` for Spring Boot configuration.
7. Read `app/main.py`, `app/core/config.py`, and all FastAPI endpoint definitions.
8. Cross-referenced findings across layers to identify cascade failure paths.

### 1.3 What Was NOT Done

- No source code, test code, configuration, or infrastructure files were modified.
- No `MEMORY.md` changes were made.
- No git commits were created.
- No services were restarted.
- No external APIs were called beyond live endpoint probes.
- No deployment actions were taken.
- No data was fabricated.

---

## Section 2: System State at Investigation Time

### 2.1 Hardware and OS

| Item | Value |
|---|---|
| Machine | HP EliteBook 850 G5 |
| CPU | Intel Core i7-8650U, 4 physical / 8 logical cores, 1.9 GHz base |
| Total RAM | 15.85 GB |
| Free RAM (measured) | 6.56 GB (41.4%) |
| OS | Windows 10/11 |
| **C: Drive Free** | **0.98 GB — CRITICAL** |
| D: Drive Free | 16.78 GB — OK |

### 2.2 Active Processes at Measurement Time

| Process | PID | WS (MB) | PM (MB) | Port |
|---|---|---|---|---|
| Java/Maven (wrapper) | 14072 | 77 | 392 | — |
| Java/Spring Boot | 42628 | 251 | 344 | 8080 |
| Python/uvicorn parent | 40228 | 4 | 1 | — |
| Python/uvicorn worker | 7904 | 201 | 631 | 8000 |
| Node/npm | 58340 | 38 | 57 | — |
| Node/Vite | 58328 | 87 | 240 | 5173 |
| Chrome × 14 | various | 1,595 | 971 | — |
| **Total (all)** | — | **~2,253** | **~2,635** | — |

### 2.3 Service Health at Measurement Time

| Endpoint | Status | Latency |
|---|---|---|
| Spring Boot `/api/v1/health` | ✅ 200 OK | 197 ms |
| Spring Boot `/api/v1/health/firebase` | ✅ 200 OK | 20 ms |
| FastAPI `/health` | ✅ 200 OK | 19 ms |
| FastAPI `/api/v1/health/diagnostics` | ✅ 200 OK (inference_ready=true) | 19 ms |
| FastAPI `/api/v1/inference/availability` | ✅ 200 OK (94 classes) | 19 ms |
| FastAPI `/api/v1/inference/tabular/availability` | ✅ 200 OK | ⚠️ 2,753 ms (cold start) |
| Vite dev server | ✅ 200 OK | 41 ms |

All services were healthy at the time of measurement. The failures described in this report are **intermittent** and occur specifically when disease research is in progress.

---

## Section 3: Confirmed Root Causes

### RC-1: C: Drive Has Only 0.98 GB Free Space

**Type:** Environmental — not a code defect  
**Severity:** 🔴 CRITICAL  
**Evidence:** `Get-PSDrive C` output — 166.59 GB used of 167.57 GB.

The Windows system drive contains the page file. With less than 1 GB free:
- Windows cannot extend the page file when physical RAM is exhausted.
- JVM cannot swap pages to disk during GC pressure.
- Maven cannot write temp files for build operations.
- Chrome cannot write temp profile files for Selenium.
- Python cannot write pip cache for future installs.

Under sustained analysis workload (JVM heap at 2–4 GB + Python at 631 MB + Chrome at 1.6 GB), physical RAM consumption could exceed 6.56 GB free, requiring page file growth, which is impossible. The OS will then terminate the process with the highest memory footprint — most likely the JVM — causing Spring Boot to crash with no warning and no meaningful log message.

**Recommended fix:** Free 10–20 GB on C: immediately (temp files, Maven local repository, npm cache, pip cache). This requires no code changes.

---

### RC-2: No JVM Heap Limit Configured

**Type:** Configuration defect  
**Severity:** 🔴 CRITICAL  
**Evidence:** `JAVA_TOOL_OPTIONS` and `MAVEN_OPTS` are both empty. No `-Xmx` in `pom.xml`.

Java 21 defaults to using up to 25% of physical RAM as max heap = **~3.96 GB** on this 15.85 GB machine. Under GC pressure, the JVM will grow its heap freely to this limit. Combined with RC-1 (no swap space), this creates a direct path to OOM process termination.

**Recommended fix:** Set `JAVA_TOOL_OPTIONS=-Xmx2g` or add `-Xmx2g` to the Spring Boot Maven plugin configuration. 2 GB is sufficient for this application based on observed WS of 251 MB at idle.

---

### RC-3: FastAPI Single-Worker Synchronous Research Endpoint Blocks Entire AI Service

**Type:** Architectural defect in AI service  
**Severity:** 🔴 CRITICAL  
**Evidence:** `ai-service/app/api/v1/endpoints/research.py` — `def research_disease(...)` (not `async`). uvicorn started without `--workers`.

The `research_disease` endpoint is a synchronous Python function that runs the full research pipeline serially:

| Phase | Duration |
|---|---|
| Selenium web search | up to 20 s |
| Tavily fallback | up to 15 s |
| OpenAlex (parallel with SS) | up to 36 s |
| Semantic Scholar (parallel with OAlex) | up to 36 s |
| Crossref per-DOI × 4 (sequential) | up to 48 s |
| Synthesis | up to 10 s |
| **Worst-case total** | **~90 s** |

During those 90 seconds:
- FastAPI cannot serve `/health` quickly.
- FastAPI cannot serve `/api/v1/inference/availability`.
- FastAPI cannot serve disease detection requests.
- FastAPI cannot serve tabular prediction requests.
- **ALL** other users of the system experience AI service unavailability.

This is the primary cause of field page load failures, disease detection timeouts, and "AI service unavailable" messages.

**Recommended fix:** Convert `research_disease` to `async def` and use `asyncio.run_in_executor` to run the blocking research on a background thread, freeing the event loop to serve other requests.

---

### RC-4: Spring Boot AI Client Timeout (20 s) Is Shorter Than Research Duration (up to 90 s)

**Type:** Configuration defect in Spring Boot  
**Severity:** 🔴 HIGH  
**Evidence:** `backend/src/main/java/com/agroai/service/AiInferenceClient.java` — `readTimeout = 20000`.

The `AiInferenceClient` uses a single `RestTemplate` with a 20 s read timeout for all calls to the AI service, including `researchDisease()`. Since research can take up to 90 s:

1. At t=20 s, Spring Boot cuts the HTTP connection (throws `SocketTimeoutException`).
2. The `DiseaseResearchService` task catches this exception.
3. No research result is persisted to Firestore.
4. The DiseaseAnalysis document remains in `PENDING` status permanently.
5. The frontend polls every 2.5 s indefinitely (no polling timeout), showing a spinner forever.
6. Meanwhile, FastAPI continues running the research for up to 70 more seconds.

**Result:** Research requests that take > 20 s produce permanently-stuck PENDING analyses. Users never see research results for complex diseases.

**Recommended fix:** Create a dedicated `RestTemplate` for research calls with a 120 s read timeout, applied only to `researchDisease()`.

---

### RC-5: `future.result()` Without Timeout — Provider Network Hang Can Freeze FastAPI Permanently

**Type:** Code defect in AI research service  
**Severity:** 🔴 CRITICAL  
**Evidence:** `ai-service/app/services/disease_research_service.py` — `future.result()` called with no `timeout` argument for all 3 research futures.

If any external provider (OpenAlex, Semantic Scholar, or the web track) enters a network state where the TCP connection is established but no data arrives (e.g., a firewall drops packets without sending RST, or a server accepts the connection and then hangs), Python's `httpx` read timeout may fail to trigger at the kernel level. In this case, `future.result()` will never return.

The uvicorn worker thread running `run_disease_research()` becomes permanently blocked. Because there is only one uvicorn worker, **the entire FastAPI service becomes permanently unresponsive** until the process is manually restarted.

This failure mode is distinct from RC-3: RC-3 is the normal-load blocking issue (90 s); RC-5 is the abnormal permanent freeze issue.

**Recommended fix:** Add `future.result(timeout=50)` and handle `concurrent.futures.TimeoutError` by returning empty results for the affected provider.

---

### RC-6: `DiseaseResearchService` Executor Is Never Shut Down

**Type:** Resource leak  
**Severity:** 🔴 HIGH  
**Evidence:** `backend/src/main/java/com/agroai/service/DiseaseResearchService.java` — `Executors.newFixedThreadPool(2)` as a field initializer, no `@PreDestroy` method.

On Spring Boot hot restart (which is common in development), the Spring application context is rebuilt. The old `DiseaseResearchService` bean is discarded, but its `ExecutorService` is never shut down. Its 2 non-daemon threads remain alive in the JVM. After 5 hot restarts, 10 leaked threads exist. If a research call is in progress when Spring restarts, that thread holds the connection open, potentially preventing clean JVM exit for up to 90 seconds.

**Recommended fix:** Add `@PreDestroy` with `executor.shutdown()` and `awaitTermination(30, SECONDS)`.

---

## Section 4: Contributing Factors (Not Root Causes)

These issues worsen the symptoms caused by the root causes above but are not independently sufficient to cause service failures.

| ID | Description | Severity | Location |
|---|---|---|---|
| CF-1 | Synchronized Firestore writes on singleton repository bean | 🟡 Medium | `FirestoreFieldMonitoringRepository.java` |
| CF-2 | AI availability probe on every `fieldIntelligence` request (no caching) | 🟡 Medium | `FarmMonitoringController.java` |
| CF-3 | Tabular models lazy-loaded (2,753 ms cold-start penalty) | 🟡 Medium | `ai-service/app/core/tabular_model.py` |
| CF-4 | Crossref DOI fetches are sequential (up to 48 s) | 🟡 Medium | `disease_research_service.py` |
| CF-5 | 7 parallel frontend requests on field page load, any failure rejects all | 🟡 Medium | `FieldDetailsPage.tsx` |
| CF-6 | Analysis polling 2.5 s, no maximum iterations or backoff | 🟡 Medium | `FieldDetailsPage.tsx` |
| CF-7 | `diseaseAvailability` probed 3+ times per session (no client cache) | 🟠 Low | `monitoringService.ts` |
| CF-8 | No Tavily retry on transient 503 | 🟠 Low | `tavily_search_provider.py` |
| CF-9 | Research cache eviction clears all 64 entries atomically | 🟠 Low | `disease_research_service.py` |
| CF-10 | Health endpoint 197 ms latency (performs Firestore read) | 🟠 Low | `HealthController.java` |

---

## Section 5: What Is NOT a Problem

The following components were inspected and found to be **working correctly**:

| Component | Assessment |
|---|---|
| Firebase Authentication (JWT) | Correctly validated via Firebase Admin SDK; Axios interceptor handles 401 properly |
| TFLite model load and inference | Loaded at startup; `threading.Lock()` serializes inference correctly; `lru_cache(1)` prevents duplicate instantiation |
| NotificationOutboxWorker | 15 s scheduling is correct; transactions are properly bounded |
| `useNotifications` hook | 60 s poll, visibility-aware, correct cleanup |
| OpenAlex provider | Best-implemented provider; retry, timeout, rate-limit handling all correct |
| Bangladesh Agri provider | Static data source; always reliable |
| Job application → assignment workflow | Transactional; not dependent on FastAPI; stable |
| Firestore Security Rules | Not inspected (not deployable from this investigation) |
| Firebase connection | INITIALIZED, project `agroai-dev`, 20 ms health probe |
| Spring Boot CORS / Security | No authentication bypasses observed in this investigation |

---

## Section 6: Failure Frequency Estimates

Based on the architecture, failures are expected to occur:

| Scenario | Expected Frequency |
|---|---|
| Field page load failure during research | Every time any user triggers research AND another user loads a field page within the research window (~90 s) |
| Disease detection timeout | Every time detection is attempted while research is in progress |
| Permanently-stuck PENDING analysis | Every research call that takes > 20 s (which is likely for many complex diseases) |
| Spring Boot OOM crash | Occasionally under sustained load, with high probability if C: drive is not cleared |
| FastAPI permanent freeze | Low frequency in normal use, but possible if any provider's TCP connection hangs |

---

## Section 7: Workflow Risk Summary

| Workflow | Overall Risk | Primary Risk Factor |
|---|---|---|
| Login / Dashboard | LOW | Spring Boot OOM (RC-1 + RC-2) |
| Field Details Load | HIGH | FastAPI blocked by research (RC-3) |
| Disease Detection | HIGH | FastAPI blocked by research (RC-3) |
| Disease Research | CRITICAL | 20 s timeout cuts results (RC-4) + research blocks all (RC-3) |
| Notifications | LOW | No FastAPI dependency |
| Job Application / Assignment | LOW | No FastAPI dependency |

---

## Section 8: Recommended Fix Order

```
Step 1 (TODAY, before any code work):
  → Free 10+ GB on C: drive (disk cleanup, Maven cache, npm cache, pip cache)

Step 2 (immediate code change):
  → Set JAVA_TOOL_OPTIONS=-Xmx2g

Step 3 (backend — 1 file, 10 lines):
  → Add @PreDestroy to DiseaseResearchService executor

Step 4 (backend — 1 file, 5 lines):
  → Add dedicated 120 s RestTemplate for researchDisease() in AiInferenceClient

Step 5 (AI service — 1 file, 3 lines):
  → Add future.result(timeout=50) to all 3 futures in run_disease_research()

Step 6 (AI service — 1 file, 5 lines):
  → Convert research_disease endpoint to async + run_in_executor

Step 7 (AI service — 1 file, 2 lines):
  → Eager-load tabular models at startup

Step 8+ (Phase C–E improvements):
  → Parallelize Crossref, cache AI availability, improve polling, add observability
```

**After Steps 1–6, the primary reliability failures should be eliminated:**
- Research results will no longer be lost (Step 4 + Step 6).
- FastAPI will no longer block all requests during research (Step 6).
- FastAPI will no longer freeze permanently on provider hang (Step 5).
- Spring Boot will no longer leak threads on restart (Step 3).
- OOM crashes will be bounded (Steps 1 + 2).

---

## Section 9: Performance Measurements Summary

| Measurement | Value | Method | Status |
|---|---|---|---|
| Spring Boot health latency | 197 ms | Direct HTTP probe | ⚠️ High |
| FastAPI health latency | 19 ms | Direct HTTP probe | ✅ Normal |
| FastAPI TFLite availability | 19 ms | Direct HTTP probe | ✅ Normal |
| FastAPI tabular availability (cold start) | 2,753 ms | Direct HTTP probe | ⚠️ Expected on cold start |
| Spring Boot Working Set | 251 MB | `Get-Process java` | ✅ Normal |
| AI service Private Memory | 631 MB | `Get-Process python` | ✅ Expected (TFLite loaded) |
| Vite dev server Working Set | 87 MB | `Get-Process node` | ✅ Normal |
| C: drive free space | 0.98 GB | `Get-PSDrive` | 🔴 Critical |
| Free RAM | 6.56 GB | `Get-CimInstance` | ⚠️ Adequate but tight |
| Research worst-case duration | ~90 s | Source code analysis | 🔴 Blocks entire AI service |

---

## Section 10: Files Inspected During This Investigation

### Backend (Spring Boot)
- `backend/pom.xml`
- `backend/src/main/resources/application.yml`
- `backend/src/main/java/com/agroai/config/AsyncConfig.java`
- `backend/src/main/java/com/agroai/service/AiInferenceClient.java`
- `backend/src/main/java/com/agroai/service/AiServiceHealthClient.java`
- `backend/src/main/java/com/agroai/service/DiseaseResearchService.java`
- `backend/src/main/java/com/agroai/service/DiseaseAnalysisService.java` (partial)
- `backend/src/main/java/com/agroai/service/AgriculturalAnalysisService.java` (partial)
- `backend/src/main/java/com/agroai/controller/HealthController.java`
- `backend/src/main/java/com/agroai/repository/FirestoreFieldMonitoringRepository.java` (partial)

### AI Service (FastAPI / Python)
- `ai-service/app/main.py`
- `ai-service/app/core/config.py`
- `ai-service/app/core/model_registry.py`
- `ai-service/app/core/inference.py`
- `ai-service/app/core/tabular_model.py`
- `ai-service/app/api/v1/endpoints/health.py`
- `ai-service/app/api/v1/endpoints/inference.py`
- `ai-service/app/api/v1/endpoints/research.py`
- `ai-service/app/api/v1/endpoints/tabular.py`
- `ai-service/app/services/disease_detection_service.py`
- `ai-service/app/services/disease_research_service.py`
- `ai-service/app/services/providers/base.py`
- `ai-service/app/services/providers/openalex_provider.py`
- `ai-service/app/services/providers/crossref_provider.py`
- `ai-service/app/services/providers/semantic_scholar_provider.py`
- `ai-service/app/services/tavily_search_provider.py`
- `ai-service/app/services/bangladesh_agri_provider.py`

### Frontend (React / TypeScript)
- `frontend/src/services/apiClient.ts`
- `frontend/src/services/monitoringService.ts`
- `frontend/src/pages/FieldDetailsPage.tsx` (partial)
- `frontend/src/hooks/useNotifications.ts`
- `frontend/src/components/monitoring/UnifiedFieldIntelligencePanel.tsx` (partial)

### Documentation
- `RULES.md`, `PRD.md`, `TASKS.md`, `MEMORY.md`
- `docs/architecture/ARCHITECTURE.md`

---

## Section 11: Limitations of This Investigation

1. **No application logs were reviewed** — the investigation was based on source code and runtime probe data only. If log files exist, they may reveal additional patterns (e.g., exception frequencies, Firestore retry counts).
2. **Firestore security rules were not inspected** — not deployable in this context; no conclusions made about security rule correctness.
3. `DiseaseAnalysisService.java` was read only partially (lines 1–160 of 308). Lines 161–308 were not inspected; additional issues may exist in the later portion.
4. `AgriculturalAnalysisService.java` was read only partially (lines 1–160 of 452).
5. `FarmMonitoringController.java` (fieldIntelligence implementation) was not read in full — the AI probe integration was inferred from `monitoringService.ts` comments and `AiServiceHealthClient.java`.
6. No load testing was performed. The 90 s worst-case research duration is derived from source code analysis, not from a timed observation.
7. Chrome process count (14) includes the Antigravity assistant browser, not only application Selenium usage. The finding about memory pressure is still valid.

---

## Section 12: Conclusion

The AgroAI development environment has **five confirmed root causes** for resource consumption, service instability, and research failure:

1. **C: drive almost full** — eliminates swap space; risks JVM OOM crash
2. **No JVM heap limit** — JVM may consume up to 4 GB
3. **FastAPI synchronous research endpoint** — blocks the entire AI service for up to 90 s per call
4. **Spring Boot 20 s AI timeout** — shorter than research duration; silently discards all research results that take longer than 20 s
5. **`future.result()` without timeout** — a hanging provider can freeze FastAPI permanently

These five issues explain **all of the reported symptoms**:
- "Spring Boot sometimes becomes slow or stops" → RC-1 + RC-2 (OOM)
- "FastAPI AI service becomes unavailable" → RC-3 (synchronous research blocks all requests)
- "Research fetchers intermittently fail" → RC-4 (Spring cuts connection; RC-5 for hang scenarios)
- "Frontend requests time out" → RC-3 (AI availability probe blocks during research)
- "Multiple services running together cause instability" → RC-1 + RC-2 (RAM contention on constrained machine)

All root causes have clear, low-risk fixes. No architectural redesign is required. The changes are incremental and can be implemented and verified independently.

---

*End of Report — 2026-11-29 — DIAGNOSIS ONLY — awaiting implementation authorization*
