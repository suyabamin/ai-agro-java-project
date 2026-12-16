# AgroAI — Disease Detection Upload Failure Root-Cause & Runtime Verification

**Date:** 2026-11-25  
**Reported Failing URL:** `http://localhost:5173/farmer/fields/farm-aec1a140-3c82-4d1a-85fa-502c96a6f5d8--F-1795121881205`  
**Reported UI Error:** `"Monitoring storage or processing is currently unavailable."`

---

## Final Verdict: **FIXED BUT RUNTIME VERIFICATION BLOCKED** *(for the specific user field)*
- **Root Cause & Fix:** **FIXED** (`ee94e1d`) and **RUNTIME VERIFIED** under the **default Spring profile** on port `8081` + FastAPI `8000` + live `agroai-dev` Firebase Auth & Cloud Firestore.
- **Exact Blocker for `farm-aec1a140-3c82-4d1a-85fa-502c96a6f5d8--F-1795121881205`:**
  1. External Spring Boot process PID `1744` on port `8080` was started before commit `ee94e1d` and was not terminated. It must be restarted to load the updated `application.yml` and `MonitoringStorageConfiguration.java`.
  2. The user's personal Farmer Firebase credentials for `farm-aec1a140-3c82-4d1a-85fa-502c96a6f5d8--F-1795121881205` are not available in this session (we never spoof or bypass user accounts).

---

## 1. Exact Root Cause
1. **Inspection of Running Backend (`PID 1744` on `8080`):**
   - `Win32_Process.CommandLine` showed `java.exe ... com.agroai.AgroAiApplication` running with the **`default` Spring profile** (no `-Dspring-boot.run.profiles=dev`).
2. **Missing Default Storage Configuration:**
   - `application.yml` defined `agroai.storage.local-dir` but omitted `agroai.storage.provider`.
   - `application-dev.yml` defined `agroai.storage.provider: local`, which was **not loaded** under the `default` profile.
   - `MonitoringStorageConfiguration.localDevelopmentImageStorage` was annotated `@Profile({"dev", "test"})`, so even if `agroai.storage.provider=local` were set in `default` profile, the bean was not registered.
3. **Failing Endpoint & HTTP Status:**
   - `POST /api/v1/farms/{farmId}/fields/{fieldId}/monitoring/images` -> `CropImageService.upload` -> `configuredStorage()` saw `storageProvider.getIfAvailable() == null` and threw `MonitoringServiceUnavailableException("Image storage provider is not configured; select an approved provider before uploads")`.
   - `GlobalExceptionHandler.handleMonitoringServiceUnavailable` returned **HTTP `503 Service Unavailable`** with `"Monitoring storage or processing is currently unavailable."`.

---

## 2. Files Changed & Fix Implemented (`ee94e1d`)
- `backend/src/main/resources/application.yml`: Added `provider: "${AGROAI_STORAGE_PROVIDER:local}"` under `agroai.storage` (while `application-prod.yml` continues to override `provider: "${AGROAI_STORAGE_PROVIDER:none}"`).
- `backend/src/main/java/com/agroai/monitoring/MonitoringStorageConfiguration.java`: Changed `@Profile({"dev", "test"})` to `@Profile("!prod")` on `localDevelopmentImageStorage`, allowing `local` storage in `default`/`dev`/`test` while **strictly blocking** `local` storage in `prod` even if requested.
- `backend/src/main/java/com/agroai/exception/GlobalExceptionHandler.java`: Updated `handleMonitoringServiceUnavailable` to return safe, distinct messages for image storage unavailability vs. AI inference unavailability without exposing internal paths or secrets.
- `backend/src/test/java/com/agroai/monitoring/MonitoringStorageConfigurationTest.java`: Added tests confirming `local` works in default (`!prod`) profile when configured and `prod` rejects `local` even if requested.

---

