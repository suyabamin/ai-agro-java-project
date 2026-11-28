# AgroAI Active Notification Fetcher Architecture

**Date:** 2026-11-29

## 1. Backend Architecture
- **Model (`com.agroai.model.Notification`):** Stored in Firestore `notifications/{notificationId}` with `recipientUid`, `recipientSafeUid`, `type`, `title`, `body`, `resourceType`, `resourceId`, `farmId`, `isRead`, `createdAt`, `createdAtEpochMs`.
- **Repository (`FirestoreNotificationRepository`):**
  - Uses single-field equality (`whereEqualTo("recipientSafeUid", safeUid)`) with in-memory descending timestamp sorting and cursor pagination so it operates immediately on live Firestore without requiring un-deployed composite indexes.
  - Preserves fail-closed behavior (`DatabaseUnavailableException`) when Firebase is configured but unavailable, and thread-safe `ConcurrentHashMap` storage for unit/integration tests when unconfigured.
- **Controller (`NotificationController` at `/api/v1/users/me/notifications`):**
  - `GET /api/v1/users/me/notifications?cursor=&size=` — paginated notifications for `@AuthenticationPrincipal FirebaseUserDetails`.
  - `GET /api/v1/users/me/notifications/unread-count` — accurate unread count.
  - `PATCH /api/v1/users/me/notifications/{notificationId}/read` — recipient-scoped mark-as-read.
  - `POST /api/v1/users/me/notifications/read-all` — batch mark-all-read.
- **Event Producers (Best-Effort):**
  - `JobApplicationService.applyForJob` -> notifies active `OWNER`/`MANAGER` members (`JOB_APPLICATION_RECEIVED`).
  - `JobApplicationService.transitionApplicationStatus` -> notifies applicant (`APPLICATION_STATUS_CHANGED`).
  - `FieldAssignmentService.createAssignment` -> notifies assigned farmer (`FIELD_ASSIGNMENT_CREATED`).

## 2. Frontend Architecture
- **Service (`notificationService.ts`):** Typed Axios client for all 4 endpoints.
- **Hook (`useNotifications.ts`):** Manages list state, unread count, cursor pagination (`loadMore`), optimistic `markAsRead` / `markAllAsRead` with rollback on failure, focus-based refresh, and 60s visibility-aware polling.
- **UI (`NotificationBell.tsx`, `NotificationPanel.tsx`):** Integrated into `DashboardLayout.tsx` header using Material Symbols icons and semantic surface tokens.

## 3. Security Rules & Indexes (Prepared, Not Deployed)
- `firestore.rules`: Added recipient-only read rule on `/notifications/{notificationId}` (`allow write: if false;`) and full deny (`allow read, write: if false;`) on `/notification_outbox/{outboxId}`.
- `firestore.indexes.json`: Added `(recipientSafeUid ASC, createdAtEpochMs DESC, __name__ DESC)`, `(recipientSafeUid ASC, isRead ASC)`, and `notification_outbox` `(status ASC, nextAttemptAtEpochMs ASC, __name__ ASC)`.

## 4. M8 Scalability & Outbox Extensions
- Indexed server-side queries gated by `agroai.notifications.indexed-queries.enabled` (`false` until indexes deploy).
- Durable transactional outbox (`NotificationOutbox`, `FirestoreNotificationOutboxRepository`, `NotificationOutboxWorker`) with deterministic idempotency keys, 30s lease fencing, exponential backoff with jitter, and `DEAD_LETTER` after 5 attempts.

## 5. Outbox Delivery Sequence

```mermaid
sequenceDiagram
    participant Producer as Business Service
    participant DB as Firestore (Business + Outbox)
    participant Worker as NotificationOutboxWorker
    participant Notifs as Firestore (notifications)
    participant UI as Frontend (useNotifications)

    Producer->>DB: Transaction: write domain doc + notification_outbox (PENDING)
    Producer-->>Worker: triggerImmediateDelivery(outboxId) [async]
    Worker->>DB: tryClaimLease(outboxId, leaseToken, 30s)
    Worker->>Notifs: saveIfAbsent(notif_obx_...)
    Worker->>DB: markDelivered(outboxId, leaseToken)
    UI->>Notifs: GET /api/v1/users/me/notifications?size=20
    Notifs-->>UI: CursorPageResponse (items, nextCursor, hasNext)
```
