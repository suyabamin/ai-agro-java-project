# AgroAI M9 — Job Application, Assignment & Farmer Field Visibility Report

**Date:** 2026-11-29  
**Repository:** `D:\agro-ai-java-project`  
**Branch:** `main`  
**Preserved Commits:** `553c08b`, `22ef56d`  

---

## 1. Application HTTP 400 Root Cause

- **Exact Affected Endpoint:** `POST /api/v1/jobs/{jobId}/applications` (`ApplicationController.applyForJob` -> `CreateApplicationRequest`)
- **Root Cause:**
  1. `ApplyJobModal.tsx` and `CreateApplicationPayload` (`frontend/src/types/job.ts`) sent mismatched field names (`experienceYears`, `relevantSkills`, `earliestStartDate`) instead of the backend `CreateApplicationRequest` DTO fields (`relevantExperience`, `skills`, `availability`).
  2. `ApplyJobModal.tsx` allowed submitting blank or `< 10` character `coverLetter` values (sending `coverLetter: undefined` when empty), which failed `@NotBlank` / `@Size(min = 10, max = 3000)` validation in `CreateApplicationRequest.java` and returned HTTP `400` (`MethodArgumentNotValidException`).
  3. `ApplyJobModal.tsx` displayed `err.message` (`"Request failed with status code 400"`) instead of extracting `response.data.message`, hiding the actual validation error.
  4. `ApplicationDetailModal.tsx` and `JobApplication` TypeScript interface read `experienceYears` / `relevantSkills` instead of `relevantExperience` / `skills` / `availability` returned by `JobApplicationResponseDTO.java`.

---

## 2. Sanitized Request & Response

**Before Fix (`POST /api/v1/jobs/{jobId}/applications`):**
```json
{
  "coverLetter": "short",
  "experienceYears": 3,
  "relevantSkills": ["cultivation"],
  "expectedSalary": 900,
  "earliestStartDate": "2026-12-01T00:00:00.000Z"
}
```
Response (`400 Bad Request`):
```json
{
  "success": false,
  "data": null,
  "message": "Validation failed: coverLetter: Cover letter must be between 10 and 3000 characters",
  "requestId": "<uuid>",
  "timestamp": "<iso-timestamp>"
}
```

**After Fix (`POST /api/v1/jobs/{jobId}/applications`):**
```json
{
  "coverLetter": "Experienced paddy field instructor ready to start immediately.",
  "relevantExperience": "3 years of experience",
  "skills": ["cultivation"],
  "expectedSalary": 900,
  "availability": "Available from 2026-12-01"
}
```

---

## 3. Files Changed

