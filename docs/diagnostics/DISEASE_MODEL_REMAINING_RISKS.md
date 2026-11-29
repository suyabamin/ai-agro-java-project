# AgroAI — Disease Detection Remaining Risks

**Date:** 2026-11-30

---

## 1. Risks Requiring a Labeled Dataset (Blocked)

| Risk | Severity | Details & Required Evidence |
|---|---|---|
| **Unverified Real-World Accuracy & Per-Class Metrics** | **High** | Overall accuracy, macro F1, per-class precision/recall/F1, and confusion matrix cannot be measured because no labeled plant disease dataset exists in the repository. |
| **Potential Train/Serve Resize Skew** | **Medium** | `conversion_report.json` states `"application_resize": "EXIF orientation, then bilinear resize to 224x224"`, while runtime uses `RGB(128,128,128)` letterbox padding. Resolving this requires the original training script or a labeled validation set. |
| **No Calibrated OOD / Non-Leaf Rejection** | **Medium** | Softmax forces non-leaf images into one of the 94 classes (e.g., `china.jpg` scored `20.8%` `COMPLETED`). An entropy or confidence gate was **not** enabled because threshold calibration requires an independent leaf + OOD evaluation set. |
| **Mobile Quantization (Dynamic-Range / INT8) Blocked** | **Medium** | Neither dynamic-range nor full-integer INT8 TFLite quantization can be safely promoted without representative calibration images and macro-F1 regression checks. |

---

## 2. Minor Code & Label Observations (Non-Blocking)

| Observation | Details |
|---|---|
| **8 Class Label Naming Anomalies** | Indices `7, 8, 18, 19, 24, 30, 31, 32` contain double underscores, trailing period, spaces, or source typos (`Styler_end_root`, `Cescospora`). Preserved in `class_names.json` to avoid breaking persisted records and research queries. |
| **Validation Duplication (`<0.005 ms`)** | `inference.py` and `preprocess_leaf_image()` both call `_sniff_format()` and check byte/MIME limits; kept for standalone unit-test compatibility of `preprocess_leaf_image()`. |
| **Single-Interpreter Lock Serialization** | `self._lock` serializes concurrent `invoke()` calls (`29.32 req/s` max at `num_threads=4`), which is safe and memory-lean for current workloads; revisit only if sustained concurrency exceeds ~25 req/s. |
