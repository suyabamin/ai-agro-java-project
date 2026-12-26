# AgroAI — API Contract Compatibility Report

**Date:** 2026-12-25  
**Mode:** Strictly Read-Only Audit & Integration Plan (zero source files modified, zero models modified, zero commits/pushes/deployments)  
**Projects Audited:**
1. Original website: `D:\agro-ai-java-project` (`main` @ `5299ac79e883975c886fd8739e48ed09cbcecf5f`, untouched)
2. Model testing project: `D:\AgroAI-Model-Testing` (not a Git repo, read-only)
3. Isolated integration worktree: `D:\agro-ai-java-project-model-integration` (`feature/agroai-seven-model-integration`)

---

## 1. Current Architecture

```text
[React 19 Frontend]
  │  (A) Original workflow (protected fetchers):
  │      POST /api/v1/farms/{farmId}/fields/{fieldId}/monitoring/images (multipart file, <= 8 MiB, PNG/JPEG)
  │      POST /api/v1/farms/{farmId}/fields/{fieldId}/monitoring/disease-analyses?imageId=...
  │      Auth: Authorization: Bearer <Firebase ID Token>
  ▼
[Spring Boot Backend :8080]
  │  AiInferenceClient.java:
  │    GET  {baseUrl}/api/v1/inference/availability
  │    POST {baseUrl}/api/v1/inference/disease  (raw image bytes + Content-Type)
  │    Auth: X-AI-Service-Key: <shared secret>
  ▼
[Original FastAPI AI Service :8000]  ──►  crop_disease_model.tflite (94 classes, flat)
   (D:\agro-ai-java-project\ai-service)

Meanwhile, TWO separate FastAPI contracts exist outside Spring Boot:
  (B) D:\AgroAI-Model-Testing\backend\app.py  ──►  POST /predict (multipart file + selected_crop, NO auth)
  (C) worktree ai-service/seven_model/app.py  ──►  POST /predict (multipart file + selected_crop, NO auth)
      Called directly from frontend only when VITE_ENABLE_SEVEN_MODEL_UI=true
```

---

## 2. Existing API Contracts (Side-by-Side)

| Dimension | Original FastAPI (`ai-service/app`) | Testing V3.1 (`AgroAI-Model-Testing/backend`) | Worktree Seven-Model (`seven_model/app.py`) |
|---|---|---|---|
| **Health endpoint** | `GET /health` + `GET /api/v1/inference/availability` | `GET /health` + `GET /model-info` | `GET /health` + `GET /models` |
| **Inference endpoint** | `POST /api/v1/inference/disease` | `POST /predict` | `POST /predict` |
| **Authentication** | **Mandatory** `X-AI-Service-Key` (`hmac.compare_digest`; `503` if unset, `401` if invalid) | **NONE** | **NONE** |
| **Request body** | Raw image bytes (`image/jpeg` or `image/png`) OR `multipart/form-data` field `file` | `multipart/form-data`: `file` (required) + `selected_crop` (`Rice` \| `Tomato` \| `auto`) | `multipart/form-data`: `file` (required) + `selected_crop` (optional, 16 crops + `AUTO`) |
| **Allowed formats** | **PNG, JPEG only** (magic-byte sniff + MIME match + `std(rgb) >= 2.0` blank check) | Any PIL-openable image (`Image.open().convert("RGB")`, no magic-byte check) | **PNG, JPEG, WebP** (magic-byte sniff) |
| **File-size limit** | `8 MiB` (`413`), min side `64 px`, max side `10,000 px`, max `40 MP` | **Unbounded** (no byte-size or pixel cap!) | `8 MiB`, min side `32 px`, max side `10,000 px` |
| **Resizing / EXIF** | `cv2.imdecode(IMREAD_COLOR)` + **aspect-ratio letterbox** `RGB(128,128,128)` → `224×224`, `float32 0–255` | `ImageOps.exif_transpose` + **direct stretch resize** → `224×224`, `float32 0–255` | `cv2.imdecode(IMREAD_COLOR)` + **direct stretch resize** → `224×224`, `float32 0–255` |
| **Confidence scale** | Dual: `confidence_score` (`0..1`) AND `confidence` (`0..100`) | Dual: `confidence` (`0..1`) AND `confidence_percent` (`0..100`) | Single: `confidence` (`0..1`) |
| **Rejection / unknown** | `status: "MODEL_UNAVAILABLE"` (no unknown gate) | HTTP `200`, `uncertainty_status: "uncertain"`, `predictions: []`, Bengali `warning` | HTTP `200`, `rejected: true`, `disease: null`, `top3: []`, `gate_unknown_prob`, Bengali `message` |
| **Crop mismatch** | Not supported (94-class flat) | HTTP `200`, `selected_crop_mismatch: true`, `predictions: []`, Bengali `warning` | HTTP `422` (`CropMismatchError`) |
| **Class naming** | 94-class `class_names.json` (e.g., `Rice__Blast`, `Rice__Brown_spot`) | 6-class V3.1 (`Rice__Rice_Blast`, `Rice__Brown_Spot`, `Tomato__Verticillium_Wilt`) | Canonical V3.1 labels with verified aliases in `class_mapping_service.py` |
| **Extra schema fields** | Strict `ConfigDict(extra="forbid")` (`InferenceResponse`) | Permissive dict (`mode`, `predictions[]`, `disclaimer_bn`, `thresholds`, `inference_time_ms`) | Pydantic `PredictionResponse` (`model_votes[]`, `diagnostic_votes[]`, `agreement_level`, `experimental_warning`) |
| **Timeouts** | Spring Boot: `5s` avail / `20s` inference / `110s` research; React: `35s` | No server timeout configured | React `sevenModelDiseaseService`: `10s` health / `30s` predict |
| **CORS** | `ALLOWED_BACKEND_ORIGINS` (default `:8080`, `:5173`) | `allow_origins=["*"]` + `allow_credentials=True` (**unsafe for prod**) | `ALLOWED_ORIGINS` (default `:5173`) |