### Frontend
- [ApplyJobModal.tsx](file:///d:/agro-ai-java-project/frontend/src/components/recruitment/ApplyJobModal.tsx) — Aligned request payload to `CreateApplicationRequest` (`coverLetter`, `relevantExperience`, `skills`, `expectedSalary`, `availability`), added client-side validation (`coverLetter >= 10` chars, `expectedSalary >= 0`), and surfaced backend messages via `getApiErrorMessage`.
- [ApplicationDetailModal.tsx](file:///d:/agro-ai-java-project/frontend/src/components/recruitment/ApplicationDetailModal.tsx) — Displayed `relevantExperience`, `skills`, and `availability` from `JobApplicationResponseDTO` (with fallback to legacy fields).
- [job.ts](file:///d:/agro-ai-java-project/frontend/src/types/job.ts) — Updated `CreateApplicationPayload` and `JobApplication` interfaces to match backend DTOs.
- [applicationService.test.ts](file:///d:/agro-ai-java-project/frontend/src/services/applicationService.test.ts) — Updated `applyForJob` test payload to match `CreateApplicationPayload`.
- [FarmerFieldsPage.tsx](file:///d:/agro-ai-java-project/frontend/src/pages/FarmerFieldsPage.tsx) — Used `getApiErrorMessage` instead of raw `err.message`.
- [FarmerDashboardPage.tsx](file:///d:/agro-ai-java-project/frontend/src/pages/FarmerDashboardPage.tsx) — Removed silent `.catch(() => ({ data: { items: [] } }))` on `fetchMyActiveAssignments()` and surfaced errors via `getApiErrorMessage`.

### Backend
- [FirestoreFieldAssignmentRepository.java](file:///d:/agro-ai-java-project/backend/src/main/java/com/agroai/repository/FirestoreFieldAssignmentRepository.java) — Updated `findActiveAssignmentsByFarmerPage`, `findAssignmentsByFarmerPage`, `findAssignmentsByFieldPage`, and `findAssignmentsByFarmPage` in live Firestore mode to query using a single-field equality filter (`queryBySingleEquality`) and filter/paginate via `memoryPage` instead of combining `.whereEqualTo(...)` + `.orderBy(FieldPath.documentId())` which required undeployed composite indexes.
- [ApplicationControllerIntegrationTest.java](file:///d:/agro-ai-java-project/backend/src/test/java/com/agroai/controller/ApplicationControllerIntegrationTest.java) — Added `[API-APP-09]` test verifying HTTP `400` on short `coverLetter` and negative `expectedSalary`.

---

## 4. Assignment Creation & Farmer Field Visibility Root Cause

- **Assignment Creation (`POST /api/v1/farms/{farmId}/fields/{fieldId}/assignments`):** `FieldAssignmentService.createAssignment` writes `field_assignments` documents with `farmerId`, `farmerUid`, `farmerSafeUid`, `status = "ACTIVE"`, `farmId`, and `fieldId` inside a Firestore transaction, plus an `active_field_assignment_locks` lock document.
- **Farmer Field Visibility Root Cause (`GET /api/v1/farmers/me/assignments`):**
  1. `FirestoreFieldAssignmentRepository.findActiveAssignmentsByFarmerPage` previously queried `.whereEqualTo("farmerSafeUid", safeUid).whereEqualTo("status", "ACTIVE").orderBy(FieldPath.documentId())`.
  2. Firestore requires a composite index `(farmerSafeUid ASC, status ASC, __name__ ASC)` for that query, which is **not** in `firestore.indexes.json` and not deployed on `agroai-dev`. Live Firestore threw `FAILED_PRECONDITION: The query requires an index` -> `DatabaseUnavailableException` -> HTTP `503`.
  3. `FarmerDashboardPage.tsx` silently caught that failure (`catch(() => ({ data: { items: [] } }))`), displaying 0 assigned fields with no error.
  4. Switching live assignment page queries to single-field equality (`whereEqualTo("farmerSafeUid", safeUid)`) + in-memory `ACTIVE` filtering and cursor sorting eliminates the composite index dependency immediately while preserving exact pagination and `ACTIVE`-only semantics.

---

## 5. Authorization & Persistence Verification

- **Firestore & Admin SDK:** `GET /api/v1/health/firebase` -> `status: "UP"`, `sdkInitialized: true`, `firestoreStatus: "INITIALIZED"` (`agroai-dev`).
- **Authorization Rules Preserved:**
  - `FarmerWorkspaceController.getMyAssignedField` keeps `@PreAuthorize("@fieldSecurity.hasFieldAccess(authentication, #fieldId)")` and `@RequiresRevocationCheck`.
  - `FieldSecurityEvaluator` enforces `AssignmentStatus.ACTIVE`, active user profile, active farm, and active field.
  - Existing `FarmerWorkspaceControllerIntegrationTest` (`[API-FARMER-01..05]`) verifies `200` for assigned active fields and `403` for unassigned or released fields.

---

## 6. Test Results

| Suite | Command | Result | Details |
|---|---|---|---|
| **Frontend Unit Tests** | `npm test -- --run` | **PASS** | `17` files, `128/128` passed (`0` failures). |
| **Frontend Build** | `npm run build` | **PASS** | `tsc -b && vite build`, `218` modules, `0` errors. |
| **Backend Unit & Integration Tests** | `.\mvnw.cmd test` | **PASS** | `304` tests run, `0` failures, `0` errors, `0` skipped (`BUILD SUCCESS`). |
| **Authenticated Farmer/Owner Browser E2E** | — | **AUTH_REQUIRED / NOT TESTED** | No interactive Firebase Farmer & Owner user credentials available in this session; mock tokens were intentionally not used. |

---

## 7. Remaining Limitations

- Live end-to-end verification of `Farmer -> Apply -> Owner -> Assign -> Farmer /farmer/fields` with real Firebase sign-in sessions in the browser remains **AUTH_REQUIRED** until tested with real Farmer and Owner accounts.

**Final Decision:** **CONDITIONALLY FIXED** *(all automated tests, builds, and contract/index-query fixes are verified; live authenticated Farmer→Owner browser E2E requires real Firebase sign-in).*
