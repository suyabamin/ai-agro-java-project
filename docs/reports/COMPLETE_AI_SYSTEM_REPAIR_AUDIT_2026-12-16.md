# AgroAI AI System Repair Audit

**Date:** 2026-12-16
**Scope:** Normal Field manual measurements, real IoT telemetry, tabular inference, TFLite disease diagnostics, dashboard status and service authentication.
**Milestones:** Existing M6 and M9 statuses and acceptance gates remain unchanged.

## Repository and documentation audit

- Inspected `git status`, staged state, tracked diffs, recent commits, required project docs, AI architecture, M6/M9 reports, telemetry/analysis services, frontend status helpers, FastAPI routes, model metadata/assets, IoT firmware configuration, and relevant tests before editing.
- Preserved pre-existing modified/untracked work, including the existing firmware-generator workspace state. No reset, clean, rebase, push, or broad staging was used.
- Existing changes in automatic telemetry evaluation and service-key startup were already in history. This repair adds only the status/provenance fixes and a test expectation correction described below.

## Verified workflows and root causes

### Normal Field

The Farmer physical-measurement form submits eight readings as `source=MANUAL` to the field-scoped batch endpoint. `SoilTelemetryService.submitBatch` validates and persists the readings first, then calls the existing automatic evaluation service once for a batch containing new records. A single-reading submission uses the same post-persistence trigger. Field write authorization supplies the canonical field ID.

The tabular pipeline requires all eight fresh, valid features: N, P, K, temperature, humidity, pH, rainfall, and soil moisture. The direct FastAPI inference request using the values supplied in the request returned a real model response (see API evidence). It was not a Spring submission and was not persisted to a field.

The reported `AI_SERVICE_AUTH_NOT_CONFIGURED` corresponds to `IllegalStateException("AI service authentication is not configured")` in Spring `AiInferenceClient` when its service key is blank. `inferTabular`, `inferDisease`, and `availability` check the key before making an HTTP request. FastAPI reads `AGROAI_AI_SERVICE_KEY` from its process environment / `ai-service/.env`; Spring needs that variable in the backend process. The existing `backend/run-local.ps1` launcher supplies it without logging it. The live Spring process could not be confirmed to have been started with that launcher, so the current browser workflow was not verified. FastAPI's separate 401 is returned when `X-AI-Service-Key` is absent or mismatched; all three AI routes use the same setting and authentication dependency.

`DiseaseAnalysisService.availability` maps only Spring's local "not configured" exception to the UI status `AI_SERVICE_AUTH_NOT_CONFIGURED`. A FastAPI 401 is caught as `AI_SERVICE_UNAVAILABLE`; if FastAPI itself has no configured key it returns HTTP 503 `AI_SERVICE_AUTH_NOT_CONFIGURED`. Thus the reported UI status specifically identifies a blank Spring service key; the earlier FastAPI 401 log is a separate request/auth mismatch and does not produce that mapped UI status.

### IoT Field

`POST /api/v1/iot/telemetry` authenticates a registered device, resolves its field association server-side, and sends FC-28 soil moisture through the existing telemetry service with `source=SENSOR`. The trigger runs only after a new reading is persisted; idempotent replays do not retrigger. DHT11 remains disabled in firmware. The current hardware evidence is moisture only, so the tabular contract correctly returns `INSUFFICIENT_DATA` with missing inputs and does not use demo values.

The Owner dashboard bug was in `getAnalysisOutcomeKind`: it treated `status=INSUFFICIENT_DATA` as `BACKEND_FAILURE`, producing the red “Backend Analysis Request Failed” card beside an insufficient-data result. It also treated a backend failure with a generic tabular `FAILED` status as an AI failure, and failed to surface `tabularErrorMessage` when the overall status was completed. The frontend now preserves distinct insufficient, backend, and AI failure states and displays the recorded missing measurements/error.

The farm batch integration test had assumed an explicitly requested analysis must always be the latest record. Automatic telemetry now creates an insufficient-data record too, and records can share millisecond timestamps. The test now compares the endpoint against the repository's actual latest field-scoped record and still checks field aliases/isolation.

### Data provenance

The evaluator now admits only `MANUAL` and `SENSOR` sources. Previously it also admitted `IMPORT`, contrary to the supplied allowed-source policy. Imported telemetry remains stored and unchanged but is excluded from AI input. Demo snapshots remain in the separate in-memory demo service and are not persisted to `soil_telemetry`; `DEMO`/`SIMULATED` values cannot be submitted as real source records. No demo or DHT11 data is sent to inference, and no real telemetry/history was changed during verification.

## Models and contracts found in the repository

