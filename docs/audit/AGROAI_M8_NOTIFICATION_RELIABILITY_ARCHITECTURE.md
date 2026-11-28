# AgroAI M8 — Reliable Notification Delivery Architecture (M2)

**Date:** 2026-11-29  
**Baseline Commit:** `d02d52f`  
**Status:** Design Proposal Only (Not Implemented)

---

## 1. Current Event Dispatch Trace & Failure Modes

### Event Producers
1. **New Job Application (`JobApplicationService.applyForJob`):**
   - Transactionally saves `applications/{applicationId}`, updates `jobs/{jobId}`, and writes `application_history`.
   - **Post-commit:** `notifyFarmOwnersOfApplication()` queries `farm_members` and calls `notificationService.tryNotify(...)` for each active `OWNER`/`MANAGER`.
2. **Application Status Transition (`JobApplicationService.transitionApplicationStatus`):**
   - Saves updated `JobApplication` and `ApplicationHistory`.
   - **Post-commit:** calls `notificationService.tryNotify(...)` for `app.getApplicantUid()`.
3. **Field Assignment (`FieldAssignmentService.createAssignment`):**
   - Transactionally saves `field_assignments/{assignmentDocId}`, `active_field_assignment_locks`, and `assignment_history`.
   - **Post-commit:** calls `notificationService.tryNotify(...)` for `farmerUid`.

### Current Failure Modes
- **Silent Data Loss:** `NotificationService.tryNotify(...)` catches all exceptions and logs `WARN`. If Firestore experiences a transient 503, timeout, or process crash between primary commit and `tryNotify`, the notification is permanently lost with no retry or dead-letter record.
- **Partial Fan-Out Loss:** In `notifyFarmOwnersOfApplication`, if a farm has 3 managers/owners and the 2nd write fails, 1 receives it and 2 do not.
- **No Idempotency Key:** Notification IDs are random (`"notif-" + UUID.randomUUID()`). Retrying a failed dispatch could create duplicate notifications.

---

## 2. Proposed Architecture: Transactional Outbox + Idempotent Delivery Worker

### Core Principle
Preserve existing business transaction semantics (job application / field assignment must still succeed if notification delivery is delayed), while guaranteeing **at-least-once outbox enqueueing** and **idempotent, deduplicated notification creation**.

### Outbox Collection Schema (`notification_outbox/{outboxId}`)
Deterministic `outboxId` = **Idempotency Key** (e.g., `KeyEncoder` or SHA-256 of `eventType + ":" + sourceResourceId + ":" + recipientSafeUid`):
- `outboxId` (string) — deterministic key, also used as the target `notificationId` (`notif_{outboxId}`) so creating the `notifications/{notificationId}` document is **strictly idempotent**!
- `eventType` (string) — e.g. `JOB_APPLICATION_RECEIVED`, `APPLICATION_STATUS_CHANGED`, `FIELD_ASSIGNMENT_CREATED`
- `sourceResourceType` (string) — `job_application` | `field_assignment`
- `sourceResourceId` (string) — `applicationId` | `assignmentId`
- `farmId` (string, nullable)
- `recipientUid` (string)
- `recipientSafeUid` (string)
- `title` (string)
- `body` (string)
- `status` (string) — `PENDING` | `PROCESSING` | `DELIVERED` | `DEAD_LETTER`
- `attemptCount` (int, default `0`)
- `maxAttempts` (int, default `5`)
- `nextAttemptAtEpochMs` (long)
- `leaseOwner` (string, nullable — instance/worker ID)
- `leaseExpiresAtEpochMs` (long, default `0`)
- `lastError` (string, nullable)
- `createdAtEpochMs` (long)
- `deliveredAtEpochMs` (long, nullable)

### How Each Requirement Is Satisfied
1. **Atomic Enqueue (Where Transactional) & Safe Fallback:**
   - Inside `db.runTransaction(...)` of `JobApplicationService.applyForJob` and `FieldAssignmentService.createAssignment`, write the `notification_outbox/{outboxId}` document in the **same Firestore transaction** as the business entity (no extra round-trip; guaranteed atomicity).
   - For `transitionApplicationStatus` (currently non-transactional `save`), wrap `application` + `history` + `outbox` in a `WriteBatch` or transaction so status change and outbox entry commit together.
   - Immediately after commit, trigger an async best-effort immediate flush (`@Async("analysisTaskExecutor")` or dedicated `notificationExecutor`) so latency remains `< 100ms` in the happy path.
