# AgroAI M8 — Notification Implementation & Test Plan (M3–M5)

**Date:** 2026-11-29  
**Baseline Commit:** `d02d52f`  
**Status:** Proposed Plan (Awaiting Approval Before Implementation)

---

## 1. Phased Implementation Plan

### Phase 1: Firestore Indexes & Security Rules (Approval Required Before Deploy)
1. Update `firestore.indexes.json` to add:
   - `notifications`: `(recipientSafeUid ASC, isRead ASC)` (for `count()` aggregation and `markAllAsRead` filtered query)
   - `notification_outbox`: `(status ASC, nextAttemptAtEpochMs ASC, __name__ ASC)`
   *(Note: `(recipientSafeUid ASC, createdAtEpochMs DESC, __name__ DESC)` is already present in `firestore.indexes.json`.)*
2. Update `firestore.rules` to explicitly deny all client reads/writes on `notification_outbox/{outboxId}` (`allow read, write: if false;`).
3. Deploy indexes and rules to `agroai-dev` **only after explicit user approval**.

### Phase 2: Scalable Indexed Query & Aggregation (`FirestoreNotificationRepository`)
1. Behind feature flag `agroai.notifications.indexed-queries.enabled` (default `false` until indexes are live):
   - `findByRecipientPage`: `.whereEqualTo("recipientSafeUid", safeUid).orderBy("createdAtEpochMs", DESC).orderBy(FieldPath.documentId(), DESC).limit(limit + 1)` + `.startAfter(cursorDoc)`.
   - `countUnreadByRecipient`: `.whereEqualTo("recipientSafeUid", safeUid).whereEqualTo("isRead", false).count().get().get().getCount()`.
   - `markAllAsRead`: `.whereEqualTo("recipientSafeUid", safeUid).whereEqualTo("isRead", false).limit(450)` loop until empty (avoids reading already-read notifications).
2. Keep in-memory `ConcurrentHashMap` path intact for unit/integration tests when Firebase is unconfigured.

### Phase 3: Transactional Outbox & Delivery Worker
1. Add `NotificationOutbox` model, `NotificationOutboxRepository` (`FirestoreNotificationOutboxRepository`), and `NotificationOutboxWorker` (`@Scheduled` + async immediate trigger).
2. Wire atomic outbox writes into `JobApplicationService` (`applyForJob`, `transitionApplicationStatus`) and `FieldAssignmentService` (`createAssignment`) using deterministic idempotency keys (`notif_{outboxId}`).
3. Preserve exact existing business exception/transaction behaviour—outbox failure must never break tests or business flows.

---

## 2. Security & Performance Test Plan (M4)

| Test Category | Target Component | Verification Objective |
|---|---|---|
| **Recipient Isolation** | `NotificationControllerIntegrationTest` | User B receives `400`/`403` attempting to read or `PATCH .../read` User A's notification; `GET` & `unread-count` return only User A's records. |
| **Stable Pagination & Live Inserts** | `NotificationServiceTest` / `FirestoreNotificationRepositoryTest` | Paginating 50+ items with `size=10` while inserting new notifications mid-pagination yields zero duplicates and zero skipped items. |
| **Concurrent Reads & Mutations** | `NotificationServiceTest` | Multi-threaded `findByRecipientPage`, `markAsRead`, and `markAllAsRead` produce accurate final `unreadCount` without race errors. |
| **Duplicate Event Delivery** | `NotificationOutboxWorkerTest` | Replaying the same `outboxId` twice results in **1** `notifications/{id}` document, not 2. |
| **Failed Write, Retry & Dead-Letter** | `NotificationOutboxWorkerTest` | Simulated Firestore write failure increments `attemptCount`, sets exponential `nextAttemptAtEpochMs`, recovers on subsequent success, and transitions to `DEAD_LETTER` after `maxAttempts=5`. |
| **Large History & Bounded Reads** | `FirestoreNotificationRepositoryTest` | Seed 10,000 in-memory/emulator records; verify `findByRecipientPage(uid, cursor, 20)` returns <= 20 items and queries with `limit(21)` (bounded reads). |
| **Backward Compatibility** | `NotificationControllerIntegrationTest` | Legacy notifications without `outboxId` remain readable, countable, and markable as read. |

---

## 3. Risks & Rollback
- **Risk:** Enabling `indexed-queries.enabled=true` before `firestore.indexes.json` is deployed to `agroai-dev` will cause `FAILED_PRECONDITION` / HTTP 503.
  - **Mitigation:** Keep flag `false` until `firebase deploy --only firestore:indexes` completes and index state is `READY`.
- **Rollback:** Set `agroai.notifications.indexed-queries.enabled=false` and `agroai.notifications.outbox.enabled=false` to revert immediately to M7 behaviour without code rollback or data migration.