---

## 3. Exact Incompatibilities Identified (10/10 Audit Points)

1. **Endpoint mismatch:** Spring Boot posts to `/api/v1/inference/disease` and checks `/api/v1/inference/availability`; both V3.1/seven-model apps serve `/predict` and `/health` only.
2. **Authentication mismatch:** Spring Boot mandates `X-AI-Service-Key` on every request; neither `/predict` service implements `require_backend_key()` (`hmac.compare_digest`).
3. **Request body mismatch:** `AiInferenceClient.inferDisease()` sends **raw image bytes** with `Content-Type: image/jpeg|png` — NOT `multipart/form-data`. Both `/predict` endpoints reject raw bytes with `422`.
4. **Strict response schema mismatch:** Spring Boot & `DiseaseAnalysisService` expect `InferenceResponse` (`status`, `predicted_class`, `confidence_score`, `confidence`, `diseaseName`, `isHealthy`, `topPredictions[]`, `is_mock: false`). Neither `/predict` service emits these field names, and `InferenceResponse` enforces `extra="forbid"`.
5. **Crop selection parameter missing in backend:** `monitoringService.analyzeDisease()` and Spring Boot `DiseaseAnalysisService.submit()` do **not** pass `selected_crop` / `cropType` to FastAPI.
6. **Crop mismatch semantics diverge:** Testing V3.1 returns HTTP **`200`** with `selected_crop_mismatch: true` and empty `predictions[]`; worktree `seven_model` returns HTTP **`422`**.
7. **Disease class-name drift:** `Rice__Blast` vs `Rice__Rice_Blast`, `Rice__Brown_spot` vs `Rice__Brown_Spot`, and `Tomato__Verticillium_Wilt` (present in V3.1, absent in flat-94 `v2_6` / 26-class `v2_5`).
8. **Error & Bengali warning localization:** Original `ai-service` returns structured JSON `{code, message}` in English; Testing V3.1 and `seven_model` return Bengali strings inside `warning` / `message` / `disclaimer_bn`.
9. **Input validation & security gaps in Testing V3.1:** Missing `8 MiB` byte limit, missing magic-byte sniffing, missing pixel cap, missing blank-image check (`std < 2.0`), and wildcard CORS with credentials.
10. **Preprocessing divergence:** Original 94-class service uses aspect-ratio **letterbox** (`RGB(128,128,128)`); V3.1 & `seven_model` use **direct resize** (`224×224`, `float32 0–255`). These must **never** be mixed per model.

---

## 4. Recommended Canonical API Contract (Additive, Zero Breaking Changes)

Keep `/api/v1/inference/disease` and `/api/v1/inference/availability` as the **single canonical internal contract** between Spring Boot and FastAPI, authenticated via `X-AI-Service-Key`:

- **Auth:** Mandatory `X-AI-Service-Key` (`hmac.compare_digest`). Fail closed (`503` if server key unset, `401` if invalid).
- **Input:** Accept **both** raw image bytes (`image/jpeg|png|webp` + optional `X-Selected-Crop` header) **and** `multipart/form-data` (`file` + optional `selected_crop` form field). Enforce `8 MiB` cap, magic-byte sniffing, pixel bounds, and `std >= 2.0` blank-image rejection.
- **Canonical Response (`InferenceResponse` v2 — strictly additive):**
  - Preserve **all existing v1 fields** (`status`, `model_name`, `model_version`, `predicted_class`, `confidence_score`, `confidence`, `diseaseName`, `isHealthy`, `topPredictions[]`, `alternatives[]`, `limitations[]`, `is_mock: false`).
  - Add optional v2 fields (default `null` / `false` for backward compatibility):
    - `status` expanded to include `"REJECTED"` and `"CROP_MISMATCH"` (HTTP `200` with empty predictions — never throw `422` for valid images that simply fail the leaf/crop gate).
    - `rejected: bool = false`, `rejection_stage: str | None = None`, `gate_unknown_prob: float | None = None`, `threshold: float | None = None`.
    - `selected_crop: str | None = None`, `model_identified_crop: str | None = None`, `crop_mismatch: bool = false`.
    - `message_bn: str | None = None`, `disclaimer_bn: str | None = None`, `experimental_warning: str | None = None`.
    - `model_votes: list[ModelVote] = []`, `agreement_level: str | None = None`, `latency_ms: float | None = None`.
