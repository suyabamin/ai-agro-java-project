package com.agroai.repository;

import com.agroai.config.FirebaseConfig;
import com.agroai.exception.DatabaseUnavailableException;
import com.agroai.model.Notification;
import com.agroai.util.KeyEncoder;
import com.google.cloud.Timestamp;
import com.google.cloud.firestore.DocumentReference;
import com.google.cloud.firestore.DocumentSnapshot;
import com.google.cloud.firestore.FieldPath;
import com.google.cloud.firestore.Firestore;
import com.google.cloud.firestore.Query;
import com.google.cloud.firestore.QueryDocumentSnapshot;
import com.google.cloud.firestore.WriteBatch;
import com.google.firebase.cloud.FirestoreClient;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Cloud Firestore Notification Repository.
 *
 * Supports two query modes controlled by {@code agroai.notifications.indexed-queries.enabled}:
 * - {@code true}: Bounded server-side indexed queries (createdAtEpochMs DESC, __name__ DESC),
 *   startAfter(DocumentSnapshot) cursor pagination, Firestore count() aggregation, and
 *   filtered isRead==false batch updates.
 * - {@code false} (default until composite indexes are deployed): Single-field equality on
 *   recipientSafeUid with in-memory sorting/pagination to prevent HTTP 503.
 */
@Repository
public class FirestoreNotificationRepository implements NotificationRepository {

    private static final Logger log = LoggerFactory.getLogger(FirestoreNotificationRepository.class);
    private static final String COLLECTION = "notifications";
    private static final int MAX_PAGE_SIZE = 50;
    /**
     * Hard upper bound on how many documents fetchAllForRecipient may load from Firestore
     * in a single query. Prevents unbounded memory consumption for high-volume recipients.
     * 500 is safely within Firestore's 10 MiB document-read limit and covers all practical
     * notification counts in AgroAI's current user model.
     */
    private static final int MAX_FETCH_LIMIT = 500;

    private final FirebaseConfig firebaseConfig;
    private final Map<String, Notification> memoryStore = new ConcurrentHashMap<>();

    @Value("${agroai.notifications.indexed-queries.enabled:false}")
    private boolean indexedQueriesEnabled = false;

    public FirestoreNotificationRepository(FirebaseConfig firebaseConfig) {
        this.firebaseConfig = firebaseConfig;
    }

    public boolean isIndexedQueriesEnabled() {
        return indexedQueriesEnabled;
    }

    public void setIndexedQueriesEnabled(boolean indexedQueriesEnabled) {
        this.indexedQueriesEnabled = indexedQueriesEnabled;
    }

    private void checkConfiguredOrReady() {
        if (firebaseConfig.isConfigured() && !firebaseConfig.isInitialized()) {
            throw new DatabaseUnavailableException("Firebase configured but initialization failed ("
                    + firebaseConfig.getInitializationMessage() + "). In-memory fallback is disabled.");
        }
    }

    @Override
    public Notification save(Notification notification) {
        checkConfiguredOrReady();
        normalizeNotification(notification);

        if (firebaseConfig.isInitialized()) {
            try {
                Firestore db = FirestoreClient.getFirestore();
                db.collection(COLLECTION).document(notification.getId()).set(toMap(notification)).get();
                return notification;
            } catch (Exception e) {
                throw new DatabaseUnavailableException("Failed to save notification: " + e.getMessage(), e);
            }
        }
        memoryStore.put(notification.getId(), notification);
        return notification;
    }

    @Override
    public boolean saveIfAbsent(Notification notification) {
        checkConfiguredOrReady();
        normalizeNotification(notification);

        if (firebaseConfig.isInitialized()) {
            try {
                Firestore db = FirestoreClient.getFirestore();
                DocumentReference ref = db.collection(COLLECTION).document(notification.getId());
                return Boolean.TRUE.equals(db.runTransaction(tx -> {
                    DocumentSnapshot existing = tx.get(ref).get();
                    if (existing.exists()) {
                        return false;
                    }
                    tx.set(ref, toMap(notification));
                    return true;
                }).get());
            } catch (Exception e) {
                throw new DatabaseUnavailableException("Failed idempotent notification insert: " + e.getMessage(), e);
            }
        }
        return memoryStore.putIfAbsent(notification.getId(), notification) == null;
    }

