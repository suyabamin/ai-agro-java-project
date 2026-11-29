# AgroAI — Disease Detection Compatibility Report

**Date:** 2026-11-30  
**Scope:** End-to-end compatibility across `crop_disease_model.tflite`, FastAPI `ai-service`, Spring Boot `backend`, and React `frontend`.

---

## 1. Tensor & Preprocessing Contract Compatibility

| Contract Item | Verified Value | Status |
|---|---|---|
| Input shape & dtype | `[1, 224, 224, 3]`, `float32` | **COMPATIBLE** |
| Input color & range | RGB, `[0, 255]` (`1/255` + ImageNet norm embedded in model) | **COMPATIBLE** |
| Output shape & dtype | `[1, 94]`, `float32` softmax summing to `1.0 ± 0.02` | **COMPATIBLE** |
| Preprocessing version | `letterbox-224-rgb128-f32-0-255-v1` | **COMPATIBLE** (preserved unchanged) |
| Class indices & labels | `0..93` contiguous in `class_names.json` (`16` healthy, `78` diseased) | **COMPATIBLE** (verified by `test_all_94_class_mappings_and_healthy_partition`) |

---

## 2. Service & UI API Compatibility

| Layer | File | Verified Compatibility |
|---|---|---|
| **FastAPI Schemas** | `ai-service/app/schemas/inference.py` | `InferenceResponse` (`status`, `predicted_class`, `confidence_score`, `confidence`, `isHealthy`, `topPredictions`, `alternatives`, `limitations`, `is_mock=False`) unchanged. |
| **FastAPI Endpoint** | `ai-service/app/api/v1/endpoints/inference.py` | `POST /api/v1/inference/disease` and `GET /api/v1/inference/availability` unchanged; `anyio.to_thread.run_sync` offload preserved. |
| **Spring Boot Service** | `backend/src/main/java/com/agroai/service/DiseaseAnalysisService.java` | Validations for `COMPLETED` / `MODEL_UNAVAILABLE`, `is_mock=false`, confidence bounds, and async research trigger remain 100% compatible. |
| **React Frontend** | `frontend/src/components/monitoring/DiseaseDetectionCard.tsx` | `formatDiseaseLabel()` cleanly collapses `__` underscores; `topPredictions` (top 3), `isHealthy`, and `MODEL_UNAVAILABLE` rendering unchanged. |
| **Legacy Helper** | `ai-service/app/core/image_preprocessing.py` | `decode_and_preprocess()` retained for `test_inference.py` and `tools/benchmark_m6.py` compatibility. |

---

## 3. Regression Test Results

- **AI Service (`pytest -v`):** **65/65 PASS** (includes `test_all_94_class_mappings_and_healthy_partition` and `test_concurrent_predict_is_thread_safe_and_deterministic`).
