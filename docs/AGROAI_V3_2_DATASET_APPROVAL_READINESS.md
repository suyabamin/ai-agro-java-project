# AgroAI V3.2 Stage-0 Dataset Approval Readiness Report

**Date:** 2026-12-25  
**Worktree:** `D:\agro-ai-java-project-model-integration` (`feature/agroai-seven-model-integration`)  
**Protected Original Repo:** `D:\agro-ai-java-project` (`main` @ `5299ac79e883975c886fd8739e48ed09cbcecf5f`, untouched)  
**Predecessor Docs:** [AGROAI_V3_2_STAGE0_DATASET_PLAN.md](file:///D:/agro-ai-java-project-model-integration/docs/AGROAI_V3_2_STAGE0_DATASET_PLAN.md), [AGROAI_V3_2_DATASET_SOURCING_AUDIT.md](file:///D:/agro-ai-java-project-model-integration/docs/AGROAI_V3_2_DATASET_SOURCING_AUDIT.md)  
**Deliverable Type:** Legal-evidence verification, RGB aerial sourcing, storage assessment, and ingestion approval matrix (no downloads into Git, no training, no model or code changes)

---

## 1. Verified Upstream License Evidence (Checked 2026-12-25)

| Dataset | Official URL & DOI / Version | Exact License | Commercial Training | Redistribution | Attribution & Derivative Obligations | Image-Level Caveat | Evidence Basis |
|---|---|---|---|---|---|---|---|
| **PlantDoc** | `github.com/pratikkayal/PlantDoc-Dataset` (CoDS-COMAD 2020) | **CC BY 4.0** | Yes | Yes (with attribution) | Cite Singh et al. (2020), link license, state modifications | Repository README/LICENSE covers dataset release; archive LICENSE file at download | Official GitHub repo license & paper |
| **RiceLeafDiseaseBD** | Mendeley Data — DOI `10.17632/86s4jzj2m4.3` (v3; prior v1/v2) | **CC BY 4.0** | Yes | Yes (with attribution) | Cite Mendeley DOI & authors, link CC BY 4.0, note changes | Self-collected Bangladesh field smartphone photos | Mendeley Data DOI record (`data.mendeley.com`) |
| **Rice Leaf Disease Image Samples (Sethy et al.)** | Mendeley Data — DOI `10.17632/fwcj7stb8r.2` (v2) | **CC BY 4.0** | Yes | Yes (with attribution) | Cite Sethy et al. + DOI, link CC BY 4.0, note changes | Verify exact archive contents & check overlap with locked `copallin_rice_test` | Mendeley Data DOI record (`data.mendeley.com`) |
| **EuroSAT** | `github.com/phelber/EuroSAT` / Zenodo (Sentinel-2) | **MIT License** (repo/packaging) + **Copernicus Sentinel Data Terms** | Yes (with attribution) | Yes (with attribution) | Cite Helber et al. + Copernicus Sentinel open-access notice | Satellite RGB/MS tiles — **NOT equivalent** to ordinary RGB UAV photographs | Official GitHub repo & Zenodo |
| **Open Images V7** | Google Open Images V7 official site / GitHub | Annotations: **CC BY 4.0**; Images: **CC BY 2.0** (Flickr) | Yes with compliance caveat | Cautious (per-image CC BY 2.0 attribution required) | Credit Google (annotations) + original Flickr photographers | Google supplies Flickr images "as-is" without warranty; retain source URL & photographer ID per image | Official Open Images license terms |
| **PlantVillage** | `github.com/spMohanty/PlantVillage-Dataset` (2016) | **Unresolved ambiguity:** CC BY-SA 3.0 (original/HF links) vs. CC0 claimed on some mirrors | Conditional | Conditional (ShareAlike if BY-SA 3.0) | Cite Mohanty et al. (2016) | Lab-only backgrounds; exact upstream license must be archived before commercial use | Mirror inconsistency |
| **COCO 2017** | `cocodataset.org` (2017 train/val) | Annotations: **CC BY 4.0**; Images: **Flickr Terms of Use** (many **NC**) | **NO** (unfiltered) | **NO** blanket right | Individual Flickr photographer licenses | Annotation license does **NOT** cover underlying photos | `cocodataset.org/terms` |

---

## 2. RGB Aerial / Wide Agricultural Canopy Dataset Findings (Commercial-Friendly)

Unlike `Agriculture-Vision` and `WeedMap` (both **REJECT** for commercial use due to research/non-commercial terms), the following real **RGB UAV/drone** agricultural canopy datasets carry explicit permissive licenses:

| Dataset | Official Source / DOI | License | Content & Relevance to `aerial-crop-field.jpg` | Status |
|---|---|---|---|---|
| **Dataset of Annotated Rice Panicle Image from Bangladesh** | Mendeley Data — DOI `10.17632/ndb6t28xbk.4` (v4) | **CC BY 4.0** | High-res **4K RGB drone imagery** of Bangladesh rice field canopies (directly matches target region & failure mode) | **APPROVED (pending snapshot & size check)** |
| **RiceTagosodes-DB (Aerial Rice Crops)** | Mendeley Data — DOI `10.17632/rpth9tp4rh.1` (v1) | **CC BY 4.0** | **1,227 high-resolution RGB drone/aerial images** of rice crops (empty, rice, sogata) | **APPROVED (pending snapshot & size check)** |
| **UAV Imagery Dataset for Paddy Rice Panicle Detection** | Zenodo — DOI `10.5281/zenodo.4432128` (Wang & Lyu) | **CC BY 4.0** | High-res RGB UAV paddy rice field imagery (DJI Mavic Pro) with multi-resolution tiles (`128/256/512`) | **APPROVED (pending snapshot & size check)** |
| **Aligned RGB & Multispectral UAV Imagery (Weedy Rice)** | Mendeley Data (`data.mendeley.com`) | **CC BY 4.0** | 734 RGB UAV rice field images (DJI Mavic 3 Multispectral); use **RGB stream only** | **HOLD** (record exact DOI before download) |
| **OpenDroneMap Sample Agricultural Datasets (`odm_data_seneca` etc.)** | `github.com/OpenDroneMap/odm_data_seneca` / `opendronemap.org/datasets/` | **CC0-1.0** (`odm_data_seneca`); varies per repo | RGB drone field flights; inspect each dataset's `LICENSE` file individually | **HOLD** (per-repo license check required) |

> **Important Distinction:** `EuroSAT` (Sentinel-2 satellite tiles) is tracked strictly as a **secondary overhead texture negative** and must **never** be treated as equivalent to RGB drone/UAV crop canopy photos.

---

## 3. Source-by-Source Approval Matrix

| Source | Category Role | Status | Exact Gate Condition Before Ingestion |
|---|---|---|---|
| **PlantDoc** | `SUITABLE_LEAF_IMAGE` (Tomato + other field leaves) | **APPROVED** | Archive GitHub `LICENSE` snapshot; screen for overlap with V3.1 locked Tomato reserve |
| **RiceLeafDiseaseBD** (`10.17632/86s4jzj2m4.3`) | `SUITABLE_LEAF_IMAGE` (Bangladesh Rice healthy/diseased) | **APPROVED** | Archive Mendeley DOI page snapshot; screen for overlap with locked `copallin_rice_test` |
| **Sethy et al. Rice Leaf Disease** (`10.17632/fwcj7stb8r.2`) | `SUITABLE_LEAF_IMAGE` (Rice diseased) | **APPROVED** | Archive Mendeley DOI page snapshot; deduplicate vs `RiceLeafDiseaseBD` & locked reserves |
| **Bangladesh Annotated Rice Panicle Drone** (`10.17632/ndb6t28xbk.4`) | `UNSUITABLE_IMAGE` (RGB UAV rice canopy) | **APPROVED** | Confirm archive size vs Google Drive quota; verify framing is canopy (not close-up panicle crop) |
| **RiceTagosodes-DB** (`10.17632/rpth9tp4rh.1`) | `UNSUITABLE_IMAGE` (RGB aerial rice canopy) | **APPROVED** | Confirm archive size vs Google Drive quota; verify license snapshot |
| **Zenodo Paddy Rice UAV** (`10.5281/zenodo.4432128`) | `UNSUITABLE_IMAGE` (RGB UAV rice canopy) | **APPROVED** | Prefer `512×512` archive only; archive Zenodo record metadata |
| **EuroSAT (RGB)** | `UNSUITABLE_IMAGE` (satellite overhead texture only) | **APPROVED (secondary)** | Label `sub_category=satellite_overhead` (separate from UAV metrics) |
| **Open Images V7 (filtered subset)** | `UNSUITABLE_IMAGE` (non-leaf objects + wide fields) | **HOLD** | Require subset downloader script that logs image-level Flickr URL, photographer attribution, and CC BY 2.0 status |
| **Aligned RGB/MS Weedy Rice (Mendeley)** | `UNSUITABLE_IMAGE` (RGB UAV canopy) | **HOLD** | Record exact DOI version string before approval |
| **OpenDroneMap Agricultural Samples** | `UNSUITABLE_IMAGE` (RGB UAV fields) | **HOLD** | Verify individual repo `LICENSE` (`CC0-1.0` / `CC-BY-4.0`) before acquisition |
| **PlantVillage** | `SUITABLE_LEAF_IMAGE` (lab only) | **HOLD** | Resolve CC BY-SA 3.0 vs CC0 ambiguity; field imagery is preferred |
| **COCO 2017** | `UNSUITABLE_IMAGE` | **REJECT** | Unfiltered archive contains Flickr NonCommercial images |
| **Agriculture-Vision** | `UNSUITABLE_IMAGE` | **REJECT** | Custom academic/non-commercial Intelinair workshop terms |
| **WeedMap** | `UNSUITABLE_IMAGE` | **REJECT** | Free for academic/non-commercial research only |

---

## 4. Remaining Category Gaps

1. **Overhead / drone Tomato crop rows (`UNSUITABLE_IMAGE`):** Current approved UAV datasets are Rice-heavy. Supplement with verified CC-BY/CC0 or self-captured RGB overhead vegetable/tomato row photos.
2. **Horizontal wide-field & distant harvest scenes:** Still need curated `Open Images V7` subset (with image-level CC BY 2.0 attribution logged) or self-captured field photos.
3. **Field `Tomato__Verticillium_Wilt` close-up leaves:** Confirm exact sample count inside `PlantDoc` after download; if scarce, source an additional CC BY 4.0 field dataset.
4. **Ambiguous / `HOLD_REVIEW` & extreme blur set:** Curate during human review; never fabricate.

---

## 5. Storage Capacity Assessment (Actual Local Measurement)

Measured on `2026-12-25` via `Get-PSDrive -PSProvider FileSystem`:

| Drive | Used (GB) | Free (GB) | Suitability for Raw Archives |
|---|---:|---:|---|
| `C:` | `159.79` | **`7.78`** | **INSUFFICIENT** for large archives |
| `D:` | `57.10` | **`10.06`** | **Tight** — use only for small temporary staging if needed; keep archives off Git |
| `F:` | `2.08` | **`0.00`** | **FULL** |
| `G:` | `10.24` | **`4.76`** | **Tight** |
| **Google Drive** | **NOT CHECKED** | **NOT CHECKED** | **Confirm quota in Google Drive UI before any download** (no Drive API/account connected in this session) |

### Decision Rule
- **Do NOT download multi-GB archives locally** onto `C:` (`7.78 GB` free) or `D:` (`10.06 GB` free).
- Acquire approved datasets directly into `Google Drive/AgroAI_Datasets/01_raw_archives/` (or a Colab runtime mounted to Google Drive) after verifying available Drive quota.
- Keep `01_raw_archives/` **read-only** and record SHA-256 checksums for every archive in `00_manifests/archive_checksums.sha256`.

---

## 6. Safe Acquisition Instructions

1. Verify Google Drive free quota (recommend **>= 25–50 GB** free before pulling UAV archives).
2. Save a PDF/screenshot/text snapshot of each official license/DOI page into `Google Drive/AgroAI_Datasets/05_licenses_and_citations/` **before** extracting files.
3. Download **only the 7 `APPROVED` sources** (start with smaller archives first: `PlantDoc`, `RiceLeafDiseaseBD`, `Sethy et al.`, `Zenodo 4432128` 512px variant).
4. Compute SHA-256 of each downloaded archive immediately; do not edit files inside `01_raw_archives/`.
5. Run exact (`SHA-256`) and near-duplicate (`pHash`) screening against all available manifests and strictly exclude any overlap with V3.1 locked test reserves.
6. Populate the 11-column manifest `stage0_master_manifest.csv` **preserving the exact schema** defined in [AGROAI_V3_2_DATASET_SOURCING_AUDIT.md](file:///D:/agro-ai-java-project-model-integration/docs/AGROAI_V3_2_DATASET_SOURCING_AUDIT.md):
   `image_id, source_dataset, source_version, original_filename, license, source_url, SHA256, proposed_label, parent_image_id, split_group, verification_status`

---

## 7. Remaining Legal & Technical Risks

- **Commercial drone-tile framing:** Panicle-detection UAV datasets may contain some tight zoomed-in crops; every sampled tile must be visually reviewed so genuine close-up leaves/panicles are not mislabeled as `UNSUITABLE_IMAGE`.
- **Google Drive quota unverified:** Downloads remain **BLOCKED** until Drive quota is confirmed.
- **Flickr CC BY 2.0 attribution burden:** For `Open Images V7`, automated URL/photographer logging is mandatory before moving from `HOLD` to `APPROVED`.
- **Locked reserve overlap:** SHA-256 / pHash verification against `copallin_rice_test` and `tricrop_locked_tomato_reserve` requires read-only access to their hash lists (if retained externally).

---

## 8. Exact Next Steps

1. Check Google Drive available storage quota.
2. Archive primary DOI/license snapshots for the 7 `APPROVED` sources into `05_licenses_and_citations/`.
3. Download the `APPROVED` archives directly into Google Drive (never into Git or tight local drives) and record SHA-256 checksums.
4. Build `stage0_master_manifest.csv` using the 11-column schema, run exact + near-duplicate + group-split checks, and adjudicate `HOLD_REVIEW` samples.
5. Only after `val` and `locked_test` splits are checksum-locked, begin Stage-0 candidate training per [AGROAI_V3_2_STAGE0_DATASET_PLAN.md](file:///D:/agro-ai-java-project-model-integration/docs/AGROAI_V3_2_STAGE0_DATASET_PLAN.md).