## 3. Runtime Verification (Default Spring Profile on `8081` + FastAPI `8000`)
Executed against Spring Boot running with **default profile** (no `dev` profile flag) on `127.0.0.1:8081` + FastAPI `127.0.0.1:8000` + live `agroai-dev` Firebase Auth & Cloud Firestore:
- **Image Upload (`POST .../monitoring/images`):** `201 Created`, `imageId=4c002022-eda3-4908-bf78-025a23ed837c`, `storageKey=4c002022-eda3-4908-bf78-025a23ed837c.png` verified on disk (`1684` bytes).
- **Disease Inference (`POST .../monitoring/disease-analyses`):** `201 Created`, `analysisId=analysis_c1c2d81f-60a8-45b0-b6a8-03baab87d0f0`, `status=COMPLETED`, `Papaya_Healthy` (`18.56%`, `isHealthy=true`, `crop_disease_model@su-0.1-tflite`), Top 3 predictions returned.
- **Owner Shared Result & No Duplicate Inference:** Owner read returned the exact same `analysisId=analysis_c1c2d81f-60a8-45b0-b6a8-03baab87d0f0`, `count=1`.
- **Tabular AI Regression:** `analysis_a643fe75-21bf-4510-a921-db657a7896a2` (`waterNeed=Low`, `fieldStatus=Healthy`, `crop=rice`) remained unchanged.
- **Security Checks:** Unauthenticated (`401`), unassigned Farmer (`403`), terminated Farmer (`403`), foreign farm read & batch read (`403`).

---

## 4. Regression Test & Build Results
- **Backend (`mvnw.cmd test`):** `27 passed, 0 failures, 0 errors` (`MonitoringStorageConfigurationTest`, `GcsImageStorageTest`, `LocalDevelopmentImageStorageTest`, `CropImageServiceStorageUnavailableTest`, `DiseaseAnalysisServiceTest`, `AgriculturalAnalysisServiceTest`).
- **AI Service (`pytest`):** `32 passed`.
- **Frontend (`vitest`):** `112 passed` across `14` files.
- **Frontend Production Build (`tsc -b && vite build`):** `PASS` (`0 errors`, `633ms`).

---

## 5. Git Commits (Local `main`, Unpushed)
- `549d08a` — `add disease model implementation audit`
- `ffae504` — `add disease model files`
- `232c8fd` — `add disease model loader and inference api`
- `c50f4a8` — `connect disease inference and farm batch endpoint in backend`
- `8e00a96` — `show farmer and owner disease detection results`
- `2339e67` — `add disease model integration report`
- `03f546e` — `add gcs image storage adapter and tests`
- `1ffe1be` — `fix disease analysis request timeout`
- `ae7199c` — `filter disease records from agricultural analysis list`
- `ee94e1d` — `enable local storage in default non-prod profile and clarify storage errors`

---

## 6. Port 8080 Restart & Interactive Browser Verification (Post-`ee94e1d`)
- **Graceful Restart:** Verified old Spring Boot `PID 1744` on port `8080` (`default` profile), stopped it cleanly, and started updated Spring Boot (`PID 5728`, `dev` profile, `LocalDevelopmentImageStorage`, `agroai-dev` Firebase) on port `8080` with no duplicate `8081` process.
- **Health & Proxy Check:** `GET http://127.0.0.1:8080/actuator/health` returned `{"status":"UP"}`; frontend `/api` requests on `http://localhost:5173` reached `PID 5728` on `8080`.
- **Interactive Browser E2E (`Playwright 1.65.0` against `5173` + restarted `8080` + `8000`):**
  - Real Firebase Auth Farmer & Owner accounts (`farmId=farm-a2b7120d-c721-4343-ba2c-d535ebd326f6`, `fieldId=farm-a2b7120d-c721-4343-ba2c-d535ebd326f6--bf-428d49f1`).
  - `FARMER_BROWSER_RESULT_VISIBLE: analysis_55bf656f-81` -> `FARMER_HARD_REFRESH_PERSISTED: true`.
  - `OWNER_BROWSER_SHARED_ID: analysis_55bf656f-81 MATCHES_FARMER: true` -> `OWNER_HARD_REFRESH_PERSISTED: true`.
  - `BROWSER_E2E_ALL_PASSED`.
- **User's Specific Field (`farm-aec1a140-3c82-4d1a-85fa-502c96a6f5d8--F-1795121881205`):** Not directly logged into because the user's personal Farmer Firebase credentials are not available in this session; port `8080` (`PID 5728`), `5173`, and `8000` are running and ready for the user's direct browser upload.