- **Fallback rule:** If `v3_1` is unavailable for Rice/Tomato, return HTTP `503` — **never** silently fall back to weaker models.

---

## 5. Required Integration Changes (Planned Only — NOT Implemented)

1. **FastAPI (`seven_model` or unified `ai-service` adapter):**
   - Add `require_backend_key()` (`X-AI-Service-Key`) on `/api/v1/inference/*`.
   - Expose adapter route `POST /api/v1/inference/disease` & `GET /api/v1/inference/availability` returning canonical `InferenceResponse` v2.
   - Standardize crop mismatch to HTTP `200` (`status="CROP_MISMATCH"`, `crop_mismatch=true`, `topPredictions=[]`).
   - Keep `/predict` only as a deprecated local-testing alias behind an env flag (or remove wildcard CORS).
2. **Spring Boot (`DiseaseAnalysisService` & `AiInferenceClient`):**
   - Pass optional field `cropType` as `X-Selected-Crop` header on raw-bytes POST (keeps `inferDisease(byte[], String)` overload untouched).
   - Map `REJECTED` / `CROP_MISMATCH` statuses into persisted `ai_analysis_results` without fabricating disease labels.
3. **Frontend (after backend adapter is live):**
   - Keep protected fetchers untouched; read optional additive response fields (`rejected`, `crop_mismatch`, `message_bn`, `model_votes`) inside UI components behind feature flag.

---

## 6. Protected Files That Must NOT Be Modified

- **Frontend protected fetchers:** `apiClient.ts`, `monitoringService.ts`, `farmService.ts`, `fieldService.ts`, `farmAiInsights.ts`, `applicationService.ts`, `assignmentService.ts`, `jobService.ts`, `notificationService.ts`, `paymentService.ts`, `reviewService.ts`, `userService.ts`, `firebase.ts`.
- **Original repository:** Everything under `D:\agro-ai-java-project` until explicitly authorized.
- **Model binaries & metadata:** All `.tflite`, `class_names.json`, and `metadata.json` files (strictly read-only).

---

## 7. Backward Compatibility Risks

- **Strict `extra="forbid"`** on original `InferenceResponse` means older FastAPI clients fail if unexpected keys are emitted without updating the Pydantic schema.
- **Existing Spring Boot callers** expecting `status == "COMPLETED"` must explicitly handle `"REJECTED"` and `"CROP_MISMATCH"` so rejected leaves are never rendered as errors or healthy predictions.
- **WebP uploads:** Frontend `validateCropImageFile()` currently restricts original uploads to PNG/JPEG only; keep PNG/JPEG parity unless frontend validation is intentionally widened.

---

## 8. Testing Strategy (When Authorized)

1. **Contract unit tests:** Verify `X-AI-Service-Key` enforcement (`401`/`503`), raw-bytes + multipart acceptance, `8 MiB` (`413`), invalid MIME (`422`), blank image (`422`), `COMPLETED`/`REJECTED`/`CROP_MISMATCH` JSON shapes.
2. **Spring Boot MockRestServiceServer tests:** Verify `AiInferenceClient` sends `X-AI-Service-Key` + `X-Selected-Crop` and deserializes all additive fields safely.
3. **End-to-end smoke tests:** React → Spring Boot → FastAPI adapter using labeled Rice/Tomato/non-leaf/mismatch images.
4. **Regression check:** Verify flag-OFF behavior remains 100% identical to original 94-class workflow.

---

## 9. Deployment Considerations

- **Never expose FastAPI publicly without `X-AI-Service-Key`** (and remove `allow_origins=["*"]` with `allow_credentials=True` from `D:\AgroAI-Model-Testing\backend\app.py`).
- Keep Spring Boot → FastAPI communication on internal private networking where possible; keep `AGROAI_AI_SERVICE_BASE_URL` and `AGROAI_AI_SERVICE_KEY` out of all `VITE_*` frontend variables.
- Memory sizing: loading `v3_1` + `v2_6` + `v2_5` (~50 MB total weights) plus XNNPACK runtime requires comfortable RAM headroom per worker container.
