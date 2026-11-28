# AgroAI M8 — Notification Scalability & Transactional Outbox Implementation Report

**Date:** 2026-11-29  
**Baseline Commit:** `d02d52f` (preserved)

---

## 1. Indexed Query Implementation (`FirestoreNotificationRepository.java`)
- **Feature Flag:** `agroai.notifications.indexed-queries.enabled` (default `false` in `application.yml` until Firestore indexes are deployed).
- **Server-Side Bounded Query:** When enabled and Firebase is initialized:
  - `findByRecipientPage`: `.whereEqualTo("recipientSafeUid", safeUid).orderBy("createdAtEpochMs", DESC).orderBy(FieldPath.documentId(), DESC).limit(boundedLimit + 1)` with `.startAfter(cursorSnap)` (verifying `recipientSafeUid` ownership of cursor document). Page size is capped at `50`.
  - `countUnreadByRecipient`: `.whereEqualTo("recipientSafeUid", safeUid).whereEqualTo("isRead", false).count().get()` aggregation query.
  - `markAllAsRead`: `.whereEqualTo("recipientSafeUid", safeUid).whereEqualTo("isRead", false).limit(450)` batched updates without loading already-read documents.
- **Timestamp Safety:** `parseTimestampSafely()` handles Firestore `Timestamp`, ISO-8601 strings, numeric `createdAtEpochMs`, and missing timestamps (`Instant.EPOCH` fallback).
- **Prepared Indexes (`firestore.indexes.json`, NOT deployed):**
  - `notifications`: `(recipientSafeUid ASC, createdAtEpochMs DESC, __name__ DESC)`
  - `notifications`: `(recipientSafeUid ASC, isRead ASC)`
  - `notification_outbox`: `(status ASC, nextAttemptAtEpochMs ASC, __name__ ASC)`

## 2. Transactional Outbox Implementation
- **Collection:** `notification_outbox` (client read/write denied in `firestore.rules`).
- **Components:** `NotificationOutbox.java`, `NotificationOutboxRepository.java`, `FirestoreNotificationOutboxRepository.java`, `NotificationOutboxWorker.java`, `@EnableScheduling` in `AgroAiApplication.java`.
- **Feature Flag:** `agroai.notifications.outbox.enabled` (default `true`), `poll-delay-ms: 15000`, `lease-ms: 30000`, `max-attempts: 5`.
- **Idempotency & Deduplication:** `buildIdempotencyKey` hashes `(eventType, sourceResourceId, safeUid, qualifier)` into deterministic `obx_<32hex>`, and `notificationId = "notif_" + outboxId`. `FirestoreNotificationRepository.saveIfAbsent` uses a Firestore transaction to ensure at-most-once notification creation.
- **Lease Fencing & Recovery:** `tryClaimLease` atomically sets `PROCESSING` with a unique `leaseToken` and `leaseExpiresAtEpochMs`. `markDelivered` and `markFailed` enforce `leaseToken` equality; expired leases are reclaimed automatically.
- **Retry & Dead-Letter:** Exponential backoff (`15s` -> `60s` -> `300s` -> `900s` -> `3600s` with ±10% jitter), `DEAD_LETTER` after 5 attempts, sanitized single-line error messages (`<= 300` chars).

## 3. Event Producer Integration
- `JobApplicationService.applyForJob` -> enqueues `JOB_APPLICATION_RECEIVED` inside `db.runTransaction` (and in-memory block), then triggers async immediate delivery post-commit.
- `JobApplicationService.transitionApplicationStatus` -> enqueues `APPLICATION_STATUS_CHANGED` only when `previousStatus != targetStatus`.
- `FieldAssignmentService.createAssignment` -> enqueues `FIELD_ASSIGNMENT_CREATED` inside `db.runTransaction` (and in-memory block), then triggers async immediate delivery post-commit.

## 4. Security Verification
- Only `@AuthenticationPrincipal FirebaseUserDetails` UID is used for `GET`, `unread-count`, `PATCH /{id}/read`, and `POST /read-all`.
- `firestore.rules` denies all client access to `notification_outbox`.
- Notification IDs (`notif_obx_<hash>`) and outbox error logs contain no raw UIDs, tokens, or secrets.

## 5. Verification & Environment Distinction
- **Backend Maven (`.\mvnw.cmd test`):** **321 tests run, 0 failures, 0 errors, 0 skipped** (`30.857s`) — includes `FirestoreNotificationRepositoryTest` (3 tests), `NotificationOutboxWorkerTest` (5 tests), `NotificationServiceTest` (4 tests), `NotificationControllerIntegrationTest` (2 tests), `UserControllerTest` (incl. `M7-SEC-01..03`), `JobApplicationServiceTest` (8 tests), and `FieldAssignmentServiceTest`.
- **Frontend (`npm test -- --run && npm run build`):** **19 test files, 136 tests passed** (`16.07s`), Vite production build succeeded (`2.65s`).
- **In-Memory vs Live Firebase:** Automated backend suites ran against in-memory repositories (`agroai.firebase.enabled=false`). Live Firestore indexed queries and live Firestore `notification_outbox` transactions are **NOT VERIFIED** against `agroai-dev` until indexes/rules are approved and deployed.

## 6. Deployment Runbook (When Approved)

1. Deploy Firestore indexes & rules:
   - `firebase deploy --only firestore:indexes,firestore:rules --project <project-id>`
2. Wait until all 3 notification/outbox composite indexes report `READY` in Firebase Console / `firebase firestore:indexes`.
3. Enable indexed queries via environment variable:
   - Set `AGROAI_NOTIFICATIONS_INDEXED_QUERIES=true` and restart the backend.
4. Smoke-verify live endpoints:
   - `GET /api/v1/users/me/notifications?size=20` returns `200` with `nextCursor`.
   - `GET /api/v1/users/me/notifications/unread-count` returns `200` using `.count()`.
   - Rollback: set `AGROAI_NOTIFICATIONS_INDEXED_QUERIES=false` if any index error occurs.
