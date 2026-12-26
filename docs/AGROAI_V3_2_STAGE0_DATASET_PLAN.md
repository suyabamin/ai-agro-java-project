# AgroAI V3.2 Stage-0 Leaf Image Validation — Dataset & Architecture Plan

**Date:** 2026-12-25  
**Worktree:** `D:\agro-ai-java-project-model-integration` (`feature/agroai-seven-model-integration`)  
**Protected Original Repo:** `D:\agro-ai-java-project` (`main` @ `5299ac79e883975c886fd8739e48ed09cbcecf5f`, untouched)  
**Deliverable Type:** Development & validation plan only (no new model trained, no code or threshold modified)

> **Executive Summary:** Investigation confirmed that V3.1's acceptance of `aerial-crop-field.jpg` (`Tomato__Healthy`, `0.9937`, `gate_unknown_prob=0.001032`) is an **out-of-distribution (OOD) gap in V3.1's binary gate**, not a preprocessing, EXIF, or ensemble-code defect. Lowering V3.1's threshold (`0.260491`) would risk severe false rejections on genuine Rice/Tomato leaves. This document defines a disciplined, evidence-based dataset, labeling, deduplication, evaluation, and integration plan for a future **Stage-0 binary image-suitability filter** (`SUITABLE_LEAF_IMAGE` vs. `UNSUITABLE_IMAGE`) placed strictly *ahead* of V3.1 behind an opt-in feature flag.

---

## 1. Dataset Inventory (Actual Local Findings)

| Asset / Path | Type | Count / Size | Suitability for Stage-0 |
|---|---|---|---|
| `ai-service/data/agroai_labeled_dataset_v2.csv` (and duplicate `(1).csv`) | Tabular CSV | `249,164` B each | **Not usable** (tabular data, not images; duplicate copy noted) |
| `D:\agro-ai-java-project\ai-service\models\disease_detection\*` | 7 compiled `.tflite` models + metadata | 7 models (read-only) | **Metadata reference only** (training/val images are **not** stored locally) |
| `v3_1/metadata.json` documented external splits | Metadata stats only | `val n=1,547`, `unknown_test n=753`, `copallin_rice_test n=790`, `tricrop_locked_tomato_reserve n=1,454` | **Locked / reference only** — image files are not present locally; locked reserves must **never** be used for training or tuning |
| Worktree UI/reference images | Mixed `.jpg`/`.webp`/`.png` | 13 files total | **Smoke-test only** (too small for training; 5 non-leaf/distant images rejected by V3.1, 1 aerial canopy falsely accepted: `aerial-crop-field.jpg`) |

**Key Finding:** **Zero** labeled image datasets exist inside the local worktree or original repository. All image collections required for Stage-0 training, validation, and locked testing must be sourced, license-verified, and archived outside Git prior to training.

---

## 2. Available and Missing Categories

| Category | Role in Stage-0 | Local Availability | Target Source Guidance |
|---|---|---|---|
| Close-up Rice leaves (Healthy) | `SUITABLE_LEAF_IMAGE` | **MISSING** | Approved public/field Rice leaf datasets (separate from locked Copallin test reserve) |
| Close-up Rice leaves (Blast, Brown Spot, other diseases) | `SUITABLE_LEAF_IMAGE` | **MISSING** | Same; diseased lesions **must** remain positive examples |
| Close-up Tomato leaves (Healthy) | `SUITABLE_LEAF_IMAGE` | **MISSING** | Approved field/lab Tomato leaf datasets (separate from locked Tricrop reserve) |
| Close-up Tomato leaves (Septoria, Verticillium, other diseases) | `SUITABLE_LEAF_IMAGE` | **MISSING** | Same; severe chlorosis/necrosis must **not** be discarded as non-leaf |
| Aerial / drone green crop canopies | `UNSUITABLE_IMAGE` (Priority) | 1 local sample (`aerial-crop-field.jpg`, smoke-test only) | Licensed drone/UAV crop canopy imagery across Rice, Tomato, maize, wheat, forest |
| Wide agricultural field / landscape scenes | `UNSUITABLE_IMAGE` (Priority) | 2 local samples (`hero-agriculture.jpg`, `paddy-harvest.jpg`) | Wide-angle farm landscapes, horizons, rows of crops |
| Distant crop / multi-plant scenes | `UNSUITABLE_IMAGE` | Partial | Mid-distance canopy photos where individual disease symptoms are unresolvable |
| Non-leaf objects (UI, people, hands, buildings, vehicles, food, animals, fruit) | `UNSUITABLE_IMAGE` | 3 local samples (`agroai_field_history_dashboard_ui.jpg`, `beacon-engraving.webp`, `meadow-3d.webp`) | License-filtered COCO / OpenImages non-leaf subsets |
| Other crop leaves (Jute, Mango, Chilli, Maize, etc.) | `HOLD_REVIEW` or `UNSUITABLE_IMAGE` (policy-dependent) | **MISSING** | Keep tagged separately as `unsupported_crop_leaf` so V2.6 experimental route is **not** blocked when a user explicitly selects another crop |
| Blank, solid-color, corrupted, synthetic/noise, extreme blur | `UNSUITABLE_IMAGE` | Programmatically testable only for corrupt/blank | Real out-of-focus/motion-blurred photos + synthetic negative test set (excluded from real-photo metrics) |

