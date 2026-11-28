# AgroAI — Git Commit & Change Organization Audit Report

**Date:** 2026-11-29  
**Branch:** `main`  
**Previous Baseline HEAD (before M10/M7/M8):** `204f27b`  
**Implementation HEAD:** `0f39f6e`  
**Commits Audited:** 3 implementation commits (`e99fe00`, `d02d52f`, `0f39f6e`) + this audit report commit

---

## 1. Committed Milestones

| Commit hash | Commit message | Files changed | Purpose | Verification |
|---|---|---|---|---|
| `e99fe00` | `implement role-based dashboard routing and active notification fetcher` | 34 | Role-based dashboard isolation (`UserService`, `AuthContext`, `ProtectedRoute`, `DashboardLayout`, `LoginPage`, `RegistrationPage`), Notification REST API & Firestore repo (`NotificationController`, `NotificationService`, `FirestoreNotificationRepository`), event producers (`JobApplicationService`, `FieldAssignmentService`), frontend notification service/hook/UI, prepared rules/indexes, and unit/integration tests | Backend Maven `308/308 PASS`; Frontend `136/136 PASS` + Vite build `PASS` |
| `d02d52f` | `m7 security qa audit negative tests and stale response guard` | 5 | M7 security audit fixes: monotonic `requestSeqRef` stale-response guard in `useNotifications.ts`, negative privilege-escalation tests (`M7-SEC-01..03` in `UserControllerTest`), pagination stability & concurrency tests (`NotificationServiceTest`), and M7 QA report | Backend Maven `313/313 PASS`; Frontend `136/136 PASS` + Vite build `PASS` |
| `0f39f6e` | `m8 implement indexed notification queries and transactional outbox` | 22 | M8 scalability & reliability: feature-flagged indexed Firestore queries + `.count()` aggregation (`FirestoreNotificationRepository`), transactional outbox (`NotificationOutbox`, `FirestoreNotificationOutboxRepository`, `NotificationOutboxWorker` with lease fencing, exponential backoff, `DEAD_LETTER`), atomic event producer integration, prepared rules/indexes, and M8 tests/docs | Backend Maven `321/321 PASS` (in-memory mode); Frontend `136/136 PASS` + Vite build `PASS` |
| `2606e05..3c29d53` | One-file-per-commit hardening series (19 commits) | 1 per commit | API validation (`NotificationController`, `GlobalExceptionHandler`), service/repo guards (`NotificationService`, `FirestoreNotificationRepository`), backoff overflow fix (`NotificationOutboxWorker`), DTO traceability (`NotificationResponseDTO`), frontend accessibility & stale-response guards (`NotificationBell`, `NotificationPanel`, `useNotifications`, `notificationService`), rules/unit/integration tests, and M8 docs | Backend Maven `325/325 PASS` (in-memory mode); Frontend `136/136 PASS` + Vite build `PASS` |

---

## 2. Remaining Uncommitted Files (Preserved Unstaged)

All remaining modified/untracked files in `git status --short` are pre-existing unrelated user changes and were intentionally left unstaged:
- Modified (`M`): `frontend/index.html`, `frontend/src/components/farm/CreateFarmModal.tsx`, `frontend/src/components/farm/FarmMembersModal.tsx`, `frontend/src/components/farm/FarmSwitcher.tsx`, `frontend/src/components/ui/StatusBadge.tsx`, `frontend/src/pages/MyApplicationsPage.tsx`
- Untracked (`??`): `ai-service/app/models/__init__.py`, `design/`, `docs/audit/FINAL_LIVE_ACCEPTANCE_REPORT.md`, `docs/audit/LOCAL_OLD_VERSION_DIAGNOSIS_REPORT.md`, `docs/reports/DISEASE_MODEL_FINAL_RUNTIME_VERIFICATION.md`, `frontend/src/components/common/LanguageToggle.tsx`, `frontend/src/components/common/ThemeToggle.tsx`, `frontend/src/context/LanguageContext.tsx`, `frontend/src/context/ThemeContext.tsx`, `frontend/src/i18n/`, `skills/unslop/`

---

## 3. Safety & Environment Status
- **`MEMORY.md`:** Untouched (`git status --short MEMORY.md` empty).
- **Secrets / `.env`:** None staged or committed.
- **History:** Preserved (`204f27b`, `e99fe00`, `d02d52f`, `0f39f6e` intact; no reset, rebase, or amend).
- **Deployment status:** NOT DEPLOYED (Firestore rules/indexes prepared locally only).
- **Push status:** NOT PUSHED.
- **Live Firebase / Authenticated Browser QA:** NOT VERIFIED (automated backend tests ran in in-memory mode `agroai.firebase.enabled=false`; authenticated browser QA requires real Firebase credentials).
