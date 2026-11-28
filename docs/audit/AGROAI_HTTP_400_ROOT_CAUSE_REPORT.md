# AgroAI — HTTP 400 & Runtime Failure Root Cause Report

**Date:** 2026-11-29  
**Repository:** `D:\agro-ai-java-project`  
**Branch:** `main`  
**Previous Recovery Commit:** `553c08b` (`fix ai client availability timeout and slow monitoring endpoints`)  

---

## 1. Exact Failing Endpoint(s)

1. **Authenticated Telemetry Contract Defect (Code-Verified):**
   - `POST /api/v1/farms/{farmId}/fields/{fieldId}/monitoring/telemetry`
   - Triggered from `FieldDetailsPage.tsx` (`handleManualTelemetry`) when submitting `AIR_TEMPERATURE` readings.
2. **Additional Public Endpoint Failure Observed in Browser QA (`/explore`):**
   - `GET /api/v1/public/farms` returned HTTP `503` (not `400`).
3. **Unauthenticated / Public Routes Checked:**
   - `/`, `/login`, `/jobs` returned HTTP `200`; `GET /api/v1/public/jobs` returned HTTP `200`.

---

## 2. Exact HTTP Method & Status

| Endpoint | Method | Observed / Contract Status | Notes |
|---|---|---|---|
| `/api/v1/farms/{farmId}/fields/{fieldId}/monitoring/telemetry` | `POST` | `400 Bad Request` (when `measurementType: "AIR_TEMPERATURE"` sent with `unit: "°C"`) | Backend throws `IllegalArgumentException("Expected unit C for AIR_TEMPERATURE")`. |
| `/api/v1/public/farms` | `GET` | `503 Service Unavailable` | Observed in live browser QA on `/explore`; Firestore `public_farms` composite index not deployed or query failed. |
| `/api/v1/public/jobs` | `GET` | `200 OK` | Observed in live browser QA on `/jobs`. |

---

## 3. Sanitized Request Payload

**Before Fix (`FieldDetailsPage.tsx` -> `handleManualTelemetry`):**
```json
{
  "measurementType": "AIR_TEMPERATURE",
  "value": 28.5,
  "unit": "°C",
  "observedAt": "2026-11-28T21:00:00.000Z",
  "source": "MANUAL"
}
```

**After Fix (`FieldDetailsPage.tsx` -> `handleManualTelemetry`):**
```json
{
  "measurementType": "AIR_TEMPERATURE",
  "value": 28.5,
  "unit": "C",
  "observedAt": "2026-11-28T21:00:00.000Z",
  "source": "MANUAL"
}
```

---

## 4. Sanitized Response Body

- **Backend `GlobalExceptionHandler.handleIllegalArgumentException` (`400 Bad Request`):**
  ```json
  {
    "success": false,
    "data": null,
    "message": "Expected unit C for AIR_TEMPERATURE",
    "requestId": "<uuid>",
    "timestamp": "<iso-timestamp>"
  }
  ```
- **Frontend Behavior Before Fix:** `FieldDetailsPage.tsx` (`runOperation` / `handleUploadCropImage`), `FieldMonitoringPanel.tsx`, `FieldHistoryTabs.tsx`, `UnifiedFieldIntelligencePanel.tsx`, and `AIAnalysisDashboardPage.tsx` used `err instanceof Error ? err.message : ...`, which discarded `response.data.message` and displayed Axios's generic `"Request failed with status code 400"`.
- **Public `/api/v1/public/farms` (`503 Service Unavailable` observed in browser QA):**
  ```json
  {
    "success": false,
    "data": null,
    "message": "Database service is currently unavailable. Please try again shortly.",
    "requestId": "2b273ef3-416a-4725-bc95-089321ae7a02",
    "timestamp": "2026-11-28T20:56:36.897595400Z"
  }
  ```

---

## 5. Root Cause

1. **Telemetry Unit Contract Mismatch (`400`):**
   - `frontend/src/utils/farmAiInsights.ts` defines `TELEMETRY_8_DEFINITIONS` with display unit `'°C'` for `AIR_TEMPERATURE`.
   - `frontend/src/pages/FieldDetailsPage.tsx` (`handleManualTelemetry`) looked up `def.unit` from `extractTelemetry8Parameters([])` and sent `'°C'` directly to `POST .../monitoring/telemetry`.
   - `backend/src/main/java/com/agroai/service/SoilTelemetryService.java` defines `Measurement.AIR_TEMPERATURE("C", -20, 60)` and rejects any unit not matching `"C"` with `IllegalArgumentException("Expected unit C for AIR_TEMPERATURE")`, returning HTTP `400`.
2. **Backend Validation Message Masking:**
   - Multiple monitoring pages/components displayed `err.message` (`"Request failed with status code 400"`) instead of extracting `err.response?.data?.message` from `ApiResponse`.
3. **Public Farms Index / Firestore Query (`503`):**
   - `GET /api/v1/public/farms` queries `public_farms` (`status == ACTIVE`, `visibility == PUBLIC`, `orderBy registeredAt DESC`) which requires the composite index in `firestore.indexes.json` (not deployed to `agroai-dev`).

---

## 6. Responsible Frontend/Backend Files