    @Override
    public Optional<Notification> findById(String notificationId) {
        if (notificationId == null || notificationId.isBlank()) {
            return Optional.empty();
        }
        checkConfiguredOrReady();
        if (firebaseConfig.isInitialized()) {
            try {
                Firestore db = FirestoreClient.getFirestore();
                DocumentSnapshot doc = db.collection(COLLECTION).document(notificationId.trim()).get().get();
                return doc.exists() ? Optional.of(fromSnapshot(doc)) : Optional.empty();
            } catch (Exception e) {
                throw new DatabaseUnavailableException("Failed to read notification: " + e.getMessage(), e);
            }
        }
        return Optional.ofNullable(memoryStore.get(notificationId.trim()));
    }

    @Override
    public CursorPage<Notification> findByRecipientPage(String recipientUid, String cursorId, int limit) {
        checkConfiguredOrReady();
        if (recipientUid == null || recipientUid.isBlank()) {
            return new CursorPage<>(List.of(), null, false);
        }
        String normalizedCursor = (cursorId != null && !cursorId.isBlank()) ? cursorId.trim() : null;
        int boundedLimit = Math.max(1, Math.min(limit, MAX_PAGE_SIZE));

        if (firebaseConfig.isInitialized() && indexedQueriesEnabled) {
            return findByRecipientPageIndexed(recipientUid.trim(), normalizedCursor, boundedLimit);
        }

        List<Notification> all = fetchAllForRecipient(recipientUid);
        all.sort(Comparator.comparingLong(Notification::getCreatedAtEpochMs).reversed()
                .thenComparing(Notification::getId, Comparator.nullsLast(Comparator.reverseOrder())));

        int startIdx = 0;
        if (normalizedCursor != null) {
            for (int i = 0; i < all.size(); i++) {
                if (normalizedCursor.equals(all.get(i).getId())) {
                    startIdx = i + 1;
                    break;
                }
            }
        }

        int endIdx = Math.min(startIdx + boundedLimit, all.size());
        List<Notification> pageItems = startIdx < all.size() ? all.subList(startIdx, endIdx) : List.of();
        boolean hasNext = endIdx < all.size();
        String nextCursor = hasNext && !pageItems.isEmpty() ? pageItems.get(pageItems.size() - 1).getId() : null;
        return new CursorPage<>(pageItems, nextCursor, hasNext);
    }

    private CursorPage<Notification> findByRecipientPageIndexed(String recipientUid, String cursorId, int boundedLimit) {
        String safeUid = KeyEncoder.encodeUid(recipientUid);
        try {
            Firestore db = FirestoreClient.getFirestore();
            Query query = db.collection(COLLECTION)
                    .whereEqualTo("recipientSafeUid", safeUid)
                    .orderBy("createdAtEpochMs", Query.Direction.DESCENDING)
                    .orderBy(FieldPath.documentId(), Query.Direction.DESCENDING)
                    .limit(boundedLimit + 1);

            if (cursorId != null && !cursorId.isBlank()) {
                DocumentSnapshot cursorSnap = db.collection(COLLECTION).document(cursorId.trim()).get().get();
                if (cursorSnap.exists() && safeUid.equals(cursorSnap.getString("recipientSafeUid"))) {
                    query = query.startAfter(cursorSnap);
                }
            }

            List<QueryDocumentSnapshot> docs = query.get().get().getDocuments();
            boolean hasNext = docs.size() > boundedLimit;
            List<QueryDocumentSnapshot> pageDocs = hasNext ? docs.subList(0, boundedLimit) : docs;
            List<Notification> items = new ArrayList<>(pageDocs.size());
            for (QueryDocumentSnapshot doc : pageDocs) {
                items.add(fromSnapshot(doc));
            }
            String nextCursor = hasNext && !items.isEmpty() ? items.get(items.size() - 1).getId() : null;
            return new CursorPage<>(items, nextCursor, hasNext);
        } catch (Exception e) {
            log.error("Indexed notification query failed for safeUid {}: {}", safeUid, e.getMessage());
            throw new DatabaseUnavailableException("Failed to query indexed notifications: " + e.getMessage(), e);
        }
    }