> **Important Note on Other Crops:** Do **not** blindly reject valid close-up Mango/Jute/Chilli leaves when the user selects `selected_crop != AUTO`. Stage-0 should evaluate *image suitability* (close-up leaf vs. canopy/non-leaf), NOT Rice/Tomato species identity — species gating stays exclusively inside V3.1.

---

## 3. Labeling Specification

### Primary Classes
1. **`SUITABLE_LEAF_IMAGE`**
   - A single leaf or small tight cluster of 1–3 leaves occupies a dominant share of the frame (guideline: >= ~35–40% of image area), captured at close/diagnostic distance where surface texture, veins, and lesions are visually resolvable.
   - Includes **both healthy and diseased** leaves (mild, moderate, or severe spots, blight, yellowing, necrosis, wilt).
   - Acceptable natural backgrounds (soil, hand holding leaf, sky behind leaf, farm bokeh) and varied daylight/shade as long as the focal leaf is clear.

2. **`UNSUITABLE_IMAGE`**
   - **Wide/aerial crop canopies:** Drone/overhead/landscape views containing dozens or thousands of green leaves where no single leaf is the focal diagnostic subject — **always `UNSUITABLE_IMAGE` regardless of green color ratio**.
   - **Distant-field scenes:** Horizons, farm roads, harvest scenes, whole-row views where foliar lesions cannot be inspected.
   - **Non-leaf objects:** People, faces, animals, fruits/vegetables without focal leaf, buildings, vehicles, tools, screenshots, UI captures, documents, illustrations, 3D renders.
   - **Degraded/unusable:** Solid blank frames, extreme motion blur, severe over/under-exposure where leaf tissue cannot be discerned, corrupted files.

3. **`HOLD_REVIEW`** *(Excluded from training until adjudicated by 2 reviewers)*
   - Ambiguous framing (~20–35% leaf area, medium-distance single plant).
   - Heavy occlusion (>50% covered by shadows, water droplets, or fingers).
   - Watermarked/collage images combining leaf and non-leaf regions.
   - Visually unrecognizable plant material or extreme compression artifacts.

### Governance
- Maintain a manifest CSV/Parquet with columns: `image_id`, `sha256`, `phash`, `source_dataset`, `license`, `session_or_group_id`, `crop_hint`, `disease_hint`, `label` (`SUITABLE_LEAF_IMAGE` | `UNSUITABLE_IMAGE` | `HOLD_REVIEW`), `sub_category`, `reviewer_1`, `reviewer_2`, `split` (`train` | `val` | `locked_test`).
- Require dual review on a random 10% audit sample; target inter-annotator agreement Cohen's kappa >= 0.90.

---

## 4. Duplicate and Leakage Prevention

Before splitting any dataset into `train` / `val` / `locked_test`, execute an automated integrity pipeline:

