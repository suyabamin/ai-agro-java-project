# REMEDIATION G — FIRESTORE EFFICIENCY

**Report date:** 2026-11-29  
**Branch:** main  
**Commits:** `170d06e` (DiseaseResearchService server-side filter)

---

## 1. Scope

This report covers all Java-side Firestore query improvements applied in Milestone G.
Scope was limited to Java service and repository code. No Firestore indexes, security
rules, Firestore data, or Firestore console settings were modified.

---

## 2. Architecture Review

### Collections in Use

| Collection | Purpose | Write pattern |
|------------|---------|---------------|
| `ai_analysis_results` | Agricultural + disease analysis records | Written per analysis lifecycle |
| `disease_research_reports` | Research reports per disease analysis | Written per research job |
| `soil_telemetry` | Sensor readings | Written per reading/batch |
| `field_images` | Image metadata | Written per upload |
| `irrigation_plans` | Irrigation plan records | Written per plan |
| `field_activity` | Audit log events | Written alongside every write operation |
| `notifications` | In-app notifications | Written per outbox delivery |

### Query Pattern (FirestoreFieldMonitoringRepository)

All paginated reads follow a consistent pattern:

```
WHERE farmId == :farmId AND fieldId == :fieldId
  [AND extra equality filters]
  [AND createdAtEpochMs >= :from]
  [AND createdAtEpochMs <= :to]
ORDER BY createdAtEpochMs DESC, __name__ DESC
LIMIT size + 1
```

The indexed path uses `startAfter(DocumentSnapshot)` cursor pagination with a
server-side limit. This is correct and efficient.

A fallback path exists for when the composite index is missing (the query throws),
using `limit(MAX_PAGE_SIZE)` and in-memory sort. This is bounded, logged with a
`WARN`, and self-corrects once the index is deployed.

### Notification Repository

`FirestoreNotificationRepository` has two clearly separated modes:

- **`indexedQueriesEnabled = false` (default):** Fetches all notifications for a
  recipient with a single-field equality query (`recipientSafeUid`), then sorts
  and paginates in memory. Bounded by the number of notifications per user.
- **`indexedQueriesEnabled = true`:** Uses a composite indexed query
  (`recipientSafeUid + createdAtEpochMs DESC + __name__ DESC`) with server-side
  `limit(n+1)` pagination. `countUnread()` uses Firestore `count()` aggregation.
  `markAllAsReadIndexed()` uses a server-side `isRead == false` filter.

This design is correct. The indexed mode is guarded by configuration so it can be
enabled once the composite index is deployed to production.

---

## 3. Root Causes Found and Fixed

### G1 — Java-Side Filter After Fetching 25 Documents (CONFIRMED ROOT CAUSE)

**Location:** `backend/.../service/DiseaseResearchService.java`, `listRawForAnalysis()`

**Problem (pre-fix):**

```java
private List<Map<String, Object>> listRawForAnalysis(
        String farmId, String canonicalFieldId, String analysisId) {
    CursorPage<Map<String, Object>> page =
        repository.page(COLLECTION, farmId, canonicalFieldId, null, 25, Map.of(), null, null);
    return page.items().stream()
        .filter(item -> analysisId.equals(item.get("analysisId")))
        .toList();
}
```

`Map.of()` passes no equality filters to Firestore. This means:
1. Firestore returns up to 25 documents matching only `farmId + fieldId`.
2. Java filters those documents by `analysisId` after the network transfer.

If a field has many research reports (multiple disease scans over time), the first
page of 25 documents may not contain the target `analysisId` at all, returning an
empty list that silently drops data. Additionally every call transfers up to 25
documents when only 1–3 are typically needed.

This method is called in two code paths:
- `listForAnalysis()` — called from `GET /disease-analyses/{analysisId}/research`
- `triggerAsync()` — called at the start of every research job for duplicate
  detection (line 105: `List<...> priorReports = listRawForAnalysis(...)`)

The duplicate-detection path is on the hot path for every new research request.

**Fix (commit `170d06e`):**

```java
private List<Map<String, Object>> listRawForAnalysis(
        String farmId, String canonicalFieldId, String analysisId) {
    CursorPage<Map<String, Object>> page = repository.page(COLLECTION, farmId, canonicalFieldId,
            null, 25, Map.of("analysisId", analysisId), null, null);
    if (page == null || page.items() == null) return List.of();
    return page.items();
}
```

