# AgroAI Website — Complete Read-Only Project Health Audit

**Date:** 2026-12-25  
**Mode:** Strictly Read-Only Audit (zero source modifications, zero installs, zero deployments, zero commits/pushes)  
**Projects Audited:**
1. Original website: `D:\agro-ai-java-project` (`main` @ `5299ac79e883975c886fd8739e48ed09cbcecf5f`)
2. Model integration/testing project: `D:\AgroAI-Model-Testing` (not a Git repository)
3. Separate integration worktree: `D:\agro-ai-java-project-model-integration` (`feature/agroai-seven-model-integration` @ `5299ac79e883975c886fd8739e48ed09cbcecf5f`)

---

## Executive Summary Table

| Area | Status | Evidence Basis |
|---|---|---|
| Git safety & original repo preservation | **PASS** | Live `git status` / `git rev-parse` |
| Original Frontend TypeScript check (`tsc --noEmit`) | **PASS** | Live command execution (exit `0`) |
| Original Frontend Vite & Vercel config | **PASS** | Static inspection (`vite.config.ts`, `vercel.json`) |
| Original Frontend live production build (`D:\agro-ai-java-project`) | **NOT VERIFIED** | Skipped write to `dist/` to keep original repo untouched (worktree built `PASS` previously) |
| Spring Boot Backend config & CORS | **PASS** | Static inspection (`application.yml`, `application-prod.yml`) |
| Spring Boot Backend live startup / Firebase connectivity | **NOT VERIFIED / BLOCKED** | No port `8080` listener active; `backend/.env` missing |
| Original FastAPI AI Service (`D:\agro-ai-java-project\ai-service`) | **WARNING** | Static inspection (`main.py`, `inference.py`, `config.py`); model file present (`16.5 MB`), `.env` present with `AGROAI_AI_SERVICE_KEY`; live process not running on `:8000` |
| Testing FastAPI V3.1 (`D:\AgroAI-Model-Testing\backend\app.py`) | **PASS (with findings)** | Live `TestClient` execution against real `model_float32.tflite` (`16,797,796` B) |
| Worktree Seven-Model FastAPI (`ai-service/seven_model/`) | **PASS (with known OOD caveat)** | Verified earlier: `12/12` pytest passed; `aerial-crop-field.jpg` false-accept documented |
| Frontend → Spring Boot live communication | **NOT VERIFIED** | Ports `5173`, `8080`, `8000`, `8001` are currently offline |
| Spring Boot → FastAPI live communication | **NOT VERIFIED** | `AiInferenceClient.java` wired to `/api/v1/inference/disease` with `X-AI-Service-Key`; live call not executed |
| Deployment (Live URLs / Backend & AI hosts) | **NOT VERIFIED / WARNING** | `frontend/vercel.json` + Dockerfiles exist; no `netlify.toml`, `render.yaml`, or `railway.json` found; live hosting not verified |

---

## 1. Git Safety Audit

- **Original repository (`D:\agro-ai-java-project`):** **PASS** (untouched by this audit)
  - Branch: `main`, HEAD: `5299ac79e883975c886fd8739e48ed09cbcecf5f`.
  - Contains **50 modified tracked files** (`+1,173 / -391` lines) plus untracked reports, Asset Supply/Cost/Audit backend modules, `ai-service/models/disease_detection/`, etc. — all pre-existing user changes preserved intact.
- **Model testing project (`D:\AgroAI-Model-Testing`):** **PASS** (read-only)
  - Not a Git repository. Contains `backend/`, `agroai-v3_1-backend/`, `frontend/`, `agroai-all-94-class-test-images/`, `test_images/`, `reports/`, `v2_6_extracted/`.
- **Integration worktree (`D:\agro-ai-java-project-model-integration`):** **PASS** (isolated)
  - Branch: `feature/agroai-seven-model-integration`, HEAD: `5299ac79e883975c886fd8739e48ed09cbcecf5f`.
  - Tracked edits limited to `AIAnalysisDashboardPage.tsx` (`+4/-0`) and `CrossFieldHistoryIsolation.test.tsx` (`+1/-1`).
- **Active listening ports (`5173`, `8080`, `8000`, `8001`):** None currently running.

---

## 2. Frontend Audit (`D:\agro-ai-java-project\frontend`)

- **React/Vite configuration (`vite.config.ts`):** **PASS** (static inspection)
  - Dev server on port `5173` with `/api` proxy → `http://localhost:8080`.
  - Code-splitting configured (`vendor-firebase`, `vendor-react`, `vendor-utils`).
- **TypeScript check (`pnpm exec tsc --noEmit`):** **PASS** (actual execution, exit `0`, zero errors).
- **API endpoint configuration (`apiClient.ts`):** **PASS** (static inspection)
  - Uses `VITE_API_BASE_URL` (defaults to `http://localhost:8080/api/v1` in DEV, `""` in PROD so missing env fails honestly rather than calling localhost).
  - Attaches Firebase Bearer token, single-retry on `401`, no retry on `403`.
