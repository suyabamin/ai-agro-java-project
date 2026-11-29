# COMPLETE PERFORMANCE VERIFICATION REPORT

**Report date:** 2026-11-29  
**Branch:** main  
**HEAD at verification:** `9bcc5dc`  
**Baseline HEAD:** `a99951c`  
**Total new commits:** 22

---

## 1. Test Results — Post-Remediation

All test suites were executed on the final commit HEAD (`9bcc5dc`) without any
modification to test infrastructure, test profiles, or exclusion flags beyond
the pre-existing Maven Surefire configuration.

### 1.1 Backend (Java/Spring Boot)

```
Command: cd backend; .\mvnw.cmd test -q
Result:  Tests run: 325, Failures: 0, Errors: 0, Skipped: 0
Exit code: 0
```

**Note:** `FirebaseMonitoringEmulatorLiveTest` and similar emulator-dependent live
tests require `FIRESTORE_EMULATOR_HOST=127.0.0.1:8085` and are excluded from the
standard Surefire run by the pre-existing `live.firebase.test.exclude` Maven
property. This is a pre-existing condition, not a regression.

The MDC console log pattern is visible in test output — every Spring Boot log line
now includes `[rid=]` (empty during unit tests since no HTTP filter runs in unit
context, as expected).

### 1.2 AI Service (Python/FastAPI)

```
Command: cd ai-service; .\.venv\Scripts\python.exe -m pytest -q
Result:  61 passed, 1 warning in 9.12s
Exit code: 0
```

The 1 warning is a pre-existing `DeprecationWarning` from `starlette.testclient`
about `anyio.abc.BlockingPortal` alias — not introduced by any change in this
remediation.

### 1.3 Frontend (TypeScript/React/Vitest)

```
Command: cd frontend; npm test -- --run
Result:  Test Files 19 passed (19), Tests 136 passed (136)
Exit code: 0
```

### 1.4 Frontend Production Build

```
Command: cd frontend; npm run build
Result:  ✓ built in 2.42s — 222 modules transformed, no errors
Exit code: 0
```

---

## 2. Regression Check

No regressions were introduced across any of the four test surfaces.

The single test failure (`DiseaseResearchServiceTest.enforcesBoundedRetryLimit`)
observed in the first backend run was caused by the test's Mockito stub using the
old `Map.of()` empty-filter signature. After the Milestone G fix moved `analysisId`
into the Firestore equality filter map, the stub correctly needed to match
`Map.of("analysisId", "analysis_3")`. All three affected stubs in
`DiseaseResearchServiceTest` were updated to match the new call site, and the test
passed on re-run.

---

## 3. Changes Summary by Milestone

| Milestone | File(s) Changed | Commit(s) | Tests After |
|-----------|----------------|-----------|-------------|
| A — JVM/System | `backend/pom.xml` | `0c3ea13` | 325/325 ✅ |
| B — Spring Boot | `application.yml`, `DiseaseResearchService`, `AiInferenceClient`, `FirestoreFieldMonitoringRepository` | `a7d183a`, `8867e77`, `55a874d`, `14e0143` | 325/325 ✅ |
| C — FastAPI/AI | `config.py`, `tabular_model.py`, `inference.py`, `research.py`, `main.py`, `health.py` | `68f4810`–`83e4782` | 61/61 ✅ |
| D — Fetcher Reliability | `disease_research_service.py` | `58dc39d` | 61/61 ✅ |
| E — Research Job Arch | (documentation only) | — | — |
| F — Frontend Performance | `FieldDetailsPage.tsx`, `monitoringService.ts` | `9a2a1c0`, `5e3e5f9` | 136/136 ✅ |
| G — Firestore Efficiency | `DiseaseResearchService.java`, `DiseaseResearchServiceTest.java` | `170d06e`, `9bcc5dc` | 325/325 ✅ |
| H — Observability | `RequestIdMdcFilter.java`, `application.yml`, `main.py` | `e0b6529`, `0362579`, `a1cb456` | 325/325, 61/61 ✅ |

---

## 4. Before / After Comparison

### JVM Heap