    @Override
    public long countUnreadByRecipient(String recipientUid) {
        checkConfiguredOrReady();
        if (recipientUid == null || recipientUid.isBlank()) {
            return 0L;
        }
        if (firebaseConfig.isInitialized() && indexedQueriesEnabled) {
            String safeUid = KeyEncoder.encodeUid(recipientUid.trim());
            try {
                Firestore db = FirestoreClient.getFirestore();
                return db.collection(COLLECTION)
                        .whereEqualTo("recipientSafeUid", safeUid)
                        .whereEqualTo("isRead", false)
                        .count()
                        .get()
                        .get()
                        .getCount();
            } catch (Exception e) {
                log.error("Indexed unread count query failed for safeUid {}: {}", safeUid, e.getMessage());
                throw new DatabaseUnavailableException("Failed to count unread notifications: " + e.getMessage(), e);
            }
        }
        return fetchAllForRecipient(recipientUid).stream()
                .filter(n -> !n.isRead())
                .count();
    }

    @Override
    public boolean markAsRead(String recipientUid, String notificationId) {
        checkConfiguredOrReady();
        if (recipientUid == null || recipientUid.isBlank()) {
            return false;
        }
        Optional<Notification> opt = findById(notificationId);
        if (opt.isEmpty()) {
            return false;
        }
        Notification n = opt.get();
        if (!recipientUid.equals(n.getRecipientUid())) {
            return false;
        }
        if (n.isRead()) {
            return true;
        }
        n.setRead(true);
        if (firebaseConfig.isInitialized()) {
            try {
                Firestore db = FirestoreClient.getFirestore();
                db.collection(COLLECTION).document(n.getId()).update("isRead", true).get();
                return true;
            } catch (Exception e) {
                throw new DatabaseUnavailableException("Failed to mark notification as read: " + e.getMessage(), e);
            }
        }
        memoryStore.put(n.getId(), n);
        return true;
    }

    @Override
    public int markAllAsRead(String recipientUid) {
        checkConfiguredOrReady();
        if (recipientUid == null || recipientUid.isBlank()) {
            return 0;
        }

        if (firebaseConfig.isInitialized() && indexedQueriesEnabled) {
            return markAllAsReadIndexed(recipientUid.trim());
        }

        List<Notification> unread = fetchAllForRecipient(recipientUid).stream()
                .filter(n -> !n.isRead())
                .toList();
        if (unread.isEmpty()) {
            return 0;
        }

        if (firebaseConfig.isInitialized()) {
            try {
                Firestore db = FirestoreClient.getFirestore();
                int updated = 0;
                for (int i = 0; i < unread.size(); i += 450) {
                    WriteBatch batch = db.batch();
                    List<Notification> chunk = unread.subList(i, Math.min(i + 450, unread.size()));
                    for (Notification n : chunk) {
                        batch.update(db.collection(COLLECTION).document(n.getId()), "isRead", true);
                        updated++;
                    }
                    batch.commit().get();
                }
                return updated;
            } catch (Exception e) {
                throw new DatabaseUnavailableException("Failed to mark all notifications as read: " + e.getMessage(), e);
            }
        }

        for (Notification n : unread) {
            n.setRead(true);
            memoryStore.put(n.getId(), n);
        }
        return unread.size();
    }

    private int markAllAsReadIndexed(String recipientUid) {
        String safeUid = KeyEncoder.encodeUid(recipientUid);
        try {
            Firestore db = FirestoreClient.getFirestore();
            int totalUpdated = 0;
            while (true) {
                List<QueryDocumentSnapshot> docs = db.collection(COLLECTION)
                        .whereEqualTo("recipientSafeUid", safeUid)
                        .whereEqualTo("isRead", false)
                        .limit(450)
                        .get()
                        .get()
                        .getDocuments();
                if (docs.isEmpty()) {
                    break;
                }
                WriteBatch batch = db.batch();
                for (QueryDocumentSnapshot doc : docs) {
                    batch.update(doc.getReference(), "isRead", true);
                }
                batch.commit().get();
                totalUpdated += docs.size();
                if (docs.size() < 450) {
                    break;
                }
            }
            return totalUpdated;
        } catch (Exception e) {
            throw new DatabaseUnavailableException("Failed indexed markAllAsRead: " + e.getMessage(), e);
        }
    }

