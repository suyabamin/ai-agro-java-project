# AgroAI M7 — Independent Role & Notification Fetcher Security and Live QA Audit Report

**Date:** 2026-11-29
**Audited Baseline Commit:** `e99fe00` (preserved)
**Final Decision:** **CONDITIONALLY ACCEPTED**

---

## 1. Confirmed Findings

### Role Authorization & Privilege Escalation
- **Authoritative Role Derivation (`UserService.java`):**
  - `FARM_OWNER` and `FARM_MANAGER` are derived exclusively from active `farm_members` documents (`FarmMembershipRepository.findActiveMembershipsByUser`).
  - Client-submitted `rolePreference` (`OWNER` | `FARMER`) during `POST /api/v1/users/me/initialize` is stored only in `authorizationMetadata.primaryRole` as a workspace UI preference and **never** grants `FARM_OWNER`, `FARM_MANAGER`, or any farm-level permission.
  - Active field assignments grant `FARMER` only when the user is not an Owner/Manager and never grant Owner privileges.
- **Frontend Route Enforcement (`AuthContext.tsx`, `ProtectedRoute.tsx`, `App.tsx`, `DashboardLayout.tsx`):**
  - `localStorage` `agroai_perspective` is cleared on startup and `setPerspective` has been removed.
  - `ProtectedRoute` renders a loading state while `AuthContext` resolves `getMe()`, preventing wrong-dashboard flash.
  - `/dashboard/*` requires `requiredRole="owner"` and `/farmer/*` requires `requiredRole="farmer"`, preventing URL-based cross-role access.

### Notification Reliability & Race Condition Fix
- **Recipient Isolation:** `NotificationController` derives `recipientUid` exclusively from `@AuthenticationPrincipal FirebaseUserDetails`. Individual `markAsRead` verifies `recipientUid.equals(n.getRecipientUid())`; `markAllAsRead` scopes strictly to `recipientSafeUid`.
- **Stale Response Fix (`useNotifications.ts`):** Audit identified that concurrent `fetchUnreadCount()` or `refresh()` calls could overwrite optimistic `markAsRead` / `markAllAsRead` state if an older request resolved later. Added a monotonic `requestSeqRef` sequence guard so stale responses are discarded.
- **Cleanup:** `focus` listener and `setInterval` timer are cleaned up in `useEffect` return.

---

## 2. Security Vulnerabilities
- **Critical / High:** None identified.
- **Verified Negative Controls:**
  - Submitting `rolePreference: "OWNER"` returns only `["GENERAL_USER"]` (`[M7-SEC-01]`).
  - Submitting `rolePreference: "ADMIN"` is rejected with `400 Bad Request` (`[M7-SEC-03]`).
  - Non-recipient cannot mark another user's notification as read (`NotificationControllerIntegrationTest`).
  - Unauthenticated requests to `/api/v1/users/me/notifications`, `/unread-count`, and `/users/me` return `HTTP 401` on live server `:8080`.

---

## 3. Performance Risks (Firestore Query & Pagination)
- **Current Implementation (`FirestoreNotificationRepository.java`):**
  - Uses single-field equality (`whereEqualTo("recipientSafeUid", safeUid)`) + in-memory sort by `createdAtEpochMs DESC` + cursor slicing.
  - **Benefit:** Works immediately on live `agroai-dev` without requiring composite index deployment (avoiding HTTP 503).
  - **Risk:** Reads all notifications for the recipient on each `list` and `unread-count` call (`O(N)` reads per poll). Acceptable for `< 200` notifications/user, but will increase Firestore read cost and memory usage at scale.
- **Mitigation Prepared (Not Deployed):** `firestore.indexes.json` already includes `(recipientSafeUid ASC, createdAtEpochMs DESC, __name__ DESC)` for future indexed `.orderBy().limit()` migration after explicit deployment approval.

---

## 4. Event Dispatch Reliability
- `JobApplicationService` and `FieldAssignmentService` dispatch notifications via `NotificationService.tryNotify(...)` after the primary transaction commits.
- Failures are caught and logged at `WARN` level without breaking the primary business transaction.
- **Limitation:** Because dispatch is best-effort post-commit without a persistent transactional outbox, a transient Firestore outage during `tryNotify` will drop that notification without automatic retry. Implementing a Firestore transactional outbox + scheduled retry worker is recommended if guaranteed delivery is required.

---

## 5. Automated Test Evidence
| Suite | Command | Result | Details |
|---|---|---|---|
| Backend Maven | `.\mvnw.cmd test` | **PASS** | **313 tests run, 0 failures, 0 errors, 0 skipped** (01:05 min), including `UserControllerTest` (`M7-SEC-01..03`), `NotificationServiceTest` (4 tests incl. pagination stability & concurrent `markAsRead`), and `NotificationControllerIntegrationTest` |
| Frontend Unit | `npm test -- --run` | **PASS** | **19 test files, 136 tests passed** (13.27s) |
| Frontend Build | `npm run build` | **PASS** | `tsc -b && vite build` succeeded in 2.55s |

---

## 6. Live Runtime & Blocked Checks
- **PASS (Live Services):**
  - `http://localhost:8080/api/v1/health` -> `200 UP`
  - `http://localhost:8080/api/v1/health/firebase` -> `200 UP` (`agroai-dev`, Firebase Admin SDK initialized)
  - `http://localhost:8000/health` -> `200 UP` (`agroai-ai-service`)
  - `http://127.0.0.1:5173/` -> `200 OK`
  - Unauthenticated live API calls (`/api/v1/users/me/notifications`, `/unread-count`, `/users/me`) -> `HTTP 401`
- **AUTH_REQUIRED / NOT VERIFIED (Blocked):**
  - Live authenticated browser QA with real Firebase Owner and Farmer accounts (job application -> owner notification -> status update -> field assignment -> farmer notification -> mark read -> cross-user isolation) could not be executed because real Firebase credentials were not provided in the session.

---

## 7. Deployment Prerequisites & Recommended Next Steps
1. Execute live authenticated browser QA with real Owner and Farmer Firebase accounts to promote from **CONDITIONALLY ACCEPTED** to **FULLY ACCEPTED**.
2. When approved, deploy `firestore.rules` and `firestore.indexes.json` to `agroai-dev`, then optionally switch `FirestoreNotificationRepository` to server-side `.orderBy("createdAtEpochMs", DESCENDING).limit(...)` + Firestore aggregation `count()`.
3. Consider a transactional outbox if guaranteed notification delivery on transient Firestore errors is required.
