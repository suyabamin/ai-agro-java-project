# AgroAI V3.2 Stage-0 Dataset Acquisition Report

**Date:** 2026-12-25  
**Worktree:** `D:\agro-ai-java-project-model-integration` (`feature/agroai-seven-model-integration`)  
**Protected Original Repo:** `D:\agro-ai-java-project` (`main` @ `5299ac79e883975c886fd8739e48ed09cbcecf5f`, untouched)  
**Target External Storage:** `Google Drive/AgroAI_Disease_Model_V2/Stage0_Dataset/`  
**Overall Status:** **`BLOCKED — AWAITING GOOGLE DRIVE CONNECTION & QUOTA VERIFICATION`**

> **Strict Truthfulness Statement:** Zero datasets were downloaded, extracted, or copied into Git or local drives during this run because no authorized Google Drive connection is currently installed to verify available Drive quota.

---

## 1. Actual Storage Capacity Check

| Storage Location | Used (GB) | Free (GB) | Status |
|---|---:|---:|---|
| `C:` (local) | `159.79` | **`7.78`** | Insufficient for raw archives |
| `D:` (local) | `57.10` | **`10.06`** | Tight — do not store raw archives locally or in Git |
| `F:` (local) | `2.08` | **`0.00`** | Full |
| `G:` (local) | `10.24` | **`4.76`** | Tight |
| **Google Drive** | **NOT CHECKED** | **NOT CHECKED** | **`BLOCKED`** — No Drive plugin/account connected (`list_plugin_accounts`: none) |

### Existing Stage-0 Folder Check
- `Google Drive/AgroAI_Disease_Model_V2/Stage0_Dataset/`: **NOT CHECKED** (`BLOCKED` — requires Google Drive connection or user check in Drive UI).

---

## 2. Acquisition Plan & Archive Size Estimates

Exact byte sizes must be verified via the official download page / HTTP `HEAD` header in Google Colab or browser **immediately before downloading** (no fabricated estimates).

| Priority | Dataset | Official Source / DOI | License | Category Role | Download Status |
|---:|---|---|---|---|---|
| 1 | **PlantDoc** | `github.com/pratikkayal/PlantDoc-Dataset` | **CC BY 4.0** | `SUITABLE_LEAF_IMAGE` (Tomato + other field leaves) | `NOT DOWNLOADED` (awaiting Drive quota) |
| 1 | **RiceLeafDiseaseBD** | Mendeley `10.17632/86s4jzj2m4.3` | **CC BY 4.0** | `SUITABLE_LEAF_IMAGE` (Bangladesh Rice healthy/diseased) | `NOT DOWNLOADED` (awaiting Drive quota) |
| 1 | **Rice Leaf Disease Image Samples (Sethy et al.)** | Mendeley `10.17632/fwcj7stb8r.2` | **CC BY 4.0** | `SUITABLE_LEAF_IMAGE` (Rice diseased) | `NOT DOWNLOADED` (awaiting Drive quota) |
| 2 | **Bangladesh Annotated Rice Panicle Drone** | Mendeley `10.17632/ndb6t28xbk.4` | **CC BY 4.0** | `UNSUITABLE_IMAGE` (4K RGB UAV rice canopy) | `NOT DOWNLOADED` (awaiting Drive quota) |
| 2 | **RiceTagosodes-DB** | Mendeley `10.17632/rpth9tp4rh.1` | **CC BY 4.0** | `UNSUITABLE_IMAGE` (1,227 RGB aerial rice canopy) | `NOT DOWNLOADED` (awaiting Drive quota) |
| 2 | **UAV Paddy Rice Panicle Detection** | Zenodo `10.5281/zenodo.4432128` (`512×512` archive only) | **CC BY 4.0** | `UNSUITABLE_IMAGE` (RGB UAV paddy rice) | `NOT DOWNLOADED` (awaiting Drive quota) |
| 3 | **EuroSAT (RGB)** | `github.com/phelber/EuroSAT` / Zenodo | **MIT** + Copernicus terms | `UNSUITABLE_IMAGE` (secondary satellite texture only) | `NOT DOWNLOADED` (awaiting Drive quota) |

