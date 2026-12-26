# AgroAI Seven-Model FastAPI Deployment Guide

## Runtime & Start Command
- **Python:** 3.12+
- **Dependencies:** `ai-service/requirements.txt` (includes `ai-edge-litert==2.4.0`, `fastapi==0.115.6`, `uvicorn[standard]==0.34.0`, `opencv-python-headless`, `numpy`)
- **Start Command:**
  ```bash
  uvicorn seven_model.app:app --host 0.0.0.0 --port $PORT
  ```
- **Health Check:** `GET /health`

## Environment Variables
- `AGROAI_MODELS_BASE_DIR` — directory containing the 7 trained model folders
- `ALLOWED_ORIGINS` — comma-separated frontend origins
- `AGROAI_ENABLE_MODEL_V3_1` (default `true` — primary gate)
- `AGROAI_ENABLE_MODEL_V2_6` (default `true` — non-Rice/Tomato + supporting)
- `AGROAI_ENABLE_MODEL_V2_5` (default `true` — optional supporting)
- `AGROAI_ENABLE_MODEL_V2_9` (default `false` — diagnostic only)
- `AGROAI_ENABLE_MODEL_V3_0` (default `false` — diagnostic only)
- `AGROAI_ENABLE_MODEL_V2_8` (default `false` — diagnostic only, no gate)
- `AGROAI_ENABLE_MODEL_V2_7_A` (default `false` — diagnostic only)

## Reduced-Memory Hosting Profile
Keep `V3.1=true`, `V2.6=true`, `V2.5=false` (optional), and all 4 diagnostic models `false`. Each float32 TFLite model file is ~16.1–16.8 MB on disk (~49.6 MB total for V3.1 + V2.6 + V2.5). Measure actual RSS under your host's container limits before choosing a tier.

## Frontend Feature Flag
- `VITE_DISEASE_API_BASE_URL` — hosted seven-model FastAPI base URL (leave unset to stay on legacy Spring Boot workflow)
- `VITE_ENABLE_SEVEN_MODEL_UI=true` — opt-in flag to expose `SevenModelDiseasePanel`
