# AgroAI — Today's One-File-Per-Commit Audit Report

**Date:** 2026-11-29  
**Branch:** `main`  
**Starting Baseline HEAD:** `ac4d006`  
**Preserved Milestone Commits:** `204f27b`, `e99fe00`, `d02d52f`, `0f39f6e`, `ac4d006`  
**New Commits Created:** 21 (strictly 1 changed file per commit)

---

## 1. Commit Series (`ac4d006..HEAD`)

| # | Commit Hash | Commit Message | Changed File (1 per commit) | Summary of Change |
|---|---|---|---|---|
| 1 | `2606e05` | `validate notification api request parameters` | `backend/src/main/java/com/agroai/controller/NotificationController.java` | Added `@Validated`, `@Min(1) @Max(50)` on `size`, and `@NotBlank` on `notificationId` |
| 2 | `953f7b1` | `surface recipient ownership error on mark-read` | `backend/src/main/java/com/agroai/service/NotificationService.java` | Validated `recipientUid`/`notificationId`, clamped `pageSize`, and distinguished ownership vs not-found on `markAsRead` |
| 3 | `2f68b5a` | `normalize empty cursor to first page` | `backend/src/main/java/com/agroai/repository/FirestoreNotificationRepository.java` | Normalized blank cursor strings to `null` and guarded blank `recipientUid` in `markAsRead` |
| 4 | `f9d41d5` | `fix backoff overflow for large attempt counts` | `backend/src/main/java/com/agroai/service/NotificationOutboxWorker.java` | Capped bit-shift exponent before shifting and clamped jittered delay to `[1000ms, 3600000ms]` |
| 5 | `0240749` | `add aria-haspopup to notification bell` | `frontend/src/components/ui/NotificationBell.tsx` | Added `aria-haspopup="dialog"` to the notification bell trigger button |
| 6 | `98e2a90` | `improve notification panel accessibility` | `frontend/src/components/ui/NotificationPanel.tsx` | Added `aria-modal="true"` on the panel dialog and `aria-live="polite"` on the unread badge |
| 7 | `825bc69` | `guard stale load-more responses in notifications hook` | `frontend/src/hooks/useNotifications.ts` | Added `requestSeqRef` stale-response guard to `loadMore` |
| 8 | `eac1efd` | `guard undefined cursor and bound size in notification client` | `frontend/src/services/notificationService.ts` | Bounded `size` to `[1, 50]` and trimmed non-empty cursors before sending query params |
| 9 | `277c85a` | `add firestore security rules tests for notifications` | `frontend/src/rules/firestore.rules.test.ts` | Added `RULE-27`..`RULE-30` covering `notifications` recipient isolation and `notification_outbox` deny-all |
| 10 | `b9ea2d6` | `test notification backoff bounds` | `backend/src/test/java/com/agroai/service/NotificationOutboxWorkerTest.java` | Added `backoffNeverExceedsLimits` across attempts `0..25` |
| 11 | `083500b` | `test idempotent save and empty cursor handling` | `backend/src/test/java/com/agroai/repository/FirestoreNotificationRepositoryTest.java` | Added `emptyCursorReturnsFirstPage` and `saveIfAbsentRejectsDuplicates` |
| 12 | `a8aeacc` | `test notification page size validation` | `backend/src/test/java/com/agroai/controller/NotificationControllerIntegrationTest.java` | Added `rejectsInvalidPageSize` verifying `size=0` and `size=51` return HTTP 400 |
| 13 | `edf57e7` | `expose outbox id in notification response dto` | `backend/src/main/java/com/agroai/dto/NotificationResponseDTO.java` | Added nullable `outboxId` field to `NotificationResponseDTO` for end-to-end traceability |
| 14 | `ee39c1a` | `document notification outbox configuration` | `backend/src/main/resources/application.yml` | Added `immediate-trigger.enabled` property and index-readiness comment |
| 15 | `1dfb01a` | `add firestore billing estimate to scalability audit` | `docs/audit/AGROAI_M8_NOTIFICATION_SCALABILITY_AUDIT.md` | Added quantified read-cost comparison table for 100–100K notifications |
| 16 | `db79c4e` | `document notification observability metrics` | `docs/audit/AGROAI_M8_NOTIFICATION_RELIABILITY_ARCHITECTURE.md` | Added observability & alerting signals table (`enqueued`, `delivered`, `retried`, `dead_lettered`) |
| 17 | `8c0eed3` | `add outbox delivery sequence diagram` | `docs/audit/AGROAI_NOTIFICATION_FETCHER_ARCHITECTURE.md` | Added Mermaid sequence diagram for transactional outbox delivery |
| 18 | `09f1a7e` | `add deployment runbook to m8 implementation report` | `docs/audit/AGROAI_M8_NOTIFICATION_IMPLEMENTATION_REPORT.md` | Added step-by-step index/rules deployment & rollback runbook |
| 19 | `3c29d53` | `map constraint violation exceptions to http 400` | `backend/src/main/java/com/agroai/exception/GlobalExceptionHandler.java` | Added `ConstraintViolationException` handler so `@Validated` param violations return HTTP 400 instead of 500 |
| 20 | `d1f1bcc` | `update git commit audit with one-file commit series` | `docs/audit/AGROAI_GIT_COMMIT_AUDIT_REPORT.md` | Referenced the one-file hardening series in the milestone commit audit |
| 21 | *(this commit)* | `add today commit audit report` | `docs/audit/AGROAI_TODAY_COMMIT_AUDIT_REPORT.md` | Created this final one-file-per-commit audit report |

---

## 2. Verification Results

- **Backend Maven (`.\mvnw.cmd test`):** **PASS** — `325` tests run, `0` failures, `0` errors, `0` skipped (`28.299s`, in-memory mode `agroai.firebase.enabled=false`).
- **Frontend Unit Tests (`npm test -- --run`):** **PASS** — `19` test files, `136` tests passed (`7.87s`).
- **Frontend Production Build (`npm run build`):** **PASS** — `tsc -b && vite build` succeeded (`1.87s`, `222` modules transformed).
- **Firestore Emulator Rules Tests (`RULE-27`..`RULE-30`):** **NOT TESTED** in this run (requires Firebase Firestore emulator running on `127.0.0.1:8085`).

---

## 3. Git & Safety Compliance

- Every commit in `ac4d006..HEAD` modifies **exactly 1 file**.
- Preserved commits `204f27b`, `e99fe00`, `d02d52f`, `0f39f6e`, `ac4d006` untouched (no reset, rebase, amend, or force-push).
- `MEMORY.md` was not modified.
- Pre-existing unrelated uncommitted user changes remain unstaged and untouched.
- No Firestore rules/indexes were deployed and no commits were pushed to remote.