| Model | Artifact/version | Endpoint and input | Output/evidence |
|---|---|---|---|
| Water Need | `ai-service/models/water_need_model.joblib`, `tabular-pipeline-v2.0` | `POST /api/v1/inference/tabular`; one float feature vector of 8 values; stored `StandardScaler`/classifier pipeline | Four classes; `predict_proba` maximum is returned as confidence. Training labels are rule-derived (`agronomic_rule_v1`), not independent ground truth. |
| Field Status | `ai-service/models/field_status_model.joblib`, `tabular-pipeline-v2.0` | Same eight-feature tabular request | Three classes; `predict_proba` maximum; rule-derived training labels. |
| Optimal Crop | `ai-service/models/crop_recommendation_model.joblib`, `tabular-pipeline-v2.0` | Same eight-feature tabular request | 22 classes; `predict_proba` maximum; benchmark labels with soil/climate matching method. |
| Disease Diagnostic | `ai-service/app/models/disease/crop_disease_model.tflite`, `su-0.1-tflite` | `POST /api/v1/inference/disease`; validated PNG/JPEG image; EXIF-aware OpenCV preprocessing to RGB 224×224 float32 [0,255] | 94-way softmax mapped by `class_names.json`. Image route, availability route, and tabular route all require backend-only `X-AI-Service-Key`. |

Tabular confidence values are model scores, not calibrated probabilities of correctness. The disease model has a local 94-class artifact and reports available, but no user/field image was submitted in this task. No real disease diagnosis is claimed.

Agricultural evaluations persist in `ai_analysis_results` with field/source references and activity records. Disease records use that collection with a separate analysis type; private image bytes use the existing storage interface and are not sent to the browser as private storage URLs. Existing role/field authorization remains server-side.

## Runtime API evidence

Requests were sent to the already-running local FastAPI service. The service key was read into the request process and was not printed.

- `GET /api/v1/inference/tabular/availability` with service authentication: HTTP 200, `AVAILABLE`; loaded `water_need`, `field_status`, and `crop_recommendation`; version `tabular-pipeline-v2.0`.
- `POST /api/v1/inference/tabular` with the eight measurements from the supplied example: HTTP 200, `COMPLETED`; `water_need=Low` (score 1.0), `field_status=Attention` (score 0.7591), `recommended_crop=rice` (score 0.425), version `tabular-pipeline-v2.0`. This is a service inference smoke test only; it was not written to a field record.
- `GET /api/v1/inference/availability` with service authentication: HTTP 200, `AVAILABLE`; `crop_disease_model@su-0.1-tflite`, 94 classes.
- The prior missing/invalid-key behavior is covered by regression tests. No service key, Firebase credential, or user token appears in this report.

## Changes made

- Owner analysis status helper distinguishes `INSUFFICIENT_DATA` from `FAILED`; completed records with a failed tabular call are no longer shown as successful. Backend versus AI failure classification uses the persisted error details.
- Owner field page shows a non-error insufficient-data card and the `missingMeasurements` list. It does not create predictions or substitute demo values.
- `IMPORT` source is filtered out before tabular feature selection; regression coverage verifies no AI call is made when an otherwise complete set contains an imported input.
- Farm batch endpoint regression test validates the latest field-scoped record selected from storage despite automatic record creation/timestamp ties.
- No PRD, architecture, model schema, milestone acceptance, firmware, DHT11 configuration, demo service, or telemetry data was changed.

## Verification results

- FastAPI: `ai-service/.venv/Scripts/python.exe -m pytest -q` — **68 passed**, 3 cache/deprecation warnings.
- Backend targeted: `-Dtest=AgriculturalAnalysisServiceTest` — **17 passed**; `-Dtest=FarmMonitoringControllerIntegrationTest` — **3 passed**.
- Backend available suite: from `backend/`, `mvnw.cmd test '-Dlive.firebase.test.exclude=**/*Live*.java'` — **425 passed**, zero failures/errors/skips. Firebase Admin / emulator live classes are excluded because credentials and emulator endpoints are not configured.
- Frontend: `npm.cmd test -- --run` — **200 passed** across 35 files.
- Frontend production build: `npm.cmd run build` — **PASS** (`tsc -b` and Vite build).
- Authenticated Owner/Farmer browser flows, field switching, Spring-to-FastAPI inference via a Firebase-authenticated request, actual database persistence, ESP32 ingestion, and image inference are **NOT TESTED**. The shell has no `E2E_*`, owner/farmer field IDs, `FIRESTORE_EMULATOR_HOST`, or Firebase Auth emulator variables; no disease image was selected. Local service health/model probes are not browser evidence.

## Remaining limits

- The currently listening Spring process's environment could not be inspected without risking exposure of service configuration. Restart Spring with `backend/run-local.ps1` to ensure the shared local key is present. The code path for `AI_SERVICE_AUTH_NOT_CONFIGURED` is confirmed; authorized Spring workflow success is not.
- There is no durable AI job/outbox recovery worker. A persisted telemetry sample is not lost when inference fails, and a later new eligible reading triggers another evaluation, but an in-memory queued task interrupted by process restart is not automatically resumed until a subsequent eligible telemetry write. The existing bounded executor and deterministic record IDs remain in use; no new queue/scheduler was introduced.
- The in-flight duplicate guard is process-local. Multi-instance exactly-once inference is not established; deterministic record IDs prevent duplicate records, but do not prove distributed execution deduplication.
- Milestone 6 remains NOT READY and Milestone 9 remains IN PROGRESS under their existing project acceptance gates. No live successful analysis on both field types is claimed.
