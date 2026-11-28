# AgroAI — Backend Failure Investigation & Recovery Report

**Date:** 2026-11-29  
**Repository:** `D:\agro-ai-java-project`  
**Base Commit:** `3ff3094` (`m7 fix scroll reveal fallback and add final qa reports`)  

---

## 1. Executive Summary

- **Reported Symptom:** Frontend displayed `timeout of 10000ms exceeded` errors and appeared unable to communicate with backend services for Field Intelligence, Research & Advisory, AI Analysis, Disease Intelligence, and dashboard data loading.
- **Root Cause:**
  1. During earlier frontend UI/QA sessions, Spring Boot (`:8080`) and FastAPI (`:8000`) were offline, causing `net::ERR_CONNECTION_REFUSED` or request failures.
  2. When services were running, a **timeout mismatch** existed between the backend and frontend on slow AI/research endpoints:
     - `frontend/src/services/apiClient.ts` configures a global `timeout: 10000` (10 s).
     - `backend/src/main/java/com/agroai/service/AiInferenceClient.java` previously used the single 20 s `inference-timeout-ms` (`agroai.ai-service.inference-timeout-ms: 20000`) even for lightweight `availability()` readiness probes called synchronously inside `GET /api/v1/farms/{farmId}/fields/{fieldId}/monitoring/intelligence`. When FastAPI was slow or busy, `fieldIntelligence` could exceed the 10 s frontend global timeout.
     - `monitoringService.triggerDiseaseResearch` (`POST .../research`), `monitoringService.fieldIntelligence` (`GET .../intelligence`), and `monitoringService.createAnalysis` (`POST .../agricultural-analyses` in sync mode) had no per-request timeout overrides and inherited the 10 s default despite legitimately longer backend AI/multi-source research work.
- **Decision:** **CONDITIONALLY RECOVERED**
  - All three services (`FastAPI :8000`, `Spring Boot :8080`, `Vite :5173`) are running, healthy, and verified.
  - All automated test suites and production builds pass after the final edit.
  - Live authenticated Firestore / Farmer-Owner end-to-end flows remain `AUTH_REQUIRED` (not exercised without real Firebase user credentials; mock auth was intentionally not used).

---

## 2. Service & Connectivity Verification

| Service | Port | Status | Observed Evidence |
|---|---|---|---|
| **FastAPI AI Service** | `127.0.0.1:8000` | **PASS** | `GET /health` -> `{"status":"UP","service":"agroai-ai-service","version":"0.1.0"}`; `GET /api/v1/inference/availability` -> `available: true`, `status: "AVAILABLE"`, `model_name: "crop_disease_model"`, `class_count: 94`. |
| **Spring Boot Backend** | `0.0.0.0:8080` | **PASS** | Restarted with `--spring.profiles.active=dev` (`Started AgroAiApplication in 6.031 seconds`). `GET /api/v1/health` -> `status: "UP"`. |
| **Firebase Admin SDK** | Backend `:8080` | **PASS** | `GET /api/v1/health/firebase` -> `status: "UP"`, `configured: true`, `sdkInitialized: true`, `firestoreStatus: "INITIALIZED"`, `message: "FirebaseApp initialized successfully for project: agroai-dev"`. |
| **Vite Frontend** | `127.0.0.1:5173` | **PASS** | `GET http://127.0.0.1:5173/` -> HTTP `200`. |

---

## 3. Changes Implemented

### 3.1 Backend (`backend/src/main/java/com/agroai/service/AiInferenceClient.java`)
- Added a dedicated `availabilityTemplate` configured with `agroai.ai-service.timeout-ms` (`5000` ms default) instead of reusing the 20 s `inference-timeout-ms` `restTemplate`.
- Updated `availability()` to use `availabilityTemplate` so `GET /intelligence` readiness probes fail fast within 5 s rather than blocking for up to 20 s.

### 3.2 Frontend (`frontend/src/services/monitoringService.ts` & `monitoringService.test.ts`)
- Preserved the global 10 s default in `frontend/src/services/apiClient.ts`.
- Added justified per-request timeout overrides in `monitoringService.ts`:
  - `fieldIntelligence`: `15000` ms (covers Firestore reads + 5 s backend availability probe).
  - `triggerDiseaseResearch`: `90000` ms (covers multi-source external research: OpenAlex, Crossref, Semantic Scholar, Tavily, optional Selenium).
  - `createAnalysis`: `30000` ms for synchronous tabular AI inference (`asyncMode = false`), `10000` ms for async mode (`asyncMode = true`).
- Updated unit tests in `frontend/src/services/monitoringService.test.ts` to assert the updated request configs.

---

## 4. Verification Matrix

| Check | Result | Details |
|---|---|---|
| **Frontend Unit Tests** (`npm test -- --run`) | **PASS** | `16` test files passed, `125` tests passed (`0` failures). |
| **Frontend Production Build** (`npm run build`) | **PASS** | `tsc -b && vite build` transformed `217` modules with `0` errors in `1.36s`. |
| **Backend Unit Tests** (`.\mvnw.cmd test`) | **PASS** | `303` tests run, `0` failures, `0` errors, `0` skipped (`BUILD SUCCESS`). |
| **AI Service Tests** (`pytest -q`) | **PASS** | `61` passed, `1` warning in `37.08s`. |
| **Live Health & Readiness Endpoints** | **PASS** | `:8080/api/v1/health`, `:8080/api/v1/health/firebase`, `:8000/api/v1/inference/availability`, and `:5173/` all responded cleanly. |
| **Live Authenticated Farmer/Owner E2E** | **AUTH_REQUIRED / NOT TESTED** | Interactive Firebase user credentials were not supplied; mock tokens were not used. |

---

## 5. Preserved State

- All prior commits (`599163f`, `0729946`, `b83440e`, `3ff3094`) were preserved without rewriting history.
- `MEMORY.md` was not modified.
- Existing uncommitted user changes (`frontend/index.html`, `CreateFarmModal.tsx`, `FarmMembersModal.tsx`, `FarmSwitcher.tsx`, `StatusBadge.tsx`, `MyApplicationsPage.tsx`, `ai-service/app/models/__init__.py`, `design/`, i18n/theme files, and prior untracked reports) were left untouched.
