# AgroAI Complete Remediation Baseline (Milestone 0)

**Date:** 2026-11-29 21:11 +06:00  
**Repository:** `D:\agro-ai-java-project`  
**Status:** Baseline captured before any remediation edits.

---

## 1. Git Baseline

- **Branch:** `main`
- **Starting HEAD:** `a99951c` (`Merge branch 'main' of https://github.com/suyabamin/ai-agro-java-project`)
- **Recent Commits:**
  - `a99951c` Merge branch 'main' of https://github.com/suyabamin/ai-agro-java-project
  - `d2ddcee` add today commit audit report
  - `d1f1bcc` update git commit audit with one-file commit series
  - `3c29d53` map constraint violation exceptions to http 400
  - `09f1a7e` add deployment runbook to m8 implementation report

### Pre-existing Modified Tracked Files (Preserved)
- `frontend/index.html`
- `frontend/src/components/farm/CreateFarmModal.tsx`
- `frontend/src/components/farm/FarmMembersModal.tsx`
- `frontend/src/components/farm/FarmSwitcher.tsx`
- `frontend/src/components/ui/StatusBadge.tsx`
- `frontend/src/pages/MyApplicationsPage.tsx`

### Pre-existing Untracked Files (Preserved)
- `ai-service/app/models/__init__.py`
- `design/`
- `docs/audit/FINAL_LIVE_ACCEPTANCE_REPORT.md`
- `docs/audit/LOCAL_OLD_VERSION_DIAGNOSIS_REPORT.md`
- `docs/diagnostics/` (9 diagnostic reports created in prior investigation)
- `docs/reports/DISEASE_MODEL_FINAL_RUNTIME_VERIFICATION.md`
- `frontend/src/components/common/LanguageToggle.tsx`
- `frontend/src/components/common/ThemeToggle.tsx`
- `frontend/src/context/LanguageContext.tsx`
- `frontend/src/context/ThemeContext.tsx`
- `frontend/src/i18n/`
- `skills/unslop/`

---

## 2. Baseline Test and Build Results

| Suite | Command | Result | Details |
|---|---|---|---|
| Backend (Spring Boot) | `.\mvnw.cmd test -q` | **PASS** | 51 suites, 325 tests, 0 failures, 0 errors, 0 skipped |
| AI Service (FastAPI) | `.\.venv\Scripts\python.exe -m pytest -q` | **PASS** | 61 passed, 1 warning in 5.42s |
| Frontend Unit Tests | `npm test -- --run` | **PASS** | 19 test files, 136 tests passed in 5.28s |
| Frontend Production Build | `npm run build` | **PASS** | `tsc -b && vite build`, 222 modules transformed, built in 3.06s |

---

## 3. Initial System Resource & Running Service Measurements

- **OS / Hardware:** Windows 11, HP EliteBook 850 G5, Intel Core i7-8650U (4c/8t), 15.85 GB RAM
- **Free Physical RAM:** 6.18 GB / 15.85 GB
- **Disk Space:**
  - `C:` 166.62 GB used / **0.95 GB free** (Critical)
  - `D:` 50.38 GB used / 16.78 GB free
- **Pagefile:** `D:\pagefile.sys` — AllocatedBaseSize: 3712 MB, CurrentUsage: 98 MB, PeakUsage: 778 MB (pagefile IS enabled and located on `D:`, not `C:`)
- **Running Services & Ports:**
  - Spring Boot (`java.exe` PID `42628`, port `8080`, `--spring.profiles.active=dev`, `-XX:TieredStopAtLevel=1`, no `-Xmx` set): WS 120.6 MB, PM 343.5 MB, CPU 66.25s
  - Maven Wrapper (`java.exe` PID `14072`): WS 42.7 MB, PM 392.2 MB, CPU 45.0s
  - FastAPI (`python.exe` PID `7904`, port `8000`, `-m uvicorn app.main:app --host 127.0.0.1 --port 8000`): WS 193.1 MB, PM 631.1 MB, CPU 41.06s
  - Uvicorn launcher (`python.exe` PID `40228`): WS 3.9 MB, PM 0.7 MB
  - Vite dev server (`node.exe` PID `58328`, port `5173`): WS 73.1 MB, PM 240.0 MB, CPU 4.58s
  - npm runner (`node.exe` PID `58340`): WS 36.0 MB, PM 57.0 MB

---

## 4. Verified Root Causes to Address

1. **Unconstrained JVM heap + no explicit backend/Maven memory budget** (`JAVA_TOOL_OPTIONS` / `MAVEN_OPTS` unset, `pom.xml` has no `-Xmx` on `spring-boot:run` or `surefire`).
2. **`DiseaseResearchService.executor` thread leak** (`Executors.newFixedThreadPool(2)` never shut down on context close).
3. **`AiInferenceClient` 20s read timeout vs 90s research duration** (research results lost after 20s).
4. **FastAPI synchronous `research_disease` endpoint + single uvicorn worker** (blocks worker / threadpool during long research).
5. **`future.result()` without timeout in `disease_research_service.py`** (provider network hang can freeze worker indefinitely; sequential Crossref per-DOI adds up to 48s).
6. **Lazy-loaded tabular models in `tabular_model.py`** (2.75s cold-start penalty on first call).
7. **Frontend `FieldDetailsPage` 7 parallel calls with `Promise.all`, unbounded 2.5s polling, and uncached `diseaseAvailability` calls**.
8. **Backend `fieldIntelligence` synchronous AI availability probe on every field load & `FirestoreFieldMonitoringRepository` synchronized write lock**.
9. **Observability & health check separation** (`/api/v1/health` latency, missing request ID correlation, structured provider timing).
