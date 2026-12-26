# AgroAI V3.2 Stage-0 Dataset Sourcing & License Audit

**Date:** 2026-12-25  
**Worktree:** `D:\agro-ai-java-project-model-integration` (`feature/agroai-seven-model-integration`)  
**Related Plan:** [AGROAI_V3_2_STAGE0_DATASET_PLAN.md](file:///D:/agro-ai-java-project-model-integration/docs/AGROAI_V3_2_STAGE0_DATASET_PLAN.md)  
**Deliverable Type:** Sourcing & licensing audit only (no datasets downloaded into Git, no models trained or modified)

> **Scope Note:** Existing V3.1 locked test reserves (`copallin_rice_test`, `tricrop_locked_tomato_reserve`, `v29_unknown_test_resolved`) are strictly excluded. License statuses below distinguish **verified facts** from **items requiring legal/per-image verification** before commercial use or redistribution.

---

## 1. Candidate Datasets & Verified Licensing Information

| Dataset | Official Source / Download Page | Version | License (Verified Fact) | Commercial Use | Redistribution | Attribution | Annotations | Stage-0 Suitability & Status |
|---|---|---|---|---|---|---|---|---|
| **PlantDoc** | `github.com/pratikkayal/PlantDoc-Dataset` | 2020 (CoDS-COMAD) | **CC BY 4.0** | **Allowed** | **Allowed** (with attribution) | Cite Singh et al. (2020) + license link | Class labels & bounding boxes (field-captured images) | **High** for close-up field Tomato & other crop leaves (**not** Rice). **Candidate — Verify overlap** with V3.1 reserves before use |
| **RiceLeafDiseaseBD** (Mendeley Data) | Mendeley Data (mirrored on Kaggle) | Check exact DOI version at download | **CC BY 4.0** (reported on Mendeley/Kaggle listings) | **Allowed** under CC BY 4.0 | **Allowed** (with attribution) | Cite Mendeley DOI & authors | Bounding boxes + class labels (Bangladesh field smartphone photos) | **High** for Bangladesh close-up healthy & diseased Rice leaves. **Verify exact DOI page & exclude any Copallin overlap** |
| **Rice Leaf Disease Image Samples** (Sethy et al., Mendeley Data) | Mendeley Data (DOI page) | Check version at download | **CC BY 4.0** (Mendeley listing) | **Allowed** under CC BY 4.0 | **Allowed** (with attribution) | Cite Sethy et al. + DOI | Class labels (Bacterial blight, Blast, Brown Spot, Tungro) | **High** for close-up diseased Rice leaves. **Verify exact DOI page before download** |
| **PlantVillage** | `github.com/spMohanty/PlantVillage-Dataset` | 2016 (`spMohanty`) | **Ambiguous across mirrors:** CC BY-SA 3.0 linked on original/HF distributions vs. CC0 claimed on some mirrors | **Conditional — Legal check required** (SA ShareAlike obligation if CC BY-SA 3.0) | Conditional (ShareAlike if BY-SA 3.0) | Cite Mohanty, Hughes & Salathé (2016) | 54,306 lab images, 14 crops / 38 classes (includes Tomato) | **Medium** (lab backgrounds only; weak field generalization). **Verify exact license on chosen upstream source before use** |
| **Open Images V7** | Google Open Images official site / GitHub | V7 | Annotations: **CC BY 4.0**. Images: **CC BY 2.0** (sourced from Flickr, provided as-is without warranty) | **Allowed with risk caveat** (per-image Flickr compliance is user's responsibility) | Restricted/cautious (per-image CC BY 2.0 attribution required) | Credit Google (annotations) + original Flickr photographers | Bounding boxes, segmentation, image labels | **High** for diverse non-leaf objects & wide outdoor scenes. **Candidate — Retain source URL & photographer metadata** |
| **COCO 2017** | `cocodataset.org` | 2017 train/val | Annotations: **CC BY 4.0**. Images: **Flickr Terms of Use** (individual licenses include **NonCommercial**) | **NO / Per-image filter required** (many Flickr photos are NC) | No blanket redistribution right | Credit COCO Consortium + individual Flickr authors | Object detection / segmentation | **HOLD / Per-image NC filtering required** — do not use unfiltered for commercial training |
| **EuroSAT** | `github.com/phelber/EuroSAT` / Zenodo | Sentinel-2 RGB/MS | **MIT License** (packaging) + **Copernicus Sentinel open-access terms** | **Allowed** (subject to Copernicus attribution terms) | Allowed with attribution | Cite Helber et al. + Copernicus Sentinel attribution | 10 land-use classes (includes `AnnualCrop`, `Pasture`, `Forest`, `HerbaceousVegetation`) | **Medium** for overhead green agricultural/satellite texture negatives (`UNSUITABLE_IMAGE`). Low spatial resolution vs. drone photos — supplement with true aerial/UAV photos |
| **Agriculture-Vision** | `github.com/SHI-Labs/Agriculture-Vision` / AWS Open Data | CVPR 2020–2023+ | Custom **Agriculture-Vision Workshop Terms & Conditions** (Intelinair, Inc.) | **NO / Research-only intent** (academic/non-commercial agreement required) | Restricted | Per workshop terms | High-res aerial farmland RGB/NIR | **REJECT for commercial Stage-0** unless separate commercial license is obtained from Intelinair |
| **WeedMap** (ETH Zurich ASL) | ETH Zurich Research Collection (`doi:10.3929/ethz-c-000788571`) | 2018 | **Free for academic/research/non-commercial use** | **NO** (requires contacting ETH Zurich ASL for commercial license) | Restricted | Cite Sa et al. (2018) | UAV multispectral orthomosaics & tiles | **REJECT for commercial Stage-0** unless commercial license is negotiated |

### Unverified / Rejected Summary
- **Approved for research prototyping (verify exact DOI/mirror terms at download):** `PlantDoc`, `RiceLeafDiseaseBD`, `Rice Leaf Disease Image Samples (Sethy et al.)`, `EuroSAT`, and **filtered** `Open Images V7` (CC BY 2.0 attribution retained).
- **Conditional / Legal review before commercial use:** `PlantVillage` (CC BY-SA 3.0 vs CC0 ambiguity across mirrors), `COCO 2017` (many Flickr NC images).
- **Restricted to non-commercial / academic research:** `Agriculture-Vision`, `WeedMap`.

---

## 2. Dataset Coverage Matrix

| Required Stage-0 Category | PlantDoc | RiceLeafDiseaseBD / Sethy | PlantVillage | Open Images V7 | EuroSAT | Dedicated UAV / Field Capture | Coverage Status |
|---|:---:|:---:|:---:|:---:|:---:|:---:|---|
| Rice healthy leaves (close-up) | — | **Yes** | — | — | — | Optional | **Covered (verify DOI & no Copallin overlap)** |
| Rice diseased leaves (close-up) | — | **Yes** | — | — | — | Optional | **Covered (verify DOI & no Copallin overlap)** |
| Tomato healthy leaves (close-up) | **Yes** | — | Yes *(lab)* | — | — | Optional | **Covered (prefer field PlantDoc over lab)** |
| Tomato diseased leaves (close-up) | **Yes** | — | Yes *(lab)* | — | — | Optional | **Covered (note: verify `Verticillium_Wilt` count!)** |
| **Wide / aerial green crop canopies** | — | — | — | Partial | Partial *(low-res satellite)* | **REQUIRED** | **CRITICAL GAP** (only restricted academic UAV sets identified so far; need CC-BY/self-captured RGB drone/aerial field photos) |
| **Distant agricultural field scenes** | — | — | — | Partial | — | **REQUIRED** | **GAP** (add CC-BY/self-captured horizontal wide-field & horizon photos) |
| Other crop leaves (species-agnostic check) | **Yes** | — | Yes | Partial | — | Optional | **Covered** |
| Non-leaf objects (UI, people, tools, buildings) | — | — | — | **Yes** | — | — | **Covered** |
| Difficult natural backgrounds / lighting | **Yes** | **Yes** | — | **Yes** | — | Recommended | **Partially Covered** (more Bangladesh field lighting needed) |
| Low-quality / ambiguous (`HOLD_REVIEW`) | — | — | — | — | — | **REQUIRED** | **GAP** (must curate during annotation from real field uploads + controlled blur) |

---

## 3. Missing Categories (Must Be Solved Before Training)

1. **Commercially usable RGB aerial/drone green crop canopy images (`UNSUITABLE_IMAGE`):** Both `Agriculture-Vision` and `WeedMap` carry non-commercial/academic restrictions. Needed options:
   - Capture or license original Bangladesh/regional drone & high-angle field photos (explicit ownership/license).
   - Search Wikimedia Commons / OpenDroneMap sample datasets for verified **CC0 / CC BY 4.0** RGB orthomosaic tiles (check each file's license individually before ingesting).
2. **Horizontal wide-field & distant-harvest scenes:** Filter `Open Images V7` for agricultural landscape labels (`Field`, `Farmland`, `Plantation`, `Rice paddy`, `Farm`) and manually verify framing, supplemented by own field captures.
3. **Real field `Tomato__Verticillium_Wilt` close-up leaves:** Check actual class counts inside `PlantDoc` / licensed repositories before splitting so diseased-leaf FRR can be measured per class.
4. **Ambiguous / `HOLD_REVIEW` set:** Must be tagged during human review (never fabricated).

---

## 4. Recommended Google Drive Storage Design (Outside Git)

Never store raw archives or extracted image corpora inside `D:\agro-ai-java-project` or `D:\agro-ai-java-project-model-integration`.

```text
Google Drive/AgroAI_Datasets/
├── 00_manifests/
│   ├── dataset_registry.csv              # Source URLs, versions, license PDFs/snapshots, DOIs
│   ├── stage0_master_manifest.csv        # All images (schema below)
│   └── locked_splits_checksums.sha256    # Immutable checksums for val & locked_test
├── 01_raw_archives/                      # Untouched original downloads (READ-ONLY)
│   ├── plantdoc_2020/
│   ├── rice_leaf_disease_bd/
│   ├── rice_sethy_mendeley/
│   ├── open_images_v7_subset/
│   ├── eurosat_rgb/
│   └── internal_aerial_field_captures/
├── 02_extracted_readonly/                # Extracted originals (never edited in place)
├── 03_curated_stage0/
│   ├── suitable_leaf/
│   ├── unsuitable_aerial_canopy/
│   ├── unsuitable_wide_field/
│   ├── unsuitable_nonleaf/
│   └── hold_review/
├── 04_splits/
│   ├── train/
│   ├── val/
│   └── locked_test/                      # Single-pass evaluation only; never train/tune
└── 05_licenses_and_citations/            # Saved screenshots/copies of license pages & DOIs
```

### Capacity Assessment Requirement
Before downloading or extracting any archive:
- Check available Google Drive quota and local scratch disk space.
- Download **only curated subsets** for large corpora (e.g., use Open Images V7 class-filtered downloaders instead of pulling the full ~500+ GB dataset).
- Keep `01_raw_archives/` intact for reproducibility and license provenance.

### Required Manifest Schema (`stage0_master_manifest.csv`)

| Column | Description |
|---|---|
| `image_id` | Stable unique ID (e.g., `stg0_<source>_<seq>`) |
| `source_dataset` | Canonical source name (e.g., `plantdoc`, `rice_leaf_disease_bd`) |
| `source_version` | Exact dataset version, release tag, or DOI |
| `original_filename` | Preserved untouched filename from the source archive |
| `license` | Exact license string (e.g., `CC-BY-4.0`, `CC-BY-2.0`, `MIT+Copernicus`) |
| `source_url` | Official download/DOI/image page URL |
| `SHA256` | Full SHA-256 checksum of original image bytes (exact dedup) |
| `proposed_label` | `SUITABLE_LEAF_IMAGE` \| `UNSUITABLE_IMAGE` \| `HOLD_REVIEW` |
| `parent_image_id` | Original image ID (for augmented/cropped variants; empty for originals) |
| `split_group` | Capture session / source flight / photographer group ID (prevents leakage) |
| `verification_status` | `PENDING_REVIEW` \| `VERIFIED` \| `CONFLICT_QUARANTINED` \| `EXCLUDED_LOCKED_RESERVE` |

*(Optional helpful columns recommended: `phash`, `crop_hint`, `disease_hint`, `sub_category`, `split`, `reviewer_1`, `reviewer_2`.)*

---

## 5. Download Priorities

1. **Priority 1 (Immediate once Drive space confirmed):**
   - `RiceLeafDiseaseBD` (Mendeley DOI) + `Rice Leaf Disease Image Samples` (Sethy et al., Mendeley DOI) — verify exact CC BY 4.0 DOI page and deduplicate against any known Copallin filenames/hashes.
   - `PlantDoc` (`pratikkayal/PlantDoc-Dataset`, CC BY 4.0) — close-up field Tomato & other crop leaves.
2. **Priority 2 (Negative aerial/field & non-leaf coverage):**
   - Filtered `Open Images V7` subset (non-leaf objects + agricultural wide-field scenes; preserve CC BY 2.0 URLs & attributions).
   - `EuroSAT` RGB subset (`AnnualCrop`, `Pasture`, `Forest` — MIT + Copernicus attribution).
   - **Self-captured / CC-BY verified UAV & wide-field green canopy photos** (specifically targeting the `aerial-crop-field.jpg` failure mode).
3. **Priority 3 (Only if needed after legal review):**
   - `PlantVillage` (only after resolving CC BY-SA 3.0 vs CC0 on the exact chosen upstream source).
4. **Do NOT download for commercial Stage-0:**
   - `Agriculture-Vision`, `WeedMap` (non-commercial/academic unless separate commercial license acquired), unfiltered `COCO 2017` (Flickr NC images).

---

## 6. Risks and Limitations

1. **No commercial-ready RGB UAV dataset confirmed yet:** Without dedicated CC0/CC-BY or owned aerial/drone green canopy images, the primary `aerial-crop-field.jpg` failure mode cannot be reliably solved and validated.
2. **License drift on mirrors:** Kaggle/HuggingFace mirrors sometimes mislabel licenses (e.g., `PlantVillage`). Always verify and archive the **primary upstream DOI or repository license page**.
3. **Flickr image availability & compliance:** Both `COCO` and `Open Images` rely on Flickr URLs; individual images may be deleted or carry upstream copyright disputes.
4. **Overlap with V3.1 locked reserves:** External rice/tomato datasets may share popular source images with `copallin_rice_test` or `tricrop_locked_tomato_reserve`. Mandatory SHA-256 + pHash screening against locked reserves is required before training.

---

## 7. Final Sourcing Recommendation

**Status: `PARTIALLY READY — NOT YET APPROVED FOR STAGE-0 TRAINING`**

- **Proceed** to verify exact Mendeley DOIs and confirm Google Drive capacity for Priority 1 & Priority 2 downloads (`PlantDoc`, `RiceLeafDiseaseBD`, Sethy et al., `EuroSAT`, filtered `Open Images V7`).
- **Hold training** until a commercially clean, dedicated **wide/aerial green crop canopy** image set (owned/captured or verified CC0/CC-BY RGB images) is sourced and added to the manifest.
- **No datasets are approved as legally cleared for commercial deployment** solely from secondary mirror listings; save each primary source's license snapshot inside `05_licenses_and_citations/` before ingestion.