1. **Exact duplicates:** SHA-256 hash comparison across all sources. Retain one canonical record; delete/quarantine duplicates from evaluation splits.
2. **Near duplicates:** Perceptual hash (`pHash` / `dHash`, Hamming distance <= 6) and optional frozen-embedding cosine similarity (>= 0.97) to catch resized, re-compressed, or cropped copies.
3. **Augmented variants:** Track `parent_image_id` in the manifest; augmented copies of an original image may **only** exist inside `train` and must never cross into `val` or `locked_test`.
4. **Cross-class conflicts:** Any exact or near-duplicate cluster containing both `SUITABLE_LEAF_IMAGE` and `UNSUITABLE_IMAGE` labels is quarantined into `HOLD_REVIEW` until manually resolved.
5. **Group-based splitting:** Split strictly by `session_or_group_id` / `source_dataset` (e.g., all frames from one drone flight, video sequence, or field capture session stay in the same split).
6. **Locked reserve isolation:** Existing V3.1 locked test reserves (`copallin_rice_test`, `tricrop_locked_tomato_reserve`, `v29_unknown_test_resolved`) remain **strictly read-only and excluded** from Stage-0 training, threshold selection, and hyperparameter tuning.

---

## 5. Evaluation Design & Metrics

Evaluate strictly on an **independent validation set** (for threshold/architecture selection) and a **locked final test set** (single reporting pass only).

### Core Metrics
- **Genuine Leaf False Rejection Rate (FRR)** — *Highest priority*: `FP_rejected / Total_SUITABLE_LEAF_IMAGE`
  - Broken down separately for:
    - Rice Healthy, Rice Blast, Rice Brown Spot
    - Tomato Healthy, Tomato Septoria Leaf Spot, Tomato Verticillium Wilt
    - Difficult natural backgrounds & low/harsh lighting
- **Unsuitable Acceptance Rate (UAR / False Accept Rate)**: `FN_accepted / Total_UNSUITABLE_IMAGE`
  - Broken down separately by sub-category:
    - **Aerial / drone green canopies** (explicit primary failure mode)
    - Wide agricultural fields / distant harvest scenes
    - Non-leaf objects (indoor/outdoor/UI screenshots/illustrations)
    - Blank / extreme blur / synthetic noise (reported separately from real photos)
- **Overall Precision, Recall, F1, ROC-AUC, PR-AUC** (at default operating threshold and across FRR-constrained curve).
- **End-to-end Pipeline Metrics:** Combined `Stage-0 + V3.1` coverage, gated top-1 disease accuracy, and added P50/P95 CPU latency.

---

## 6. Predefined Acceptance Criteria (Set Before Training)

Stage-0 may **not** be integrated into default production traffic unless **all** criteria pass on the locked test set:

| Metric | Target Requirement |
|---|---|
| Genuine Rice/Tomato leaf FRR (overall) | **<= 1.0%** (stretch target: <= 0.5%) |
| Diseased leaf FRR (per class: Blast, Brown Spot, Septoria, Verticillium) | **<= 2.0%** (prevent dropping severe lesions) |
| Aerial / drone canopy acceptance rate | **<= 2.0%** (down from current V3.1 failure on `aerial-crop-field.jpg`) |
| Wide-field / distant-scene acceptance rate | **<= 3.0%** |
| General non-leaf object acceptance rate | **<= 1.0%** |
| Precision / Recall on `SUITABLE_LEAF_IMAGE` | Both **>= 0.98** |
| CPU inference latency (Stage-0 alone) | **<= 20 ms P95** (keeps combined Stage-0 + V3.1 under ~75–100 ms P95) |
| Locked test contamination | **0** exact/near-duplicate clusters crossing splits |

---

## 7. Proposed Model Architecture

- **Compact, independent binary vision classifier** (separate from V3.1 weights — never retrain or modify V3.1):
  - Recommended candidates to benchmark: **MobileNetV3-Small** or **EfficientNetV2-B0** (float32 TFLite export, `224×224` RGB input, explicit documented normalization stored in `metadata.json`).
  - Output: 2-class logits `[unsuitable, suitable]` (or single sigmoid logit `p_suitable`), explicitly normalized with `softmax`/`sigmoid` in Python matching `metadata.json`.
  - Include lightweight hard-fail pre-checks already in `image_preprocessor.py` (empty bytes, MIME magic bytes, min/max dimensions `32..10000`, optional blur variance flag reported diagnostically — not used as an unvalidated hard block).
  - Keep model weights immutable and SHA-256 pinned inside `model_registry.json`.

---

## 8. Integration Design Only (NOT Yet Implemented)

