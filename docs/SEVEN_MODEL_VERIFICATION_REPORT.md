# AgroAI — Seven-Model Verification Report

**Date:** 2026-12-25  
**Source Directory (Read-Only):** `D:\agro-ai-java-project\ai-service\models\disease_detection`  
**Runtime Verified With:** `ai-edge-litert 2.4.0` (CPU XNNPACK delegate)  
**Raw JSON Evidence:** [seven_model_inspect_raw.json](file:///D:/agro-ai-java-project-model-integration/docs/seven_model_inspect_raw.json)

## Discovered & Verified Models (7 / 7)

| Model ID | Folder | File Size (bytes) | SHA-256 (prefix) | Input Tensor | Output Tensors (Resolved by Name) | Classes | Preprocessing | Status |
|---|---|---:|---|---|---|---|---|---|
| **v3_1** | `v3_1_hier_unknown_rejection_rice_tomato_2026-12-24_v1` | `16,797,796` | `16ecaa7e1f7f82a8` | `[1,224,224,3]` float32 | `:0` crop `[1,3]`, `:1` gate `[1,2]`, `:2` rice `[1,3]`, `:3` tomato `[1,3]` | gate:2, crop:3, rice:3, tomato:3 | RGB 224×224 float32 **0–255 (no /255)** | **VERIFIED — PRIMARY** |
| **v2_6** | `v2_6_94class_20261221_v2` | `16,569,688` | `50e60f949bc41542` | `[1,224,224,3]` float32 | `:0` `[1,94]` | 94 (16 crops) | RGB 224×224 float32 **0–255 (no /255)** | **VERIFIED — SUPPORTING / OTHER CROPS** |
| **v2_5** | `deployment_package_26class_20261221_v2` | `16,203,600` | `c31aae06a7c9b4c3` | `[1,224,224,3]` float32 | `:0` `[1,26]` | 26 (Jute, Mango, Rice, Tomato) | RGB 224×224 float32 **0–255 (no /255)** | **VERIFIED — SUPPORTING** |
| **v2_9** | `v2_9_hier_unknown_rejection_rice_tomato_2026-12-24_v1` | `16,140,676` | `d44c3f06cfbe26d9` | `[1,224,224,3]` float32 | `:0` crop `[1,3]`, `:1` gate `[1,2]`, `:2` rice `[1,3]`, `:3` tomato `[1,3]` | gate:2, crop:3, rice:3, tomato:3 | RGB 224×224 float32 **0–255 (no /255)** | **VERIFIED — DIAGNOSTIC ONLY** |
| **v3_0** | `v3_0_hier_unknown_rejection_rice_tomato_2026-12-24_v1` | `16,800,336` | `c3025a7f698e5d09` | `[1,224,224,3]` float32 | `:0` crop `[1,3]`, `:1` gate `[1,2]`, `:2` rice `[1,3]`, `:3` tomato `[1,3]` | gate:2, crop:3, rice:3, tomato:3 | RGB 224×224 float32 **0–255 (no /255)** | **VERIFIED — DIAGNOSTIC ONLY** |
| **v2_8** | `v2_8_hier_priority_rice_tomato_2026-12-24_v2` | `16,122,656` | `0aecc09b9d7333f9` | `[1,224,224,3]` float32 | `:0` crop `[1,2]`, `:1` rice `[1,3]`, `:2` tomato `[1,3]` *(no gate)* | crop:2, rice:3, tomato:3 | RGB 224×224 float32 **0–255 (no /255)** | **VERIFIED — DIAGNOSTIC ONLY** |
| **v2_7_a** | `v2_7_a_flat94_fieldaug_2026-12-24_v1` | `16,563,216` | `eea9ae957d5ef4e8` | `[1,224,224,3]` float32 | `:0` `[1,94]` | 94 (16 crops) | RGB 224×224 float32 **0–255 (no /255)** | **VERIFIED — DIAGNOSTIC ONLY** |

## Critical Verification Findings
1. **Output tensor order is NOT sorted by tensor name:** For `v3_1`, `v2_9`, and `v3_0`, `get_output_details()` returns `:2`, `:1`, `:0`, `:3`. Therefore, the loader **always resolves outputs by tensor name** (`StatefulPartitionedCall_1:0`, `:1`, `:2`, `:3`), never by positional index.
2. **NO `/255` division:** All 7 models embed EfficientNet preprocessing and require `float32` RGB values in `[0, 255]`.
3. **Label mapping differences:** `v2_5`/`v2_6` use `Rice__Blast` and `Rice__Brown_spot` while `v3_1` uses `Rice__Rice_Blast` and `Rice__Brown_Spot`. Explicit verified alias mapping is implemented in `class_mapping_service.py`. `Tomato__Verticillium_Wilt` exists only in hierarchical models (`v3_1`, `v2_8`, `v2_9`, `v3_0`).
