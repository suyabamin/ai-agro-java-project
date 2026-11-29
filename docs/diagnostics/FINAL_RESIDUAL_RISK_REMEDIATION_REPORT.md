# AgroAI — Final Residual Risk Remediation Report

**Date:** 2026-11-29  
**Starting HEAD:** `93c1aca`  
**Branch:** `main`  
**Final Decision:** **CONDITIONALLY VERIFIED**

---

## 1. Four Original Residual Risks & Root Causes

| # | Residual Risk | Root Cause |
|---|---|---|
| 1 | Running research threads can outlive caller cancellation briefly | Python `ThreadPoolExecutor.shutdown(wait=False, cancel_futures=True)` does not interrupt already-running threads. `research.py` decremented `_active_research_count` in `finally` even if `run_disease_research` was still running on the worker thread; `driver.set_script_timeout` was unset; `driver.quit()` ran inline in `finally`; no `threading.Event` cancellation token propagated to Selenium/Tavily/Crossref stages. |
| 2 | `deleteWithActivity` uses `batch.commit().get()` without an explicit timeout | `FirestoreFieldMonitoringRepository.deleteWithActivity` called `batch.commit().get()` instead of `.get(FIRESTORE_TIMEOUT_SECONDS, TimeUnit.SECONDS)`, leaving delete+activity batches unbounded on Firestore network stalls. |
| 3 | `fetchAllForRecipient` has no server-side `LIMIT` | In fallback mode (`agroai.notifications.indexed-queries.enabled=false`), `FirestoreNotificationRepository.fetchAllForRecipient` queried `.whereEqualTo("recipientSafeUid", safeUid).get()` with no `.limit()`, risking unbounded memory reads for high-volume recipients. |
| 4 | Frontend analysis `TIMEOUT` state has no dedicated error card | `FieldDetailsPage.tsx` set `status: 'TIMEOUT'` after `MAX_TOTAL_TICKS` (120), but had no dedicated timeout alert card, no distinction between timeout vs backend failure vs AI failure, and no guard preventing an already in-flight poll response from overwriting `TIMEOUT`. |

---

## 2. Exact Changes & Files Changed