```text
Image upload (PNG/JPEG/WebP, <= 8 MB)
  → Decode & MIME/dimension validation (HTTP 400 on invalid)
  → [Feature Flag: AGROAI_ENABLE_STAGE0_FILTER=true]
      Stage-0 suitability filter (binary: SUITABLE_LEAF_IMAGE vs UNSUITABLE_IMAGE)
      → If UNSUITABLE_IMAGE (p_unsuitable >= threshold):
          Return HTTP 200 with rejected=true, rejection_stage="stage0_suitability",
          crop=null, disease=null, confidence=0.0, top3=[]
          (V3.1 and supporting models DO NOT execute)
  → V3.1 primary inference (Rice/Tomato authoritative gate + disease heads)
      → If V3.1 rejects: return existing V3.1 rejection payload (unchanged)
  → Existing supporting-model logic (v2_5, v2_6 diagnostic votes; ensemble_used=false)
  → Existing API response schema (+ optional backward-compatible fields)
```

### API Contract Extensions (Backward-Compatible, Additive Only)
- Existing fields (`crop`, `crop_confidence`, `disease`, `confidence`, `top3`, `rejected`, `gate_unknown_prob`, `threshold`, `model_votes`, `latency_ms`, `message`, `disclaimer`) remain **unchanged**.
- Proposed optional fields:
  - `rejection_stage`: `"stage0_suitability" | "v3_1_gate" | null`
  - `stage0_suitability_prob`: `float | null` (in `[0.0, 1.0]`)
  - `stage0_threshold`: `float | null`
  - `stage0_latency_ms`: `float | null`
- **Error Handling:** If `AGROAI_ENABLE_STAGE0_FILTER=true` and Stage-0 fails to load, fail closed with HTTP `503` (never silently skip a required safety gate).
- **Feature Flag:** Off by default (`AGROAI_ENABLE_STAGE0_FILTER=false`) until locked test metrics satisfy Section 6. Existing Spring Boot API contracts and `VITE_API_BASE_URL` remain completely untouched.
- **Logging:** Log structured metadata (`request_id`, `stage0_suitability_prob`, `rejection_stage`, `latency_ms`, `model_version`) without storing raw user images or sensitive identifiers.
- **Latency Budget:** Target <= 20 ms P95 on CPU (XNNPACK delegate), <= 100 ms P95 total end-to-end with V3.1.

---

## 9. Risks and Limitations

1. **No local labeled image corpus:** Until licensed datasets are assembled, Stage-0 training and calibration remain **BLOCKED**.
2. **Boundary ambiguity (close-up cluster vs. canopy):** Crops like Rice have narrow blades typically photographed in clusters; overly aggressive single-leaf rules could spike Rice FRR.
3. **Severe disease false rejections:** Heavily blighted or brown/yellow leaves can resemble dead grass or soil; diseased leaves must be oversampled/weighted carefully and evaluated per class.
4. **Domain shift:** Lab-background datasets (e.g., plain gray backgrounds) generalize poorly to muddy/sunny field photos in Bangladesh; real field diversity is mandatory.
5. **Other-crop route conflict:** Rejecting non-Rice/Tomato close-up leaves at Stage-0 would break explicit `selected_crop` screening on V2.6; keep Stage-0 species-agnostic.

---

## 10. Exact Next Steps

1. **Source & license datasets** (external storage outside Git) covering all categories in Section 2, keeping existing V3.1 locked test reserves untouched.
2. **Build the manifest & run duplicate/leakage audit** (SHA-256 + pHash + group-based splitting).
3. **Adjudicate `HOLD_REVIEW` samples** and lock `val` and `locked_test` splits with immutable SHA-256 manifest checksums.
4. **Train & benchmark Stage-0 candidates** (MobileNetV3-Small vs. EfficientNetV2-B0) strictly on `train`, selecting threshold on `val` under the FRR <= 1.0% constraint.
5. **Run a single locked test evaluation** against Section 6 acceptance criteria — including `aerial-crop-field.jpg` and previously verified non-leaf smoke tests.
6. **Only if all criteria pass**, integrate Stage-0 behind `AGROAI_ENABLE_STAGE0_FILTER=false`, add regression tests, and perform real browser QA before considering default rollout.