    private List<Notification> fetchAllForRecipient(String recipientUid) {
        if (recipientUid == null || recipientUid.isBlank()) {
            return List.of();
        }
        String safeUid = KeyEncoder.encodeUid(recipientUid.trim());

        if (firebaseConfig.isInitialized()) {
            try {
                Firestore db = FirestoreClient.getFirestore();
                List<QueryDocumentSnapshot> docs = db.collection(COLLECTION)
                        .whereEqualTo("recipientSafeUid", safeUid)
                        .limit(MAX_FETCH_LIMIT)
                        .get()
                        .get()
                        .getDocuments();
                if (docs.size() >= MAX_FETCH_LIMIT) {
                    log.warn("Notification fallback query hit MAX_FETCH_LIMIT ({}) for safeUid {}; enable agroai.notifications.indexed-queries.enabled=true for unbounded indexed pagination", MAX_FETCH_LIMIT, safeUid);
                }
                List<Notification> list = new ArrayList<>(docs.size());
                for (DocumentSnapshot doc : docs) {
                    list.add(fromSnapshot(doc));
                }
                return list;
            } catch (Exception e) {
                log.error("Failed to query notifications for safeUid {}: {}", safeUid, e.getMessage());
                throw new DatabaseUnavailableException("Failed to query notifications: " + e.getMessage(), e);
            }
        }

        List<Notification> list = new ArrayList<>();
        for (Notification n : memoryStore.values()) {
            if (recipientUid.equals(n.getRecipientUid())) {
                list.add(n);
            }
        }
        return list;
    }

    private void normalizeNotification(Notification notification) {
        if (notification.getCreatedAt() == null) {
            notification.setCreatedAt(Instant.now());
        }
        if (notification.getRecipientSafeUid() == null && notification.getRecipientUid() != null) {
            notification.setRecipientSafeUid(KeyEncoder.encodeUid(notification.getRecipientUid()));
        }
    }

    private Map<String, Object> toMap(Notification n) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", n.getId());
        map.put("recipientUid", n.getRecipientUid());
        map.put("recipientSafeUid", n.getRecipientSafeUid());
        map.put("type", n.getType());
        map.put("title", n.getTitle());
        map.put("body", n.getBody());
        map.put("resourceType", n.getResourceType());
        map.put("resourceId", n.getResourceId());
        map.put("farmId", n.getFarmId());
        if (n.getOutboxId() != null) {
            map.put("outboxId", n.getOutboxId());
        }
        map.put("isRead", n.isRead());
        map.put("createdAt", n.getCreatedAt() != null
                ? Timestamp.ofTimeSecondsAndNanos(n.getCreatedAt().getEpochSecond(), n.getCreatedAt().getNano())
                : Timestamp.now());
        map.put("createdAtEpochMs", n.getCreatedAtEpochMs());
        return map;
    }

    private Notification fromSnapshot(DocumentSnapshot doc) {
        Notification n = new Notification();
        n.setId(doc.getId());
        n.setRecipientUid(doc.getString("recipientUid"));
        n.setRecipientSafeUid(doc.getString("recipientSafeUid"));
        n.setType(doc.getString("type"));
        n.setTitle(doc.getString("title"));
        n.setBody(doc.getString("body"));
        n.setResourceType(doc.getString("resourceType"));
        n.setResourceId(doc.getString("resourceId"));
        n.setFarmId(doc.getString("farmId"));
        n.setOutboxId(doc.getString("outboxId"));
        Boolean read = doc.getBoolean("isRead");
        n.setRead(Boolean.TRUE.equals(read));

        Instant parsedCreatedAt = parseTimestampSafely(doc);
        n.setCreatedAt(parsedCreatedAt);
        return n;
    }

    private Instant parseTimestampSafely(DocumentSnapshot doc) {
        try {
            Object rawTs = doc.get("createdAt");
            if (rawTs instanceof Timestamp ts) {
                return Instant.ofEpochSecond(ts.getSeconds(), ts.getNanos());
            }
            if (rawTs instanceof String str && !str.isBlank()) {
                return Instant.parse(str.trim());
            }
        } catch (Exception ignored) {
            // Fall back to createdAtEpochMs or EPOCH
        }
        try {
            Object rawEpoch = doc.get("createdAtEpochMs");
            if (rawEpoch instanceof Number num) {
                return Instant.ofEpochMilli(num.longValue());
            }
        } catch (Exception ignored) {
            // Fall back to EPOCH
        }
        return Instant.EPOCH;
    }
}
