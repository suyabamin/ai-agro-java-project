# AgroAI — Disease Detection Optimization Report

**Date:** 2026-11-30  
**Starting Commit:** `334cbb6`  
**Ending Code Commit:** `4717424`  
**Model Retained:** `crop_disease_model.tflite` (`16,523,924` bytes, `float32`, EfficientNetB0-based, 94 classes)

---

## 1. Executive Decisions

| Area | Decision | Justification |
|---|---|---|
| **Production Backend Optimization** | **KEEP (`num_threads=4`, `self._lock` preserved)** | Reduces sequential `predict()` mean `82.17 ms → 63.69 ms` (`-22.5%`) and boosts 4-worker concurrent throughput `16.98 → 29.32 req/s` (`+72.7%`) with zero memory increase (`100.2 MB` vs `101.3 MB`). |
| **Bounded Interpreter Pool** | **REVERT / NOT ADOPTED** | 2-interpreter pool consumed `+49.2 MB` extra Working Set (`149.4 MB`) while achieving lower 4-worker throughput (`27.09 req/s`) than single interpreter with `num_threads=4` (`29.32 req/s`). |
| **Preprocessing Consolidation** | **REVERT / NOT ADOPTED** | `decode_and_preprocess()` in `image_preprocessing.py` is actively tested by `test_inference.py` and `tools/benchmark_m6.py`. Letterbox vs bilinear resize cannot be altered safely without the original training pipeline/dataset. |
| **Mobile Quantization (Dynamic-Range / Full INT8)** | **BLOCKED** | No representative labeled plant leaf calibration/evaluation dataset exists in the workspace; promoting quantized models without macro-F1/per-class recall verification is unsafe. |
| **OOD / Confidence Gate** | **BLOCKED (Proposal Only)** | No independent leaf + non-leaf dataset is available to calibrate an OOD threshold; existing `COMPLETED` contract, top-3 predictions, and `DISEASE_LIMITATIONS` are preserved. |
| **Existing Model Retention** | **RETAIN** | `crop_disease_model.tflite` remains fast, deterministic, memory-lean, and 100% compatible with Spring Boot and React. |

---

## 2. Experiment Log

### Experiment 1 — XNNPACK `num_threads` Tuning (`1` vs `2` vs `4`)
- **Baseline:** `tflite.Interpreter(model_path=str(self.model_path))` (default `num_threads=1`), `self._lock` serialized. Sequential `predict()` mean `82.17 ms` (`12.17 req/s`), 4-worker concurrent `222.07 ms` (`16.98 req/s`), WS `101.3 MB`.
- **Exact Change:** Added `TFLITE_NUM_THREADS` (`AGROAI_TFLITE_NUM_THREADS`, default `4`) in `ai-service/app/core/config.py` and passed `num_threads=max(1, settings.TFLITE_NUM_THREADS)` in `ai-service/app/services/disease_detection_service.py`.
- **Test Command:** `$env:PYTHONPATH="d:\agro-ai-java-project\ai-service"; .\.venv\Scripts\python.exe phase2_benchmark.py` and `.venv\Scripts\python.exe -m pytest -v`.
- **Measured Result:** `num_threads=4` achieved `63.69 ms` sequential mean (`15.70 req/s`), `131.65 ms` concurrent 4w mean (`29.32 req/s`), WS `100.2 MB`. Post-change default `DiseaseDetectionService()` verified at `72.19 ms` sequential mean and `20.69 req/s` concurrent 4w; `65/65` pytest tests passed.
- **Regression Status:** **PASS** (zero accuracy/output drift, zero lock removal).
- **Decision:** **KEEP** (`2921b62`, `aec5624`).

### Experiment 2 — Bounded TFLite Interpreter Pool (`pool_size=2, threads=1`)
- **Baseline:** Single serialized interpreter (`num_threads=1`: `16.98 req/s`, WS `101.3 MB`).
- **Exact Change:** Tested 2-interpreter round-robin pool with per-interpreter locks in `phase2_benchmark.py`.
- **Measured Result:** `27.09 req/s` concurrent 4w, WS `149.4 MB` (`+49.2 MB` higher than `num_threads=4`), Private `328.5 MB`.
- **Regression Status:** Inferior efficiency vs `num_threads=4`.
- **Decision:** **REVERT / DO NOT ADOPT**.

### Experiment 3 — Preprocessing & `decode_and_preprocess()` Audit
- **Baseline:** `inference.py` sniffs PNG/JPEG before `predict()`, which calls `preprocess_leaf_image()` (letterbox `224×224` `RGB(128,128,128)` `float32`).
- **Exact Change:** Inspected all callers (`test_inference.py`, `tools/benchmark_m6.py`); inspected `conversion_report.json` bilinear note vs letterbox.
- **Measured Result:** `decode_and_preprocess()` is actively tested; `_sniff_format()` duplication is `<0.005 ms`. Letterbox vs bilinear cannot be resolved without training script/dataset.
- **Decision:** **KEEP EXISTING** (no unverified preprocessing change promoted).

### Experiment 4 — 94-Class Mapping & Concurrency Regression Tests
- **Baseline:** Existing tests checked a subset of healthy classes and single-threaded inference.
- **Exact Change:** Added `test_all_94_class_mappings_and_healthy_partition` and `test_concurrent_predict_is_thread_safe_and_deterministic` to `ai-service/tests/test_disease_detection.py`.
- **Test Command:** `.venv\Scripts\python.exe -m pytest -v`.
- **Measured Result:** **65/65 PASS** (all 94 indices `0..93`, 16 healthy / 78 diseased classes, and 16 concurrent `predict()` calls deterministic).
- **Decision:** **KEEP** (`4717424`).

### Experiment 5 — Mobile Quantization (Dynamic-Range / Full INT8) & Independent Evaluation
- **Baseline:** `crop_disease_model.tflite` (`15.76 MB` FP32); `conversion_report.json` notes FP16 (`8.33 MB`) exists only with synthetic probe parity.
- **Measured Result:** No plant disease calibration/validation dataset exists in the repository.
- **Decision:** **BLOCKED** (requires labeled dataset + calibration images).

---

## 3. Commits Created (1 File Per Commit)

1. `2921b62` — `add configurable tflite num threads setting defaulting to 4` (`ai-service/app/core/config.py`)
2. `aec5624` — `pass configured tflite num threads to disease interpreter` (`ai-service/app/services/disease_detection_service.py`)
3. `4717424` — `add 94 class mapping and concurrent predict regression tests` (`ai-service/tests/test_disease_detection.py`)