2. **Idempotency & Duplicate Event Delivery:**
   - Because `notificationId = "notif_" + outboxId` is deterministic per `(eventType, sourceResourceId, recipientSafeUid, targetVersionOrStatus)`, repeated delivery attempts or duplicate events overwrite/no-op on the exact same `notifications/{notificationId}` document (`create()` or `set()` if absent), **never creating duplicate notifications**.
3. **Retry Policy & Exponential Backoff:**
   - Scheduled poller (`@Scheduled(fixedDelay = 15000)`) queries `status == PENDING` (or stale `PROCESSING` where `leaseExpiresAtEpochMs < now`) and `nextAttemptAtEpochMs <= now`.
   - Backoff schedule: `15s`, `60s`, `300s` (5m), `900s` (15m), `3600s` (1h) with ±10% jitter.
4. **Maximum Attempts & Dead-Letter State:**
   - After `attemptCount >= maxAttempts` (5), transition `status` to `DEAD_LETTER`, record `lastError` (truncated to 500 chars, no secrets/PII), and emit an `ERROR` structured log + Micrometer counter (`agroai.notifications.dead_letter`).
5. **Concurrent Workers & Crash Recovery:**
   - Worker claims an outbox item via Firestore transaction: verifies `status == PENDING` (or `PROCESSING` with expired `leaseExpiresAtEpochMs < now`), sets `status = PROCESSING`, `leaseOwner = instanceId`, `leaseExpiresAtEpochMs = now + 30_000`.
   - If a worker crashes mid-flight, its 30s lease expires automatically and another worker recovers it.
6. **Observability & Traceability:**
   - Every `Notification` carries `outboxId` and `sourceResourceType`/`sourceResourceId` for end-to-end traceability from business event -> outbox -> delivered notification.
   - Metrics/logs: `enqueued`, `delivered`, `retried`, `dead_lettered`.

---

## 3. Backward Compatibility

- **Existing `notifications` schema:** All existing fields (`id`, `recipientUid`, `recipientSafeUid`, `type`, `title`, `body`, `resourceType`, `resourceId`, `farmId`, `isRead`, `createdAt`, `createdAtEpochMs`) remain **100% unchanged**. New traceability fields (`outboxId`) are optional/nullable.
- **Existing API contracts:** `GET /api/v1/users/me/notifications`, `GET /unread-count`, `PATCH /{id}/read`, and `POST /read-all` keep identical request/response DTOs (`CursorPageResponse<NotificationResponseDTO>`, `UnreadCountDTO`).
- **Existing frontend:** Zero breaking changes to `notificationService.ts`, `useNotifications.ts`, `NotificationBell.tsx`, or `NotificationPanel.tsx`.
- **Existing notifications migration:** None required! All existing `notifications` documents already contain `recipientSafeUid`, `createdAtEpochMs`, and `isRead`, so they are immediately queryable by the new indexed queries.
- **Rollback strategy:** Feature-flag `agroai.notifications.indexed-queries.enabled` (default `false` until indexes are deployed, then `true`) and `agroai.notifications.outbox.enabled` allow instant config rollback to M7 behaviour without schema changes or data loss.

---

## 4. Observability & Alerting Signals

| Signal / Event | Emission Point | Dimensions | Alert Threshold |
|---|---|---|---|
| `outbox.enqueued` | `NotificationOutboxWorker.enqueueInTransaction` / `enqueueStandalone` | `eventType`, `sourceResourceType` | Baseline tracking |
| `outbox.delivered` | `NotificationOutboxWorker.processSingle` | `eventType`, `attemptCount` | Track p95 delivery lag |
| `outbox.retried` | `NotificationOutboxWorker.processSingle` catch block | `eventType`, `attemptCount` | Warn if > 5/min |
| `outbox.dead_lettered` | `NotificationOutboxWorker.processSingle` (`attempt >= maxAttempts`) | `outboxId`, `eventType`, `sourceResourceId` | Page / immediate alert (`>= 1`) |