- `frontend/src/pages/FieldDetailsPage.tsx` (`handleManualTelemetry`, `runOperation`, `handleUploadCropImage`)
- `frontend/src/utils/farmAiInsights.ts` (`TELEMETRY_8_DEFINITIONS`)
- `backend/src/main/java/com/agroai/service/SoilTelemetryService.java` (`Measurement.AIR_TEMPERATURE`, unit validation)
- `frontend/src/components/monitoring/FieldMonitoringPanel.tsx`
- `frontend/src/components/monitoring/FieldHistoryTabs.tsx`
- `frontend/src/components/monitoring/UnifiedFieldIntelligencePanel.tsx`
- `frontend/src/pages/AIAnalysisDashboardPage.tsx`

---

## 7. Fixes Implemented

1. **[FieldDetailsPage.tsx](file:///d:/agro-ai-java-project/frontend/src/pages/FieldDetailsPage.tsx):** Mapped display unit `'°C'` to backend-expected `'C'` in `handleManualTelemetry` before calling `monitoringService.submitTelemetry`.
2. **[apiError.ts](file:///d:/agro-ai-java-project/frontend/src/utils/apiError.ts) & [apiError.test.ts](file:///d:/agro-ai-java-project/frontend/src/utils/apiError.test.ts):** Added shared `getApiErrorMessage(err, fallback)` helper (with 3 unit tests) that extracts `err.response?.data?.message` before falling back to `err.message`.
3. **Monitoring Error Surfacing:** Updated `FieldDetailsPage.tsx`, `FieldMonitoringPanel.tsx`, `FieldHistoryTabs.tsx`, `UnifiedFieldIntelligencePanel.tsx`, and `AIAnalysisDashboardPage.tsx` to use `getApiErrorMessage` so any future `400`/`403`/`503` shows the actual backend message instead of `"Request failed with status code 400"`.

---

## 8. Service Process and Port Status

| Service | Port | PID | Command / Identity | Status |
|---|---|---|---|---|
| **Vite Frontend** | `127.0.0.1:5173` | `57964` | `node ... vite.js --host 127.0.0.1 --port 5173` | **UP** (HTTP `200`) |
| **Spring Boot Backend** | `0.0.0.0:8080` | `46932` | `java.exe ... com.agroai.AgroAiApplication --spring.profiles.active=dev` | **UP** (`/api/v1/health` -> `UP`) |
| **FastAPI AI Service** | `127.0.0.1:8000` | `51512` | `python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000` | **UP** (`/api/v1/inference/availability` -> `AVAILABLE`) |

---

## 9. Backend-to-AI Connectivity

- **PASS:** `GET http://localhost:8000/api/v1/inference/availability` returned `available: true`, `status: "AVAILABLE"`, `model_name: "crop_disease_model"`, `model_version: "su-0.1-tflite"`, `class_count: 94`.
- **PASS (Real Inference):** `POST http://127.0.0.1:8000/api/v1/inference/disease` with `frontend/src/assets/landing/disease-leaf-scan.jpg` returned HTTP `200`, `status: "COMPLETED"`, `predicted_class: "Mango_Gall_Midge"`, `confidence: 67.95`, `is_mock: false`.

---

## 10. Firebase / Firestore Status

- **Admin SDK Initialization:** **PASS** — `GET http://localhost:8080/api/v1/health/firebase` returned `status: "UP"`, `configured: true`, `sdkInitialized: true`, `projectId: "agr***ev"`, `firestoreStatus: "INITIALIZED"`, `message: "FirebaseApp initialized successfully for project: agroai-dev"`.
- **`public_farms` Query:** **FAIL (`503`)** on `/explore` (`Database service is currently unavailable. Please try again shortly.`) — `firestore.indexes.json` has not been deployed (requires user approval).

---

## 11. Test Results

| Suite | Command | Result | Details |
|---|---|---|---|
| **Frontend Unit Tests** | `npm test -- --run` | **PASS** | `17` test files, `128` tests passed (`0` failed). |
| **Frontend Production Build** | `npm run build` | **PASS** | `tsc -b && vite build` transformed `218` modules, `0` errors in `1.39s`. |
| **Backend Unit Tests** | `.\mvnw.cmd test` | **PASS** | `303` tests run, `0` failures, `0` errors, `0` skipped (`BUILD SUCCESS`). |
| **AI Service Tests** | `.\.venv\Scripts\python.exe -m pytest -q` | **PASS** | `61` passed, `1` warning in `22.64s`. |

---

## 12. Actual Browser Workflow Results

| Route / Workflow | Result | Observed Evidence |
|---|---|---|
| `/` (Landing) | **PASS** | HTTP `200`, rendered public landing page, 0 console errors. |
| `/dashboard` (unauthenticated) | **AUTH_REQUIRED** | Redirected cleanly to `/login` (`200`). |
| `/jobs` (Public Jobs) | **PASS** | HTTP `200`, `GET /api/v1/public/jobs` -> `200`, rendered job listings. |
| `/explore` (Public Farms) | **FAIL (`503`)** | `GET /api/v1/public/farms` -> HTTP `503` (`Database service is currently unavailable. Please try again shortly.`). |
| Authenticated Owner/Farmer Monitoring & `POST .../telemetry` | **AUTH_REQUIRED / NOT TESTED** | Automated browser had no signed-in Firebase user session; mock tokens were intentionally not used. |

---

## 13. Remaining Blockers

1. **Authenticated E2E Verification (`AUTH_REQUIRED`):** Live browser reproduction/verification of authenticated Owner/Farmer workflows requires an interactive Firebase sign-in session.
2. **Public Farms `503` on `/explore`:** Requires deploying `firestore.indexes.json` to `agroai-dev` (awaiting explicit user approval per `AGENTS.md`).

**Final Decision:** **CONDITIONALLY RECOVERED**