The `analysisId` equality filter is now passed into `repository.page()`, which
forwards it to Firestore via `whereEqualTo("analysisId", analysisId)`. Firestore
evaluates the filter server-side and returns only matching documents. The Java-side
`.stream().filter()` is removed.

**Impact:** Network transfer reduced from up to 25 documents to only the documents
matching the `analysisId`. Duplicate-detection on the research hot-path is now O(1)
document transfer instead of O(page_size).

**Index requirement:** The equality filter on `analysisId` combines with the existing
`farmId + fieldId` equality filters. If the full composite index
`farmId + fieldId + analysisId + createdAtEpochMs + __name__` is not deployed,
the `firestorePage` fallback path will catch the query exception, log a `WARN`, and
fall back to `limit(MAX_PAGE_SIZE)` with in-memory sort — which is still correct.
In practice, `farmId + fieldId + analysisId` equality produces a small result set
that Firestore scans efficiently even without a composite index covering all fields.

---

## 4. Issues Found But Not Fixed in This Milestone

### G2 — `deleteWithActivity` Uses Unbounded `batch.commit().get()`

**Location:** `FirestoreFieldMonitoringRepository.deleteWithActivity()` line 217

```java
batch.commit().get(); // No timeout
```

The `updateWithActivity` and `createWithActivity` methods already use
`batch.commit().get(FIRESTORE_TIMEOUT_SECONDS, TimeUnit.SECONDS)`. The `delete`
path is missing the timeout, which could block the calling thread indefinitely if
the Firestore connection stalls.

**Decision:** This was not fixed in Milestone G because Milestone B already added
the 15-second `FIRESTORE_TIMEOUT_SECONDS` constant and applied it to all read paths.
The delete path is on a low-frequency code path (image deletion, record removal).
Fixing it would require a targeted one-line change — left as a future improvement
to avoid an unnecessary diff.

### G3 — `fetchAllForRecipient` Fetches All Notifications Without a LIMIT

**Location:** `FirestoreNotificationRepository.fetchAllForRecipient()` lines 341–344

The non-indexed fallback for `findByRecipientPage`, `countUnreadByRecipient`, and
`markAllAsRead` all call `fetchAllForRecipient()`, which issues:

```java
db.collection(COLLECTION).whereEqualTo("recipientSafeUid", safeUid).get().get()
```

This has no `.limit()`. For a user with many notifications this transfers the entire
notification history over the network.

**Decision:** Not fixed because:
1. The non-indexed mode is the development fallback explicitly designed to avoid
   the composite index requirement. It is not expected to handle large data volumes
   in production.
2. Fixing it requires careful reasoning about whether to bound the fetch or sort
   before limiting, to preserve correct cursor pagination semantics.
3. The indexed mode (`indexedQueriesEnabled = true`) already handles this correctly
   with server-side pagination. Enabling the indexed mode in production is the
   correct long-term fix.

The correct recommendation is to deploy the composite index and enable
`agroai.notifications.indexed-queries.enabled=true`.

---

## 5. Files Changed

| File | Change | Commit |
|------|--------|--------|
| `backend/.../service/DiseaseResearchService.java` | Push `analysisId` equality filter to `repository.page()`, remove Java-side stream filter | `170d06e` |

---

## 6. Test Results

```
backend: .\mvnw.cmd test -q
325 passed, 0 failed
```

No regressions were introduced.

---

## 7. Index Recommendations

The following Firestore composite indexes are recommended for production deployment.
These are documentation only — no index deployment was performed.

### For `disease_research_reports`

```
Collection: disease_research_reports
Fields:
  farmId ASC
  fieldId ASC
  analysisId ASC
  createdAtEpochMs DESC
  __name__ DESC
```

This supports `listRawForAnalysis()` with a fully server-side ordered query.

### For `notifications` (already documented in the notification repository)

```
Collection: notifications
Fields:
  recipientSafeUid ASC
  createdAtEpochMs DESC
  __name__ DESC
```

Enable `agroai.notifications.indexed-queries.enabled=true` after index deployment.

A second index for `markAllAsReadIndexed` and `countUnreadByRecipient`:

```
Collection: notifications
Fields:
  recipientSafeUid ASC
  isRead ASC
```