- **Environment files (`frontend/.env.local`):** **PASS** (actual presence check — secret values NOT printed)
  - Exists with keys: `VITE_API_BASE_URL`, `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_MEASUREMENT_ID`.
  - `frontend/.env` and `frontend/.env.production`: **MISSING** (production deployments must inject these in host env vars).
- **Incomplete/flag-gated integration:** **WARNING**
  - In `D:\agro-ai-java-project` (`main`), the seven-model UI (`SevenModelDiseasePanel.tsx`) is **not** present (exists only in the isolated worktree behind `VITE_ENABLE_SEVEN_MODEL_UI=true`).

---

## 3. Spring Boot Backend Audit (`D:\agro-ai-java-project\backend`)

- **Configuration & profiles (`application.yml`, `application-prod.yml`):** **PASS** (static inspection)
  - Port `8080`, Java 21 virtual threads enabled (`spring.threads.virtual.enabled: true`), graceful shutdown, multipart max `9MB`/`10MB`.
  - Production profile enforces `allow-mock-tokens: false`, `AGROAI_ALLOWED_ORIGINS`, `GOOGLE_APPLICATION_CREDENTIALS`, `FIREBASE_PROJECT_ID`, `AGROAI_AI_SERVICE_BASE_URL`, `AGROAI_AI_SERVICE_KEY`, `AGROAI_STORAGE_PROVIDER` (default `none` → safe `503`).
- **CORS configuration:** **PASS** (static inspection)
  - Dev origins: `http://localhost:5173`, `http://127.0.0.1:5173`, `http://localhost:3000`, `http://127.0.0.1:3000`.
  - Prod origins: `${AGROAI_ALLOWED_ORIGINS}` (explicitly required).
- **Environment files:** **WARNING / BLOCKED**
  - `backend/.env`: **MISSING** (runtime credentials like `GOOGLE_APPLICATION_CREDENTIALS`, `FIREBASE_PROJECT_ID`, `AGROAI_AI_SERVICE_KEY` must be supplied via shell/host environment).
- **Live startup & Firestore connectivity:** **NOT VERIFIED**
  - No Spring Boot process is currently listening on port `8080`.

---

## 4. FastAPI AI Service Audits

### 4A. Original AI Service (`D:\agro-ai-java-project\ai-service`)
- **Model file availability:** **PASS** (actual file check)
  - `app/models/disease/crop_disease_model.tflite` (`16,523,924` B), `class_names.json` (`2,849` B), `conversion_report.json` (`3,317` B) are all present.
  - Tabular models present in `models/` (`crop_recommendation_model.joblib`, `field_status_model.joblib`, `water_need_model.joblib`, etc.).
  - All 7 newer disease-detection model packages exist under `models/disease_detection/`.
- **Environment file (`ai-service/.env`):** **PASS** (presence check — values NOT printed)
  - Exists with keys: `AGROAI_AI_SERVICE_KEY`, `APP_ENV`.
- **Auth & API contract (`app/api/v1/endpoints/inference.py`):** **PASS** (static inspection)
  - `GET /api/v1/inference/availability` and `POST /api/v1/inference/disease` protected by `hmac.compare_digest` on `X-AI-Service-Key`.
  - Root `GET /health` exposed for container orchestration.
- **Live server check:** **NOT VERIFIED** (port `8000` is not currently running).

### 4B. Model-Testing V3.1 Backend (`D:\AgroAI-Model-Testing\backend\app.py`) — Live Tested
Executed safely in-process using `D:\AgroAI-Model-Testing\backend\.venv\Scripts\python.exe` + `TestClient`:

| Check | Status | Actual Output |
|---|---|---|
| Model loading (`model_float32.tflite`, `16,797,796` B) | **PASS** | Loaded via `ai_edge_litert` (CPU XNNPACK delegate), `metadata.json` & `class_names.json` matched |
| `GET /health` | **PASS** (`200`) | `status: "ok"`, `model_loaded: true`, `loaded_class_count: 6`, `threshold: 0.26049057063460507`, `preprocessing: "RGB 224x224 float32 0-255, no /255"` |
| `GET /model-info` | **PASS** (`200`) | `architecture: "hierarchical_gate_crop_disease"`, `supported_crops: ["Rice", "Tomato", "Unknown"]` |
| `POST /predict` invalid bytes (`bad.txt`) | **PASS** (`400`) | `{"detail": "Invalid image file"}` |
| `POST /predict` invalid `selected_crop=Wheat` | **PASS** (`400`) | `Invalid selected_crop value: 'Wheat'. Must be one of: ['Rice', 'Tomato', 'auto']` |
| `POST /predict` non-leaf UI screenshot (`auto`) | **PASS** (`200`) | `uncertainty_status: "uncertain"`, `predictions: []`, `inference_time_ms: 61.41` |
| `POST /predict` Rice image (`selected_crop=Rice`) | **WARNING** (`200`) | Accepted (`crop_mismatch: false`, `uncertainty_status: "high_confidence"`), **but** misclassified `Rice__Blast.jpg` as `Rice__Brown_Spot` (`conf=1.0`) |
| `POST /predict` Rice image (`selected_crop=Tomato`) | **PASS** (`200`) | `crop_mismatch: true`, `uncertainty_status: "uncertain"`, `predictions: []`, Bengali mismatch warning returned |
| `POST /predict` Tomato image (`selected_crop=Tomato`) | **WARNING** (`200`) | Accepted (`crop_mismatch: false`), **but** misclassified `Tomato__Bacterial_Spot.jpg` (unsupported class in V3.1) as `Tomato__Septoria_Leaf_Spot` (`conf=0.9996`) |
| `POST /predict` Tomato image (`selected_crop=Rice`) | **PASS** (`200`) | `crop_mismatch: true`, `uncertainty_status: "uncertain"`, `predictions: []`, Bengali mismatch warning returned |
| CORS configuration in `app.py` | **WARNING** | `allow_origins=["*"]` with `allow_credentials=True` (local testing only — must restrict for production) |
| Image preprocessing & EXIF | **PASS** | Uses `ImageOps.exif_transpose(image).convert("RGB").resize((224, 224))`, `float32` `0–255` (no `/255`) |

