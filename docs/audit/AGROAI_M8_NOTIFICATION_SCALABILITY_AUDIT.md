# AgroAI M8 — Notification Scalability Audit (M1)

**Date:** 2026-11-29  
**Baseline Commit:** `d02d52f`  
**Audited Components:** `FirestoreNotificationRepository.java`, `NotificationService.java`, `NotificationController.java`, `useNotifications.ts`, `firestore.indexes.json`

---

## 1. Current Query & Polling Behaviour

### Query Paths
1. **`GET /api/v1/users/me/notifications?cursor=&size=`** -> `NotificationController.listNotifications` -> `NotificationService.getNotifications` -> `FirestoreNotificationRepository.findByRecipientPage` -> `fetchAllForRecipient(recipientUid)`.
2. **`GET /api/v1/users/me/notifications/unread-count`** -> `NotificationController.getUnreadCount` -> `NotificationService.getUnreadCount` -> `FirestoreNotificationRepository.countUnreadByRecipient` -> `fetchAllForRecipient(recipientUid)`.
3. **`POST /api/v1/users/me/notifications/read-all`** -> `FirestoreNotificationRepository.markAllAsRead` -> `fetchAllForRecipient(recipientUid)`.

### Measured Read & Compute Cost Per Request
`fetchAllForRecipient` executes an **unbounded single-field equality query**:
```java
db.collection("notifications")
  .whereEqualTo("recipientSafeUid", safeUid)
  .get()
```
- **On `useNotifications.refresh()`** (mount, manual refresh, or bell open): the frontend executes `list()` **and** `getUnreadCount()` in parallel -> **$2 \times N$ Firestore document reads**, where $N$ is the user's total lifetime notification count.
- **On background polling / window focus (`pollIntervalMs = 60000`)**: `fetchUnreadCount()` executes **$1 \times N$ Firestore document reads** every 60 seconds while the tab is visible.
- **In-memory sorting**: Every `findByRecipientPage` call materializes all $N$ `Notification` objects in JVM heap and sorts them in $O(N \log N)$ time using `createdAtEpochMs DESC, id DESC`.
- **Pagination complexity**: Cursor lookup scans the sorted list linearly $O(N)$ to find `cursorId`, then slices `subList(startIdx, endIdx)`.

### Scaling Table (Single Active User)
| Total Notifications ($N$) | Reads per `refresh()` ($2N$) | Reads per 60s Poll ($N$) | Reads/Hour (1 Tab, 60 Polls) | JVM Heap & Sort Risk |
|---:|---:|---:|---:|---|
| 100 | 200 | 100 | 6,000 | Negligible (~40 KB) |
| 1,000 | 2,000 | 1,000 | 60,000 | Noticeable latency (~400 KB/req) |
| 10,000 | 20,000 | 10,000 | 600,000 | High GC pressure, 300–900 ms/req |
| 100,000 | 200,000 | 100,000 | 6,000,000 | **OOM / gRPC deadline exceeded (60s)** |

### Duplicate / Skip Risks During Pagination
- **Current in-memory implementation:** If `cursorId` is still present, `startIdx = i + 1` is deterministic even when new notifications arrive above it. However, if the cursor document is deleted or purged, `startIdx` falls back to `0` and **re-delivers Page 1 (duplicates)**.
- **Server-side indexed pagination risk:** Using `.offset()` would shift rows when new notifications arrive, causing duplicates. Using **document-snapshot cursor `startAfter(cursorDoc)`** on `(createdAtEpochMs DESC, __name__ DESC)` avoids offset drift completely.

---

## 2. Server-Side Indexed Query Strategy

### Paginated List Query
Replace full-collection scan with a bounded Firestore query using `firebase-admin` 9.4.3:
```java
Query query = db.collection("notifications")
    .whereEqualTo("recipientSafeUid", safeUid)
    .orderBy("createdAtEpochMs", Query.Direction.DESCENDING)
    .orderBy(FieldPath.documentId(), Query.Direction.DESCENDING)
    .limit(limit + 1); // fetch +1 to compute hasNext without an extra count query

if (cursorId != null && !cursorId.isBlank()) {
    DocumentSnapshot cursorSnap = db.collection("notifications").document(cursorId).get().get();
    if (cursorSnap.exists() && safeUid.equals(cursorSnap.getString("recipientSafeUid"))) {
        query = query.startAfter(cursorSnap);
    }
}
```
- **Bounded reads:** At most `limit + 1` (+1 cursor lookup when `cursor != null`) = **max 22 document reads** regardless of whether $N$ is 100 or 100,000.
- **Deterministic tie-breaker:** `FieldPath.documentId()` (`__name__ DESC`) guarantees total ordering even when two notifications share the exact same `createdAtEpochMs`.
- **Bounded page size:** Enforce `1 <= size <= 50` via `CursorPagination.validatePageSize(size)`.

### Unread Count Efficiency
**Unread count is NOT free in Firestore.** Two options exist:
1. **Firestore Aggregation Query (`count()`):**
   ```java
   AggregateQuerySnapshot snap = db.collection("notifications")
       .whereEqualTo("recipientSafeUid", safeUid)
       .whereEqualTo("isRead", false)
       .count()
       .get()
       .get();
   ```
   - **Billing cost:** Firestore charges **1 document read per 1,000 index entries matched** (minimum 1 read per aggregation query), with **zero** document payload transfer and **$O(1)$ JVM memory**.
   - **Required index:** `(recipientSafeUid ASC, isRead ASC)`.
2. **Optional Future Optimization (Denormalized Counter):** Maintain `users/{uid}.unreadNotificationCount` atomically via `FieldValue.increment(1)` / `FieldValue.increment(-1)` inside notification creation and `markAsRead` transactions -> **1 read per poll**, though requires strict reconciliation on `markAllAsRead`. **Recommendation for M8:** Start with Firestore `.count()` aggregation (zero drift risk, minimal complexity).

### Required Composite Indexes (`firestore.indexes.json`)
1. **List / Pagination (already prepared in `firestore.indexes.json`):**
   - `recipientSafeUid` (`ASCENDING`), `createdAtEpochMs` (`DESCENDING`), `__name__` (`DESCENDING`)
2. **Unread Count Aggregation & `markAllAsRead` Filter (new):**
   - `recipientSafeUid` (`ASCENDING`), `isRead` (`ASCENDING`)
3. **Outbox Worker Query (M2, new):**
   - `notification_outbox` collection: `status` (`ASCENDING`), `nextAttemptAtEpochMs` (`ASCENDING`), `__name__` (`ASCENDING`)

### Quantified Firestore Read-Cost Estimate

Assuming 1 poll every 60 seconds (`unread-count` + `list(size=20)` when panel opens):

| Notifications / Recipient | Legacy `fetchAllForRecipient` (reads/list) | Indexed `findByRecipientPage` (reads/list) | Legacy Unread Count (reads/poll) | Indexed `.count()` (reads/poll) |
|---|---|---|---|---|
| 100 | 100 | 21 | 100 | 1 |
| 1,000 | 1,000 | 21 | 1,000 | 1 |
| 10,000 | 10,000 | 21 | 10,000 | 10 |
| 100,000 | 100,000 | 21 | 100,000 | 100 |

- Indexed list reads remain constant at `limit + 1` (max 51 reads) regardless of total history size.
- `.count()` billing is 1 document read per 1,000 matched index entries (minimum 1 read).
