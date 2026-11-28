package com.agroai.repository;

import com.agroai.config.FirebaseConfig;
import com.agroai.exception.DatabaseUnavailableException;
import com.agroai.model.Notification;
import com.agroai.util.KeyEncoder;
import com.google.cloud.Timestamp;
import com.google.cloud.firestore.DocumentSnapshot;
import com.google.cloud.firestore.Firestore;
import com.google.cloud.firestore.QueryDocumentSnapshot;
import com.google.cloud.firestore.WriteBatch;
import com.google.firebase.cloud.FirestoreClient;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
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
 * Uses single-field equality on recipientSafeUid and sorts/paginates in memory
 * to avoid requiring un-deployed composite Firestore indexes while still failing
 * closed when Firebase is configured but unavailable.
 */
@Repository
public class FirestoreNotificationRepository implements NotificationRepository {

    private static final Logger log = LoggerFactory.getLogger(FirestoreNotificationRepository.class);
    private static final String COLLECTION = "notifications";

    private final FirebaseConfig firebaseConfig;
    private final Map<String, Notification> memoryStore = new ConcurrentHashMap<>();

    public FirestoreNotificationRepository(FirebaseConfig firebaseConfig) {
        this.firebaseConfig = firebaseConfig;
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
        if (notification.getCreatedAt() == null) {
            notification.setCreatedAt(Instant.now());
        }
        if (notification.getRecipientSafeUid() == null && notification.getRecipientUid() != null) {
            notification.setRecipientSafeUid(KeyEncoder.encodeUid(notification.getRecipientUid()));
        }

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
        List<Notification> all = fetchAllForRecipient(recipientUid);
        all.sort(Comparator.comparingLong(Notification::getCreatedAtEpochMs).reversed()
                .thenComparing(Notification::getId, Comparator.nullsLast(Comparator.reverseOrder())));

        int startIdx = 0;
        if (cursorId != null && !cursorId.isBlank()) {
            for (int i = 0; i < all.size(); i++) {
                if (cursorId.equals(all.get(i).getId())) {
                    startIdx = i + 1;
                    break;
                }
            }
        }

        int endIdx = Math.min(startIdx + limit, all.size());
        List<Notification> pageItems = startIdx < all.size() ? all.subList(startIdx, endIdx) : List.of();
        boolean hasNext = endIdx < all.size();
        String nextCursor = hasNext && !pageItems.isEmpty() ? pageItems.get(pageItems.size() - 1).getId() : null;
        return new CursorPage<>(pageItems, nextCursor, hasNext);
    }

    @Override
    public long countUnreadByRecipient(String recipientUid) {
        checkConfiguredOrReady();
        return fetchAllForRecipient(recipientUid).stream()
                .filter(n -> !n.isRead())
                .count();
    }

    @Override
    public boolean markAsRead(String recipientUid, String notificationId) {
        checkConfiguredOrReady();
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
                // Firestore batch limit is 500 writes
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
                        .get()
                        .get()
                        .getDocuments();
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
        Boolean read = doc.getBoolean("isRead");
        n.setRead(Boolean.TRUE.equals(read));
        Timestamp ts = doc.getTimestamp("createdAt");
        if (ts != null) {
            n.setCreatedAt(Instant.ofEpochSecond(ts.getSeconds(), ts.getNanos()));
        } else {
            Long epochMs = doc.getLong("createdAtEpochMs");
            if (epochMs != null) {
                n.setCreatedAt(Instant.ofEpochMilli(epochMs));
            }
        }
        return n;
    }
}
