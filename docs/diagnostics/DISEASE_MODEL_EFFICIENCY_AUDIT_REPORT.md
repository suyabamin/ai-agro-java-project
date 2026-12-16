# AgroAI — Image Disease Detection Model Efficiency Audit Report

**Audit Date:** 2026-11-30  
**Scope:** Read-only technical audit of the 94-class plant disease detection model (`crop_disease_model.tflite`) and its end-to-end inference pipeline.  
**Constraints Respected:** Zero modifications to application code, model artifacts, datasets, configuration, `MEMORY.md`, or Git history.

---

## 1. Current Model Architecture & Preprocessing Contract

### 1.1 Model Artifact & Tensor Specification
Verified directly from [crop_disease_model.tflite](file:///d:/agro-ai-java-project/ai-service/app/models/disease/crop_disease_model.tflite), [conversion_report.json](file:///d:/agro-ai-java-project/ai-service/app/models/disease/conversion_report.json), and `ai_edge_litert.interpreter.Interpreter` introspection:
- **Model Identifier / Version:** `crop_disease_model` / `su-0.1-tflite` (converted from `crop_disease_model.keras` via TensorFlow `2.20.0`)
- **Backbone / Embedded Normalization:** EfficientNetB0-based classifier (`normalization_1` layer embedded in TFLite graph: rescaling `1/255`, ImageNet mean `[0.485, 0.456, 0.406]`, variance `[0.229, 0.224, 0.225]`)
- **Artifact Size:** `16,523,924` bytes (`15.76 MB`), `float32` quantization (`485` tensors total: `426` `float32`, `59` `int32`)
- **Input Tensor:** `serving_default_input_layer_2:0`, shape `[1, 224, 224, 3]`, dtype `float32`, pixel range `[0, 255]` RGB
- **Output Tensor:** `StatefulPartitionedCall_1:0`, shape `[1, 94]`, dtype `float32`, 94-way softmax probabilities summing to `1.0` (`±0.02` tolerance enforced in [disease_detection_service.py](file:///d:/agro-ai-java-project/ai-service/app/services/disease_detection_service.py#L218))
- **Runtime Delegate:** `ai_edge_litert` with **XNNPACK CPU delegate enabled by default** (`num_threads` unset → defaults to `1` thread)

### 1.2 End-to-End Pipeline & API Contract
1. **Frontend** ([DiseaseDetectionCard.tsx](file:///d:/agro-ai-java-project/frontend/src/components/monitoring/DiseaseDetectionCard.tsx)): Consumes `status` (`COMPLETED` / `MODEL_UNAVAILABLE` / `FAILED`), `diseaseName` / `predictedClass`, `confidence` / `confidenceScore`, `isHealthy`, `topPredictions` (top 3), and `modelVersion`.
2. **Spring Boot Backend** ([DiseaseAnalysisService.java](file:///d:/agro-ai-java-project/backend/src/main/java/com/agroai/service/DiseaseAnalysisService.java)): Validates `status`, rejects contradictory unavailable or `is_mock=true` payloads, persists `ai_analysis_results`, and triggers async disease research when `COMPLETED`.
3. **FastAPI Endpoint** ([inference.py](file:///d:/agro-ai-java-project/ai-service/app/api/v1/endpoints/inference.py)): Accepts multipart `file` or raw image stream, sniffs PNG/JPEG magic bytes, checks `MAX_IMAGE_BYTES` and MIME match, and offloads `service.predict(...)` to a worker thread via `anyio.to_thread.run_sync`.
4. **Preprocessing Contract** (`PREPROCESSING_VERSION = "letterbox-224-rgb128-f32-0-255-v1"` in [disease_detection_service.py](file:///d:/agro-ai-java-project/ai-service/app/services/disease_detection_service.py#L37-L83)):
   - Magic-byte sniff (`PNG` / `JPEG` only) & MIME validation
   - `cv2.imdecode(encoded, cv2.IMREAD_COLOR)` (applies EXIF orientation)
   - Dimension bounds check (`MIN_IMAGE_SIDE`, `MAX_IMAGE_SIDE`, `MAX_IMAGE_PIXELS`)
   - `BGR → RGB` conversion
   - Aspect-ratio-preserving resize (`INTER_AREA` downscale, `INTER_LINEAR` upscale) centered on a `224×224` `RGB(128,128,128)` canvas, cast to `float32` `[0, 255]`, expanded to `[1, 224, 224, 3]`

---

## 2. Dataset & Class-Mapping Audit Findings

### 2.1 Dataset Availability
- **No training, validation, or test image dataset exists in the repository.** Outside `.venv/`, `node_modules/`, and `dist/`, only 5 UI/landing assets (`design/`, `frontend/src/assets/`) and 1 Playwright test screenshot exist.
- This aligns with [conversion_report.json](file:///d:/agro-ai-java-project/ai-service/app/models/disease/conversion_report.json#L108): `"validation_limit": "No original plant validation images or training resize policy are present in the workspace."`
- Consequently, **duplicate image detection, mislabeled sample inspection, and train/test leakage auditing cannot be performed**.

### 2.2 Class Mapping Audit (`class_names.json`, 94 Classes)
All `94` indices (`0..93`) are contiguous strings mapping to `14` crop groups:
- **Class Distribution Across Crops:** `Potato` (10), `Rice` (10), `Banana` (9), `Guava` (9), `Tomato` (9), `Mango` (8), `Papaya` (8), `Tea` (8), `Sugarcane` (5), `Cauliflower` (4), `Corn` (4), `Cotton` (4), `Jute` (3), `Wheat` (3).
- **Healthy/Normal Classes (`16/94`):** Checked via `is_healthy_class()` (`"healthy" in lower or "normal" in lower`) — all 16 healthy/normal labels (`Banana_Healthy`, `Banana_leaf_Healthy`, `Cauliflower_Healthy`, `Corn_Healthy`, `Cotton_Healthy`, `Guava_fruit_Healthy`, `Guava_leaf_Healthy`, `Jute_Healthy Leaf`, `Mango_Healthy`, `Papaya_Healthy`, `Potato_Healthy_Potatoes`, `Rice_normal`, `Sugarcane_Healthy`, `Tea_healthy`, `Tomato_healthy`, `Wheat_Healthy`) are correctly detected.
- **Label Naming Anomalies (`8/94`):**
  - Double underscores / trailing punctuation: `7: Banana_leaf__Black_Leaf_Streak`, `8: Banana_leaf__Panama_Disease.`
  - Mixed spaces instead of underscores: `18: Cotton_Army worm`, `19: Cotton_Bacterial blight`, `30: Jute_Cescospora Leaf Spot`, `31: Jute_Golden Mosaic`, `32: Jute_Healthy Leaf`
  - Spelling typos in source dataset labels: `24: Guava_fruit_Styler_end_root` (`root` vs `rot`), `30: Jute_Cescospora Leaf Spot` (`Cescospora` vs `Cercospora`).
  - *(Note: Do not rename keys in `class_names.json` without matching training/research mappings, as downstream research query builders and persisted records reference raw class names.)*

---

## 3. Baseline Accuracy & Per-Class Metrics

| Metric | Status | Reason |
|---|---|---|
| Overall Accuracy | **UNVERIFIED / NOT EVALUABLE** | No labeled validation/test plant disease dataset is present in the workspace. |
| Macro / Weighted F1-Score | **UNVERIFIED / NOT EVALUABLE** | Same as above. |
| Per-Class Precision / Recall / F1 | **UNVERIFIED / NOT EVALUABLE** | Same as above. |
| Confusion Matrix | **UNVERIFIED / NOT EVALUABLE** | Same as above. |
| Keras ↔ TFLite Synthetic Parity | **RECORDED (from `conversion_report.json`)** | 3/3 synthetic probes (`black`, `mid-gray`, `seeded-rgb`) match top-1 class; max abs output delta `1.35e-4` (FP32) and `1.95e-3` (FP16). |

---

## 4. Inference Latency & Resource Benchmarks (Measured)

Benchmarked read-only on the local Windows 11 host (`ai_edge_litert` with XNNPACK delegate) using `frontend/src/assets/landing/disease-leaf-scan.jpg` (`779.3 KB` JPEG):

### 4.1 Cold Start & Memory Footprint
- **Model Load (`DiseaseDetectionService._load()` + `allocate_tensors()`):** `17.83 ms`
- **First Inference (`predict()`):** `58.52 ms` (total cold start: `76.35 ms`; eliminated in production by `lifespan` warmup in [main.py](file:///d:/agro-ai-java-project/ai-service/app/main.py#L46-L49))
- **Process Memory (`K32GetProcessMemoryInfo`):**
  - Before model load: Working Set `43.0 MB`, Private `256.5 MB`
  - After model load: Working Set `82.7 MB` (**+39.7 MB**), Private `280.4 MB` (**+23.9 MB**)
  - After 1st inference: Working Set `98.0 MB` (**+15.3 MB**), Peak WS `99.1 MB`, Private `292.2 MB` (**+11.8 MB**)
  - After 30 warm inferences: Working Set `98.6 MB`, Peak WS `104.8 MB`, Private `292.8 MB` (**zero memory leak**)

### 4.2 Warm Inference Breakdown (30 Iterations, Default `num_threads` Unset = 1)
| Stage | Mean (ms) | P50 (ms) | P95 (ms) | Min (ms) | Max (ms) | Share of Total |
|---|---|---|---|---|---|---|
| `_sniff_format` + `cv2.imdecode` | `11.12` | `11.06` | `11.91` | `10.28` | `12.75` | `25.1%` |
| `BGR→RGB` + `cv2.resize` | `5.19` | `5.15` | `5.82` | `4.39` | `5.90` | `11.7%` |
| Letterbox + `float32` cast | `0.44` | `0.39` | `0.63` | `0.34` | `0.74` | `1.0%` |
| `TFLite interpreter.invoke()` | `27.01` | `26.86` | `28.85` | `25.00` | `30.32` | `61.0%` |
| **Full `predict()` End-to-End** | **`44.26`** | **`43.84`** | **`46.16`** | **`41.59`** | **`53.81`** | **`100%`** |

- **CPU Utilization during warm loop:** `3.22 s` CPU time over `2.64 s` wall time (`121.9%` single-core equivalent).

### 4.3 XNNPACK Thread Scaling (`interpreter.invoke()` over 20 Warm Runs)
| `num_threads` | Mean (ms) | P50 (ms) | P95 (ms) | Speedup vs Default |
|---|---|---|---|---|
| `1` (current default) | `27.11` | `27.30` | `28.23` | Baseline |
| **`2`** | **`16.65`** | **`16.74`** | **`18.55`** | **38.6% faster** |
| `4` | `18.08` | `17.87` | `20.57` | `33.3%` faster (thread-sync overhead > gain) |

---

## 5. Identified Bottlenecks, Quality Risks & Alternatives

### 5.1 Speed & Concurrency Bottlenecks
1. **Default `num_threads=1` on TFLite Interpreter:** `tflite.Interpreter(model_path=...)` does not specify `num_threads=2`, leaving ~38.6% (`~10.4 ms/req`) of XNNPACK CPU throughput unused.
2. **Global `self._lock` Serialization:** `DiseaseDetectionService.predict()` holds a single `threading.Lock()` around `set_tensor`/`invoke`/`get_tensor`. Concurrent image uploads serialize on one interpreter (~22 req/s max at 44 ms/req), though acceptable for current single-user/small-team load.
3. **JPEG Decode Overhead (`11.12 ms`, 25.1%):** `cv2.imdecode` on high-resolution uploads dominates preprocessing.
4. **Preprocessing & Validation Duplication:** [inference.py](file:///d:/agro-ai-java-project/ai-service/app/api/v1/endpoints/inference.py#L88-L100) calls `_sniff_format(image_bytes)` and validates `MAX_IMAGE_BYTES` / MIME type, and `preprocess_leaf_image()` repeats all three checks immediately afterward. Additionally, `decode_and_preprocess()` in [image_preprocessing.py](file:///d:/agro-ai-java-project/ai-service/app/core/image_preprocessing.py#L32-L73) is unused by disease inference.

### 5.2 Accuracy, Image Quality & Out-of-Distribution Risks
1. **No Out-of-Distribution (OOD) / Non-Leaf Rejection:** Softmax forces probabilities to sum to `1.0` across 94 classes even for non-plant images. Observed during soak testing: `china.jpg` (landscape photo) returned `status=COMPLETED` with `confidence=20.8%` rather than an uncertain/rejected state; similarly, `disease-leaf-scan.jpg` returned `Mango_Gall_Midge` at `67.95%`. There is no minimum confidence gate or entropy/margin check in `predict()` (only a `< 60%` UI/research low-confidence warning).
2. **Potential Train/Serve Resize Skew:** `conversion_report.json` notes `"application_resize": "EXIF orientation, then bilinear resize to 224x224"`, whereas `disease_detection_service.py` applies `RGB(128,128,128)` **letterbox padding**. Without the original training pipeline, it is unverified whether the model was trained with letterbox padding or direct bilinear warp.

### 5.3 Quantization & Architecture Alternatives (Analysis Only)
- **FP16 Quantization:** Already generated/probed in `conversion_report.json` (`8.33 MB`, **49.6% smaller** than `16.52 MB` FP32, max softmax delta `<= 0.00195` on synthetic probes). Lowest-risk size reduction once validated on real leaf images.
- **INT8 Post-Training Quantization (PTQ):** Can cut model size ~75% (`~4–5 MB`) and accelerate CPU inference further, **but** requires 100–500 representative real leaf images for activation calibration and carries higher risk of accuracy drop on subtle foliar lesions.
- **Lightweight Architecture Alternatives (MobileNetV3-Small / EfficientNet-Lite0):** Only justified if mobile/edge deployment or >100 req/s throughput is required; EfficientNetB0 at `16.65 ms` (2 threads) is already fast for server-side inference.

---

## 6. Recommended Improvements (Ranked by Impact & Risk)

| Rank | Improvement | Impact | Risk |
|---|---|---|---|
| **1** | Set `num_threads=2` (configurable via env) on `tflite.Interpreter` | **High** (`~38.6%` faster `invoke()`, `27.0 ms → 16.6 ms`) | **Very Low** (zero accuracy/contract change) |
| **2** | Assemble/recover labeled 94-class validation set & run full confusion-matrix/F1 audit | **Critical** (establishes true baseline accuracy & verifies letterbox vs bilinear resize) | **Low** (offline evaluation only) |
| **3** | Add low-confidence / OOD uncertainty flag (preserving `COMPLETED` contract or explicit `lowConfidence` metadata) | **High** (prevents misleading diagnoses on blurry/non-leaf uploads) | **Medium** (must preserve backend/frontend schema compatibility) |
| **4** | Deduplicate `_sniff_format` / size checks between `inference.py` & `disease_detection_service.py` and retire dead `decode_and_preprocess` | **Low-Medium** (cleaner code, removes dead path) | **Low** |
| **5** | Evaluate FP16 (`8.3 MB`) and calibrated INT8 TFLite variants against real validation set | **Medium** (50–75% smaller artifact, lower RAM) | **Medium-High** (requires real-image accuracy gate) |

---

## 7. Proposed Optimization Experiments & Acceptance Criteria

| Experiment | Hypothesis | Acceptance Criteria |
|---|---|---|
| **Exp 1: `num_threads=2` XNNPACK** | Setting `num_threads=2` reduces `invoke()` latency without hurting concurrency under 2-worker uvicorn/FastAPI. | P50 `invoke()` <= `18 ms`; P95 full `predict()` <= `36 ms`; identical top-1 & softmax outputs (`delta == 0.0`); RSS increase <= `5 MB`. |
| **Exp 2: Resize Policy Parity (Letterbox vs Direct Bilinear)** | Matching the original training resize policy improves top-1 accuracy & macro F1 on non-square field images. | Macro F1 and overall accuracy on independent held-out test set >= current baseline; no regression on any of the 14 crops. |
| **Exp 3: FP16 vs Calibrated INT8 PTQ** | FP16 halves model size (`8.3 MB`) with near-zero accuracy loss; INT8 reduces size to `~4.5 MB`. | Top-1 accuracy drop <= `0.5%` (FP16) / <= `1.0%` (INT8) vs FP32 on held-out test set; macro F1 drop <= `0.01`; softmax sum invariant (`1.0 ± 0.02`) preserved. |
| **Exp 4: OOD / Non-Leaf Confidence Gate** | Entropy or top-1 threshold (`< 0.35`) flags non-leaf/blurry images without breaking valid leaf predictions. | >= `95%` non-leaf rejection on OOD benchmark; <= `2%` false rejection on valid held-out leaf images; 100% backend/frontend schema compatibility. |

---

## 8. Explicitly Unverified Items & Missing Evidence

- **Dataset quality, class balance, duplicates, mislabeled samples, and train/test leakage:** Not verified (training/validation image dataset not present in repository).
- **Overall accuracy, macro F1, per-class precision/recall/F1, and confusion matrix:** Not verified (same reason).
- **Training resize policy (letterbox vs direct bilinear warp):** Not verified (training script absent; `conversion_report.json` notes bilinear resize while runtime uses `RGB(128,128,128)` letterbox).
- **INT8 accuracy & latency:** Not verified (no INT8 artifact or calibration dataset available).

---

## 9. Prioritized Remediation Plan

1. **Immediate (Low Risk, No Model Retraining):** Configure `num_threads=2` (env-overridable) on `tflite.Interpreter` and remove duplicate validation / dead `decode_and_preprocess` code.
2. **Short-Term (Data & Governance):** Obtain/archive the 94-class validation image set and training script metadata; run full per-class F1, confusion matrix, and letterbox-vs-bilinear A/B evaluation.
3. **Medium-Term (Model & UX Safety):** Based on validation results, promote FP16 (or calibrated INT8 if accuracy gate passes) and introduce an OOD/low-confidence threshold policy aligned with Spring Boot and React UI contracts.