> **Important Finding:** On `Tomato__Bacterial_Spot.jpg` (a disease class NOT among V3.1's 3 supported Tomato classes), V3.1 still accepted the image and predicted `Tomato__Septoria_Leaf_Spot` at `99.96%` confidence. Also note `D:\AgroAI-Model-Testing\backend\app.py` uses a **different response schema** (`predictions[]`, `uncertainty_status`, `selected_crop_mismatch`) than `D:\agro-ai-java-project\ai-service` (`InferenceResponse`) and `D:\agro-ai-java-project-model-integration\ai-service\seven_model` (`PredictionResponse`).

### 4C. Separate Worktree Seven-Model Service (`D:\agro-ai-java-project-model-integration\ai-service\seven_model`)
- **Status:** **PASS (with documented OOD gap)** — Previously verified `12/12` pytest passing, `v3_1`/`v2_6`/`v2_5` loaded read-only, diagnostic models disabled, `503` fail-closed when `v3_1` disabled. Known limitation: `aerial-crop-field.jpg` false acceptance (`Tomato__Healthy`, `0.9937`).

---

## 5. Integration Audit

- **Frontend → Spring Boot (`apiClient.ts`):** **PASS** (static code inspection); **NOT VERIFIED** live (servers offline).
- **Spring Boot → Original FastAPI (`AiInferenceClient.java`):** **PASS** (static code inspection); **NOT VERIFIED** live.
  - Calls `${agroai.ai-service.base-url}/api/v1/inference/disease` with header `X-AI-Service-Key`.
  - Timeout configuration: `5s` availability, `20s` inference, `110s` research, `15s` availability cache.
  - **Contract Mismatch Warning:** Spring Boot's `AiInferenceClient` expects the original `ai-service` contract (`/api/v1/inference/disease` + `X-AI-Service-Key`), NOT `D:\AgroAI-Model-Testing\backend\app.py` (`/predict`, no auth key) and NOT `seven_model/app.py` (`/predict`, no auth key). Connecting either newer FastAPI service directly to Spring Boot requires an explicit adapter or endpoint/contract alignment.

---

## 6. Deployment Readiness Audit

| Component | Config Present | Live Status | Finding |
|---|---|---|---|
| Frontend (Vercel) | `frontend/vercel.json` (**PASS**) | **NOT VERIFIED** | SPA rewrite + immutable `/assets/*` caching + `no-cache` on `index.html` configured |
| Frontend (Netlify) | `netlify.toml`: **MISSING** | **NOT VERIFIED** | No repo-level `netlify.toml` found |
| Spring Boot Backend | `backend/Dockerfile` (**PASS**) | **NOT VERIFIED** | No `render.yaml` or `railway.json` found |
| FastAPI AI Service | `ai-service/Dockerfile` (**PASS**) | **NOT VERIFIED** | No `render.yaml` or `railway.json` found |
| Live production URLs | Not verified | **NOT VERIFIED** | No live HTTP checks executed in this read-only local audit |

---

## 7. Prioritized Recommendations (No Changes Made)

1. **Unify FastAPI response & auth contracts** before connecting V3.1 / seven-model services to Spring Boot (`X-AI-Service-Key` + `/api/v1/inference/disease`).
2. **Restrict CORS** (`allow_origins`) in `D:\AgroAI-Model-Testing\backend\app.py` before any non-local hosting.
3. **Track unsupported-disease confidence calibration:** V3.1 predicted `Tomato__Septoria_Leaf_Spot` (`0.9996`) on an out-of-taxonomy `Tomato__Bacterial_Spot` image and misclassified `Rice__Blast.jpg` as `Rice__Brown_Spot` (`1.0`). Run a proper labeled evaluation before switching V3.1 into production.
4. **Complete Stage-0 dataset acquisition** (aerial/wide canopy rejection) and **add missing deployment env vars** (`backend/.env` for local runs; host env vars for prod).
