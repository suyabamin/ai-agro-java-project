# Milestone C — FastAPI & AI Model Stability Report

**Date:** 2026-11-29  
**Commits:** `68f4810`, `2d7c398`, `6233aef`, `0796b99`, `e6f351e`, `83e4782`

---

## 1. Research Endpoint Isolation
- **`ai-service/app/api/v1/endpoints/research.py`** (`0796b99`):
  - Converted synchronous `def research_disease` to `async def research_disease` running `run_disease_research` in a dedicated bounded `ThreadPoolExecutor(max_workers=RESEARCH_MAX_CONCURRENT_JOBS=2, thread_name_prefix="agroai-research")`.
  - Added concurrency admission guard (`_active_research_count >= max_jobs` -> HTTP 503 `RESEARCH_BUSY`) so concurrent research requests cannot saturate the general `anyio` worker pool or duplicate Chrome processes.
  - Enforced `asyncio.wait_for(..., timeout=RESEARCH_OVERALL_DEADLINE_SEC=60.0)` returning a structured `FAILED` response (`RESEARCH_DEADLINE_EXCEEDED`) if the overall deadline expires.

## 2. Model Lifecycle & Concurrency
- **`ai-service/app/core/tabular_model.py`** (`2d7c398`):
  - Added `threading.Lock()` double-checked locking around `_tabular_bundle` initialization so concurrent startup requests never load joblib models twice.
- **`ai-service/app/api/v1/endpoints/inference.py`** (`6233aef`):
  - Offloaded CPU-bound `service.predict(image_bytes, actual_type)` to `anyio.to_thread.run_sync(...)` so TFLite inference does not block the FastAPI asyncio event loop.
- **`ai-service/app/main.py`** (`e6f351e`):
  - Added FastAPI `lifespan` context manager to warm up `get_disease_service()` and `get_tabular_models()` once at startup (eliminating the 2.75s cold-start penalty on first tabular request) and shut down the dedicated research executor cleanly on exit.

## 3. Service Health & Diagnostics
- **`ai-service/app/api/v1/endpoints/health.py`** (`83e4782`):
  - Extended `/api/v1/health/diagnostics` metadata with `tabular_model_available`, `research_active_jobs`, and `research_max_concurrent_jobs` while preserving truthful `MODEL_UNAVAILABLE` reporting.

## 4. Verification
- `.\.venv\Scripts\python.exe -m pytest -q`: **61 passed** in 7.18s.
