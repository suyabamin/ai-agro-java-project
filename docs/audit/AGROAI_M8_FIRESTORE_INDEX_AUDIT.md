# AgroAI M8 — Firestore Composite Index Audit

**Date:** 2026-11-29  
**Repository:** `D:\agro-ai-java-project`  
**Branch:** `main` (`22ef56d`)  
**Target Firebase Project:** `agroai-dev` (from `.firebaserc`)  

---

## 1. Baseline Configuration Audit (M1)

- **`.firebaserc`:** `{"projects": {"default": "agroai-dev"}}`
- **`firebase.json`:** Points `firestore.rules` to `firestore.rules` and `firestore.indexes` to `firestore.indexes.json`.
- **`firestore.indexes.json`:** Valid JSON containing **18** composite indexes (`10` monitoring/research indexes + `8` `public_farms` indexes), `fieldOverrides: []`.
- **Firebase CLI:** `15.24.0`, active project `agroai-dev`, logged in as `suyabamins@gmail.com`.
- **Live Index Check (`firebase firestore:indexes --project agroai-dev`):** Returned `HTTP Error: 403, The caller does not have permission` for `suyabamins@gmail.com`.

---

## 2. Exact `/api/v1/public/farms` Firestore Query

**Controller:** `PublicFarmController.discoverPublicFarms` (`GET /api/v1/public/farms`)  
**Service:** `FarmService.listPublicFarms(district, division, cropType, boundedPage, boundedSize)`  
**Repository:** `FirestoreFarmRepository.listPublicProjections` (`backend/src/main/java/com/agroai/repository/FirestoreFarmRepository.java#L346-L365`):

```java
Query query = db.collection("public_farms")
        .whereEqualTo("status", "ACTIVE")
        .whereEqualTo("visibility", "PUBLIC");

if (division != null && !division.trim().isEmpty()) {
    query = query.whereEqualTo("division", division.trim());
}
if (district != null && !district.trim().isEmpty()) {
    query = query.whereEqualTo("district", district.trim());
}
if (cropType != null && !cropType.trim().isEmpty()) {
    query = query.whereArrayContains("activeCropTypes", cropType.trim().toUpperCase());
}

query = query.orderBy("registeredAt", Query.Direction.DESCENDING)
        .offset(safePage * safeSize)
        .limit(safeSize);
```

- **Collection Scope:** `COLLECTION` (`public_farms`)
- **Mandatory Equality Filters:** `status == "ACTIVE"`, `visibility == "PUBLIC"`
- **Optional Filters:** `division == <division>`, `district == <district>`, `activeCropTypes array-contains <CROP_TYPE>`
- **Sort / Pagination:** `orderBy("registeredAt", DESCENDING)` (Firestore implicitly appends `__name__ DESCENDING` for tie-breaking) with `.offset(...)` and `.limit(...)`.

---

## 3. Existing vs. Required Index Matrix (`public_farms`)

All **8** combinations of `(division?, district?, cropType?)` are required for full `/api/v1/public/farms` functionality. Every one of them is **already present and correctly ordered** in `firestore.indexes.json`:

| # | Query Filters | Local `firestore.indexes.json` Definition | Status in Local Config |
|---|---|---|---|
| 1 | `status`, `visibility` + `orderBy registeredAt DESC` | `status ASC, visibility ASC, registeredAt DESC, __name__ DESC` | **MATCH** (lines 47–52) |
| 2 | `status`, `visibility`, `division` + `orderBy registeredAt DESC` | `status ASC, visibility ASC, division ASC, registeredAt DESC, __name__ DESC` | **MATCH** (lines 53–59) |
| 3 | `status`, `visibility`, `district` + `orderBy registeredAt DESC` | `status ASC, visibility ASC, district ASC, registeredAt DESC, __name__ DESC` | **MATCH** (lines 60–66) |
| 4 | `status`, `visibility`, `division`, `district` + `orderBy registeredAt DESC` | `status ASC, visibility ASC, division ASC, district ASC, registeredAt DESC, __name__ DESC` | **MATCH** (lines 67–74) |
| 5 | `status`, `visibility`, `activeCropTypes` + `orderBy registeredAt DESC` | `status ASC, visibility ASC, activeCropTypes CONTAINS, registeredAt DESC, __name__ DESC` | **MATCH** (lines 75–81) |
| 6 | `status`, `visibility`, `division`, `activeCropTypes` + `orderBy registeredAt DESC` | `status ASC, visibility ASC, division ASC, activeCropTypes CONTAINS, registeredAt DESC, __name__ DESC` | **MATCH** (lines 82–89) |
| 7 | `status`, `visibility`, `district`, `activeCropTypes` + `orderBy registeredAt DESC` | `status ASC, visibility ASC, district ASC, activeCropTypes CONTAINS, registeredAt DESC, __name__ DESC` | **MATCH** (lines 90–97) |
| 8 | `status`, `visibility`, `division`, `district`, `activeCropTypes` + `orderBy registeredAt DESC` | `status ASC, visibility ASC, division ASC, district ASC, activeCropTypes CONTAINS, registeredAt DESC, __name__ DESC` | **MATCH** (lines 98–106) |

- **Missing local definitions:** `0`
- **Incorrect field ordering or direction:** `0`
- **Duplicate or unnecessary indexes:** `0`
- **Deployed status on `agroai-dev`:** **UNVERIFIED / BLOCKED (`403`)** via `firebase firestore:indexes`, and **MISSING IN PRACTICE** for query #1 (`GET /api/v1/public/farms` returned `503` on `/explore`).

---

## 4. Safe Deployment Plan (M3 — Awaiting Explicit Approval)

- **Exact Planned Command:**
  ```powershell
  firebase deploy --only firestore:indexes --project agroai-dev
  ```
- **Scope Guarantees:**
  - Deploys **only** `firestore.indexes.json` (`18` composite indexes).
  - Does **not** deploy `firestore.rules`, hosting, or functions.
  - Does **not** delete or modify any Firestore collections, documents, or user records.
- **Pre-Deployment Permission Blocker:**
  - Current Firebase CLI login (`suyabamins@gmail.com`) received `HTTP Error: 403, The caller does not have permission` when reading `projects/agroai-dev/databases/(default)/collectionGroups/-/indexes`.
  - Before M4 can execute, the user must either grant `suyabamins@gmail.com` Firestore Index Admin/Editor permission on `agroai-dev` or authenticate Firebase CLI with an authorized account (`firebase login --reauth`), and then explicitly approve running `firebase deploy --only firestore:indexes --project agroai-dev`.