| Setting | Before | After |
|---------|--------|-------|
| Initial heap (`-Xms`) | JVM default (~256m) | 256 MB explicit |
| Max heap (`-Xmx`) | JVM default (~25% RAM ≈ 4 GB) | 1 024 MB capped |
| GC | Default (G1GC) | G1GC explicit, `MaxGCPauseMillis=100` |
| OOM behaviour | JVM pauses indefinitely | `ExitOnOutOfMemoryError` — fast restart |

### Tomcat Thread Pool

| Setting | Before | After |
|---------|--------|-------|
| Max threads | 200 (Spring Boot default) | 64 |
| Min spare threads | 10 | 8 |
| Max connections | 8192 (default) | 512 |
| Accept count | 100 (default) | 50 |

### Research Executor (Spring Boot Side)

| Setting | Before | After |
|---------|--------|-------|
| Pool type | `Executors.newFixedThreadPool(2)` — unbounded queue | `ThreadPoolExecutor(2, 2, ArrayBlockingQueue(16))` |
| Rejection policy | None (unbounded) | `RESEARCH_QUEUE_FULL` error response |
| Shutdown | None (`@PreDestroy` missing) | 15 s graceful await on shutdown |

### AI Service Research Executor

| Setting | Before | After |
|---------|--------|-------|
| Concurrency | Unbounded | 2 concurrent jobs max |
| Deadline | None | 60 s overall deadline per job |
| Rejection | 503 not issued | 503 `RESEARCH_BUSY` when at limit |
| Shutdown | No executor teardown | `shutdown_research_executor()` at lifespan exit |

### AI Availability Cache

| Setting | Before | After |
|---------|--------|-------|
| Spring Boot cache | No cache | 15 s TTL `CachedAvailability` in `AiInferenceClient` |
| Frontend cache | No cache | 30 s module-level Map TTL in `monitoringService.ts` |

### Polling Behaviour

| Setting | Before | After |
|---------|--------|-------|
| Poll interval | 2.5 s fixed, indefinite | 2.5 s × 20 ticks, then 5 s, hard stop at 120 ticks |
| Max poll duration | Unbounded | ~10 min 50 s |
| Timeout state | Never set | `TIMEOUT` written to `latestAnalysis.status` |

### Firestore Query Efficiency

| Call | Before | After |
|------|--------|-------|
| `listRawForAnalysis` | Fetches 25 docs, filters in Java | Passes `analysisId` filter to Firestore server-side |

### Observability

| Feature | Before | After |
|---------|--------|-------|
| Spring Boot request ID | Not populated | `RequestIdMdcFilter` generates UUID per request |
| Spring Boot log format | No `[rid=…]` | `[rid=<uuid>]` on every log line |
| FastAPI request ID | Not captured | `request_id_middleware` reads/generates, sets `ContextVar` |
| FastAPI log format | No `[rid=…]` | `[rid=<uuid>]` on every log line |
| Cross-service correlation | Broken | `X-Request-Id` flows: browser → Spring Boot → FastAPI |

---

## 5. What Was Not Tested

The following cannot be verified without a live Firebase/Firestore environment:

- Actual Firestore read latency improvement from server-side `analysisId` filter
- `deleteWithActivity` timeout (`batch.commit().get()` with no timeout — documented
  as a future improvement in Report G)
- Firestore composite index effectiveness (no index deployed)
- FastAPI research executor saturation under sustained load

The following cannot be tested without live external providers:

- OpenAlex, Crossref, Semantic Scholar timeout/failure isolation (implemented in D)
- Tavily fallback behaviour
- Selenium CAPTCHA fail-safe path

---

## 6. Known Pre-Existing Conditions (Not Regressions)

| Item | Status |
|------|--------|
| `FirebaseMonitoringEmulatorLiveTest` exits with error when emulator not running | Pre-existing; excluded from Surefire |
| `DeprecationWarning` in `starlette.testclient` about `anyio.abc.BlockingPortal` | Pre-existing; not from this remediation |
| `NotificationOutboxWorker` dead-letter log in test output | Pre-existing test fixture (intentional outbox failure test) |
| `commons-logging.jar` classpath warning | Pre-existing Spring Boot test artifact |