---

## 3. Verified License Evidence Summary

Upstream license verification was completed in [AGROAI_V3_2_DATASET_APPROVAL_READINESS.md](file:///D:/agro-ai-java-project-model-integration/docs/AGROAI_V3_2_DATASET_APPROVAL_READINESS.md). Archiving the actual license HTML/PDF/text snapshots into `05_licenses_and_citations/` is **pending Drive access**.

- **Held (`HOLD`):** `Open Images V7` (requires automated per-image Flickr CC BY 2.0 attribution logging), `Aligned RGB/MS Weedy Rice` (exact DOI pending), `OpenDroneMap` sample repos (per-repo license check), `PlantVillage` (`CC BY-SA 3.0` vs. `CC0` ambiguity).
- **Rejected (`REJECT`):** `COCO 2017` (unfiltered Flickr NC images), `Agriculture-Vision` (academic/non-commercial Intelinair workshop terms), `WeedMap` (academic/non-commercial free only).

---

## 4. Acquisition, Extraction & Verification Counts

| Metric | Count | Status |
|---|---:|---|
| Datasets downloaded | **`0`** | `BLOCKED` (Drive quota unverified) |
| Archives SHA-256 verified | **`0`** | `NOT STARTED` |
| Extracted images | **`0`** | `NOT STARTED` |
| License snapshots archived to Drive | **`0`** | `BLOCKED` (Drive access unavailable) |
| Manifest rows populated (`stage0_master_manifest.csv`) | **`0`** | `NOT STARTED` (11-column schema preserved) |

---

## 5. Required Google Drive Folder Structure (To Be Created Upon Access)

```text
Google Drive/AgroAI_Disease_Model_V2/Stage0_Dataset/
├── 00_source_archives/         # Immutable original downloads + archive_checksums.sha256
├── 01_extracted_readonly/      # Read-only extracted originals
├── 02_curation/                # Human review staging (never infer suitability from filename)
├── 03_manifests/               # stage0_master_manifest.csv (11-column schema preserved)
├── 04_splits/                  # train / val / locked_test (checksum-locked)
├── 05_licenses_and_citations/  # Saved DOI & official license snapshots
├── 06_quarantine/              # Duplicates, corrupt files, cross-class conflicts
└── 07_reports/                 # Dedup, leakage, and split audit logs
```

Preserved 11-column manifest schema:
`image_id, source_dataset, source_version, original_filename, license, source_url, SHA256, proposed_label, parent_image_id, split_group, verification_status`

---

## 6. Remaining Gaps & Exact Unblock Steps

1. **Connect Google Drive** (or verify quota manually in the Google Drive UI) and confirm free quota (`>= 25–50 GB` recommended) and whether `AgroAI_Disease_Model_V2/Stage0_Dataset/` already exists.
2. **Archive official license/DOI snapshots** into `05_licenses_and_citations/` before extracting any dataset.
3. **Download Priority 1 & Priority 2 archives directly into Google Drive** (e.g., via Google Colab mounted to Drive) and immediately compute SHA-256 checksums into `00_source_archives/archive_checksums.sha256`.
4. **Source remaining category gaps:** RGB aerial/drone **Tomato** crop rows, horizontal wide-field/distant harvest scenes, field `Tomato__Verticillium_Wilt` count verification, and human-adjudicated `HOLD_REVIEW` samples.
5. **Do not start Stage-0 training** until licensing, human labeling, exact/near-duplicate removal, and locked-reserve leakage checks are complete.

---

## 7. Protection Verification

- Protected original repo `D:\agro-ai-java-project`: untouched (`main` @ `5299ac79e883975c886fd8739e48ed09cbcecf5f`).
- No V3.1 locked test/reserve images accessed.
- No models trained, calibrated, or modified.
- No inference/ensemble code modified.
- No commits, merges, pushes, or deployments performed.