### Task 1 — Research Thread Lifecycle
- [disease_research_service.py](file:///d:/agro-ai-java-project/ai-service/app/services/disease_research_service.py)
  - Added `driver.set_script_timeout(_EXPLICIT_WAIT_SEC + 2)` in `_build_chrome_driver()`.
  - Added `_quit_driver_safe(driver, timeout_sec=5.0)` using a daemon thread so a hung `driver.quit()` cannot block the worker thread indefinitely.
  - Added `cancel_event: threading.Event | None = None` propagation through `run_disease_research`, `_run_web_search_track`, and `_run_selenium_google_search` (skips remaining queries, page extractions, Tavily fallback, and Crossref enrichment when cancelled).
  - Bounded `OpenAlexProvider`, `SemanticScholarProvider`, `CrossrefProvider`, and `TavilySearchProvider` `timeout_sec` using `_remaining(...)`.
- [research.py](file:///d:/agro-ai-java-project/ai-service/app/api/v1/endpoints/research.py)
  - Created per-request `cancel_event = threading.Event()` and signaled `cancel_event.set()` on `asyncio.TimeoutError` or unexpected exceptions.
  - Protected `_active_research_count` with `_active_lock` and tied slot release to worker completion (or pre-start cancellation), preventing admission-control drift while a timed-out worker winds down.
- [test_disease_research.py](file:///d:/agro-ai-java-project/ai-service/tests/test_disease_research.py)
  - Added `test_quit_driver_safe_bounds_hanging_quit` and `test_cancel_event_stops_selenium_and_skips_tavily`.

### Task 2 — Firestore Batch Timeout
- [FirestoreFieldMonitoringRepository.java](file:///d:/agro-ai-java-project/backend/src/main/java/com/agroai/repository/FirestoreFieldMonitoringRepository.java)
  - Extracted `commitBatchWithTimeout(WriteBatch batch, long timeoutSeconds)` using `batch.commit().get(timeoutSeconds, TimeUnit.SECONDS)` with explicit `TimeoutException` (`DatabaseUnavailableException`) and `InterruptedException` (interrupt flag restoration) handling.
  - Updated `deleteWithActivity` to call `commitBatchWithTimeout(batch, FIRESTORE_TIMEOUT_SECONDS)` (15s).
- [FieldMonitoringRepositoryTest.java](file:///d:/agro-ai-java-project/backend/src/test/java/com/agroai/repository/FieldMonitoringRepositoryTest.java)
  - Added `commitBatchWithTimeoutThrowsDatabaseUnavailableOnTimeoutAndFailure`, `commitBatchWithTimeoutRestoresInterruptFlagOnInterruptedException`, and `deleteWithActivityRemovesRecordAndAppendsActivityEvent`.

### Task 3 — Notification Query Pagination
- [FirestoreNotificationRepository.java](file:///d:/agro-ai-java-project/backend/src/main/java/com/agroai/repository/FirestoreNotificationRepository.java)
  - Added `MAX_FETCH_LIMIT = 500` and `.limit(MAX_FETCH_LIMIT)` to the Firestore query in `fetchAllForRecipient`, plus a warning log if the cap is reached (recommending `agroai.notifications.indexed-queries.enabled=true`).
  - Preserved recipient scoping (`recipientSafeUid`), chronological ordering, cursor pagination, and unread count accuracy.
- [FirestoreNotificationRepositoryTest.java](file:///d:/agro-ai-java-project/backend/src/test/java/com/agroai/repository/FirestoreNotificationRepositoryTest.java)
  - Added `recipientIsolationAcrossPaginationAndCounts` verifying cursor page boundaries, deterministic ordering, cross-recipient `markAsRead` rejection, and unread count isolation.

### Task 4 — Frontend TIMEOUT State
- [analysisPollingState.ts](file:///d:/agro-ai-java-project/frontend/src/utils/analysisPollingState.ts)
  - Extracted pure helpers: `isAnalysisInFlight`, `isAnalysisTerminal`, `applyTimeoutState`, `shouldAcceptPollResponse`, and `getAnalysisOutcomeKind` (`TIMEOUT` vs `BACKEND_FAILURE` vs `AI_FAILURE`).
- [analysisPollingState.test.ts](file:///d:/agro-ai-java-project/frontend/src/utils/analysisPollingState.test.ts)
  - Added 4 unit tests covering in-flight/terminal detection, `TIMEOUT` preservation without falsifying `tabularStatus`, stale poll response rejection, and failure classification.
- [FieldDetailsPage.tsx](file:///d:/agro-ai-java-project/frontend/src/pages/FieldDetailsPage.tsx)
  - Added `pollSessionRef`, `pollTimedOutRef`, and `cancelled` cleanup guard so stale in-flight HTTP poll responses cannot overwrite `TIMEOUT`.
  - Added dedicated `[data-testid="analysis-timeout-card"]` with a clear timeout message, `TIMEOUT` badge, and safe **Check Status** retry button.
  - Added distinct `[data-testid="analysis-failure-card"]` distinguishing `AI_FAILURE` from `BACKEND_FAILURE`.

---

## 3. Verification & Test Results

| Suite | Command | Result | Before → After |
|---|---|---|---|
| AI Service (Python) | `.venv\Scripts\python.exe -m pytest -v` | **63/63 PASS** (exit 0) | 61 → **63** tests |
| Frontend Unit Tests | `pnpm test --run` | **140/140 PASS** (20 files, exit 0) | 136 → **140** tests |
| Frontend Production Build | `pnpm build` (`tsc -b && vite build`) | **PASS** (1.81s, 223 modules) | 2.42s → **1.81s** |
| Backend (non-emulator, non-live) | `.\mvnw.cmd test "-Dtest=!*Emulator*,!*Live*"` | **329/329 PASS** (0 fail, 0 err, exit 0) | 325 → **329** tests |
| Runtime Health Probe | `GET http://localhost:8080/actuator/health` & `http://localhost:8000/health` | **HTTP 200 UP** (both services) | Live |

### NOT VERIFIED in This Environment
- **Firestore Emulator Tests (`*Emulator*`)**: Not run (`FIRESTORE_EMULATOR_HOST=127.0.0.1:8085` is not active locally).
- **Live Firebase Verification Tests (`FirebaseAdminSdkLiveVerificationTest`)**: Fail in offline/in-memory mode (`agroai.firebase.enabled=false`) as expected; excluded in standard non-live runs.
- **Live Firestore `fetchAllForRecipient` `.limit(500)` & live Selenium deadline saturation**: Verified by code inspection and unit/mock tests rather than live production traffic.

---

## 4. Remaining Limitations

1. **Python thread interruption**: Python's `ThreadPoolExecutor` cannot forcibly kill a C-extension or blocking socket mid-call; `cancel_event` prevents subsequent stages/retries from starting, while active `httpx` calls remain bounded by `httpx.Timeout` (<= 15s) and Selenium page loads by `_PAGE_LOAD_TIMEOUT_SEC` (15s) + `_quit_driver_safe` (5s).
2. **Notification fallback cap**: When `agroai.notifications.indexed-queries.enabled=false`, recipients with >500 notifications are capped at 500 in fallback mode; enabling `indexed-queries.enabled=true` with deployed Firestore composite indexes removes this cap cleanly.

---

## 5. Git Commit List (1 File Per Commit)

1. `01129e1` — `add cancel event propagation and bounded selenium cleanup` (`ai-service/app/services/disease_research_service.py`)
2. `6a915e3` — `track active research slot until worker exits and signal cancel` (`ai-service/app/api/v1/endpoints/research.py`)
3. `5d7f4b8` — `add tests for selenium quit bound and research cancellation` (`ai-service/tests/test_disease_research.py`)
4. `dea9c4d` — `add explicit timeout to firestore deleteWithActivity batch commit` (`backend/src/main/java/com/agroai/repository/FirestoreFieldMonitoringRepository.java`)
5. `9530cbf` — `add timeout and interrupt tests for firestore batch commit` (`backend/src/test/java/com/agroai/repository/FieldMonitoringRepositoryTest.java`)
6. `8db7493` — `cap notification fallback query with server side limit` (`backend/src/main/java/com/agroai/repository/FirestoreNotificationRepository.java`)
7. `d910551` — `add recipient isolation and pagination tests for notifications` (`backend/src/test/java/com/agroai/repository/FirestoreNotificationRepositoryTest.java`)
8. `f3d2870` — `add pure analysis polling timeout and failure classification helpers` (`frontend/src/utils/analysisPollingState.ts`)
9. `18062df` — `add unit tests for analysis polling timeout state guards` (`frontend/src/utils/analysisPollingState.test.ts`)
10. `cfe3653` — `render dedicated analysis timeout card and guard stale polls` (`frontend/src/pages/FieldDetailsPage.tsx`)
11. *(Report commit)* — `document final residual risk remediation and verification results` (`docs/diagnostics/FINAL_RESIDUAL_RISK_REMEDIATION_REPORT.md`)

---

## 6. Final Decision

> **CONDITIONALLY VERIFIED**

All four residual risks have been remediated with clean, single-file commits and verified by passing automated test suites (329 backend, 63 AI service, 140 frontend) and a passing production frontend build. Full live Firestore emulator and live external-network saturation tests remain **NOT VERIFIED** in this local environment.
