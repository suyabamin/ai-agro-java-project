package com.agroai.repository;

import com.agroai.config.FirebaseConfig;
import com.agroai.exception.DatabaseUnavailableException;
import com.agroai.model.NotificationOutbox;
import com.agroai.util.KeyEncoder;
import com.google.cloud.firestore.DocumentReference;
import com.google.cloud.firestore.DocumentSnapshot;
import com.google.cloud.firestore.Firestore;
import com.google.cloud.firestore.Query;
import com.google.cloud.firestore.QueryDocumentSnapshot;
import com.google.cloud.firestore.Transaction;
import com.google.firebase.cloud.FirestoreClient;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Repository;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

@Repository
public class FirestoreNotificationOutboxRepository implements NotificationOutboxRepository {

    private static final Logger log = LoggerFactory.getLogger(FirestoreNotificationOutboxRepository.class);
    private static final String COLLECTION = "notification_outbox";

    private final FirebaseConfig firebaseConfig;
    private final Map<String, NotificationOutbox> memoryStore = new ConcurrentHashMap<>();

    public FirestoreNotificationOutboxRepository(FirebaseConfig firebaseConfig) {
        this.firebaseConfig = firebaseConfig;
    }

    private void checkConfiguredOrReady() {
        if (firebaseConfig.isConfigured() && !firebaseConfig.isInitialized()) {
            throw new DatabaseUnavailableException("Firebase configured but initialization failed ("
                    + firebaseConfig.getInitializationMessage() + "). In-memory fallback is disabled.");
        }
    }

    @Override
    public NotificationOutbox saveIfAbsent(NotificationOutbox outbox) {
        checkConfiguredOrReady();
        normalize(outbox);

        if (firebaseConfig.isInitialized()) {
            try {
                Firestore db = FirestoreClient.getFirestore();
                DocumentReference ref = db.collection(COLLECTION).document(outbox.getOutboxId());
                db.runTransaction(tx -> {
                    if (!tx.get(ref).get().exists()) {
                        tx.set(ref, toMap(outbox));
                    }
                    return null;
                }).get();
                return outbox;
            } catch (Exception e) {
                throw new DatabaseUnavailableException("Failed to enqueue outbox record: " + e.getMessage(), e);
            }
        }
        memoryStore.putIfAbsent(outbox.getOutboxId(), outbox);
        return memoryStore.get(outbox.getOutboxId());
    }

    @Override
    public void saveInTransaction(Transaction transaction, NotificationOutbox outbox) {
        checkConfiguredOrReady();
        normalize(outbox);
        if (firebaseConfig.isInitialized()) {
            Firestore db = FirestoreClient.getFirestore();
            DocumentReference ref = db.collection(COLLECTION).document(outbox.getOutboxId());
            transaction.set(ref, toMap(outbox));
            return;
        }
        memoryStore.putIfAbsent(outbox.getOutboxId(), outbox);
    }

    @Override
    public Optional<NotificationOutbox> findById(String outboxId) {
        if (outboxId == null || outboxId.isBlank()) {
            return Optional.empty();
        }
        checkConfiguredOrReady();
        if (firebaseConfig.isInitialized()) {
            try {
                Firestore db = FirestoreClient.getFirestore();
                DocumentSnapshot doc = db.collection(COLLECTION).document(outboxId.trim()).get().get();
                return doc.exists() ? Optional.of(fromSnapshot(doc)) : Optional.empty();
            } catch (Exception e) {
                throw new DatabaseUnavailableException("Failed to read outbox record: " + e.getMessage(), e);
            }
        }
        return Optional.ofNullable(memoryStore.get(outboxId.trim()));
    }

    @Override
    public List<NotificationOutbox> findClaimable(long nowEpochMs, int limit) {
        checkConfiguredOrReady();
        int bounded = Math.max(1, Math.min(limit, 100));

        if (firebaseConfig.isInitialized()) {
            try {
                Firestore db = FirestoreClient.getFirestore();
                List<NotificationOutbox> results = new ArrayList<>();

                List<QueryDocumentSnapshot> pendingDocs = db.collection(COLLECTION)
                        .whereEqualTo("status", NotificationOutbox.Status.PENDING.name())
                        .whereLessThanOrEqualTo("nextAttemptAtEpochMs", nowEpochMs)
                        .orderBy("nextAttemptAtEpochMs", Query.Direction.ASCENDING)
                        .limit(bounded)
                        .get().get().getDocuments();
                for (QueryDocumentSnapshot d : pendingDocs) {
                    results.add(fromSnapshot(d));
                }

                if (results.size() < bounded) {
                    List<QueryDocumentSnapshot> processingDocs = db.collection(COLLECTION)
                            .whereEqualTo("status", NotificationOutbox.Status.PROCESSING.name())
                            .limit(bounded - results.size())
                            .get().get().getDocuments();
                    for (QueryDocumentSnapshot d : processingDocs) {
                        NotificationOutbox item = fromSnapshot(d);
                        if (item.getLeaseExpiresAtEpochMs() > 0 && item.getLeaseExpiresAtEpochMs() < nowEpochMs) {
                            results.add(item);
                        }
                    }
                }
                return results;
            } catch (Exception e) {
                log.warn("Outbox claimable query failed: {}", e.getMessage());
                return List.of();
            }
        }

        return memoryStore.values().stream()
                .filter(o -> (o.getStatus() == NotificationOutbox.Status.PENDING && o.getNextAttemptAtEpochMs() <= nowEpochMs)
                        || (o.getStatus() == NotificationOutbox.Status.PROCESSING && o.getLeaseExpiresAtEpochMs() < nowEpochMs))
                .sorted(Comparator.comparingLong(NotificationOutbox::getNextAttemptAtEpochMs))
                .limit(bounded)
                .toList();
    }

    @Override
    public Optional<NotificationOutbox> tryClaimLease(String outboxId, String workerId, String leaseToken,
                                                      long nowEpochMs, long leaseDurationMs) {
        checkConfiguredOrReady();
        if (firebaseConfig.isInitialized()) {
            try {
                Firestore db = FirestoreClient.getFirestore();
                DocumentReference ref = db.collection(COLLECTION).document(outboxId);
                return Optional.ofNullable(db.runTransaction(tx -> {
                    DocumentSnapshot snap = tx.get(ref).get();
                    if (!snap.exists()) return null;
                    NotificationOutbox item = fromSnapshot(snap);
                    if (!isClaimable(item, nowEpochMs)) return null;

                    item.setStatus(NotificationOutbox.Status.PROCESSING);
                    item.setLeaseOwner(workerId);
                    item.setLeaseToken(leaseToken);
                    item.setLeaseExpiresAtEpochMs(nowEpochMs + leaseDurationMs);
                    tx.set(ref, toMap(item));
                    return item;
                }).get());
            } catch (Exception e) {
                log.warn("Failed to claim outbox lease for {}: {}", outboxId, e.getMessage());
                return Optional.empty();
            }
        }

        NotificationOutbox item = memoryStore.get(outboxId);
        if (item == null) return Optional.empty();
        synchronized (item) {
            if (!isClaimable(item, nowEpochMs)) {
                return Optional.empty();
            }
            item.setStatus(NotificationOutbox.Status.PROCESSING);
            item.setLeaseOwner(workerId);
            item.setLeaseToken(leaseToken);
            item.setLeaseExpiresAtEpochMs(nowEpochMs + leaseDurationMs);
            return Optional.of(copyOf(item));
        }
    }

    @Override
    public boolean markDelivered(String outboxId, String leaseToken, long deliveredAtEpochMs) {
        checkConfiguredOrReady();
        if (firebaseConfig.isInitialized()) {
            try {
                Firestore db = FirestoreClient.getFirestore();
                DocumentReference ref = db.collection(COLLECTION).document(outboxId);
                return Boolean.TRUE.equals(db.runTransaction(tx -> {
                    DocumentSnapshot snap = tx.get(ref).get();
                    if (!snap.exists()) return false;
                    NotificationOutbox item = fromSnapshot(snap);
                    if (item.getStatus() != NotificationOutbox.Status.PROCESSING || !leaseToken.equals(item.getLeaseToken())) {
                        return false;
                    }
                    item.setStatus(NotificationOutbox.Status.DELIVERED);
                    item.setDeliveredAtEpochMs(deliveredAtEpochMs);
                    item.setLeaseExpiresAtEpochMs(0L);
                    item.setLastError(null);
                    tx.set(ref, toMap(item));
                    return true;
                }).get());
            } catch (Exception e) {
                throw new DatabaseUnavailableException("Failed to mark outbox delivered: " + e.getMessage(), e);
            }
        }

        NotificationOutbox item = memoryStore.get(outboxId);
        if (item == null) return false;
        synchronized (item) {
            if (item.getStatus() != NotificationOutbox.Status.PROCESSING || !leaseToken.equals(item.getLeaseToken())) {
                return false;
            }
            item.setStatus(NotificationOutbox.Status.DELIVERED);
            item.setDeliveredAtEpochMs(deliveredAtEpochMs);
            item.setLeaseExpiresAtEpochMs(0L);
            item.setLastError(null);
            return true;
        }
    }

    @Override
    public boolean markFailed(String outboxId, String leaseToken, String errorMessage, long nextAttemptAtEpochMs) {
        checkConfiguredOrReady();
        String safeError = sanitizeError(errorMessage);
        if (firebaseConfig.isInitialized()) {
            try {
                Firestore db = FirestoreClient.getFirestore();
                DocumentReference ref = db.collection(COLLECTION).document(outboxId);
                return Boolean.TRUE.equals(db.runTransaction(tx -> {
                    DocumentSnapshot snap = tx.get(ref).get();
                    if (!snap.exists()) return false;
                    NotificationOutbox item = fromSnapshot(snap);
                    if (item.getStatus() != NotificationOutbox.Status.PROCESSING || !leaseToken.equals(item.getLeaseToken())) {
                        return false;
                    }
                    applyFailure(item, safeError, nextAttemptAtEpochMs);
                    tx.set(ref, toMap(item));
                    return true;
                }).get());
            } catch (Exception e) {
                throw new DatabaseUnavailableException("Failed to record outbox failure: " + e.getMessage(), e);
            }
        }

        NotificationOutbox item = memoryStore.get(outboxId);
        if (item == null) return false;
        synchronized (item) {
            if (item.getStatus() != NotificationOutbox.Status.PROCESSING || !leaseToken.equals(item.getLeaseToken())) {
                return false;
            }
            applyFailure(item, safeError, nextAttemptAtEpochMs);
            return true;
        }
    }

    @Override
    public void clearAllForTesting() {
        memoryStore.clear();
    }

    private boolean isClaimable(NotificationOutbox item, long nowEpochMs) {
        if (item.getStatus() == NotificationOutbox.Status.PENDING && item.getNextAttemptAtEpochMs() <= nowEpochMs) {
            return true;
        }
        return item.getStatus() == NotificationOutbox.Status.PROCESSING
                && item.getLeaseExpiresAtEpochMs() > 0
                && item.getLeaseExpiresAtEpochMs() < nowEpochMs;
    }

    private void applyFailure(NotificationOutbox item, String safeError, long nextAttemptAtEpochMs) {
        int nextAttempts = item.getAttemptCount() + 1;
        item.setAttemptCount(nextAttempts);
        item.setLastError(safeError);
        item.setLeaseExpiresAtEpochMs(0L);
        if (nextAttempts >= item.getMaxAttempts()) {
            item.setStatus(NotificationOutbox.Status.DEAD_LETTER);
        } else {
            item.setStatus(NotificationOutbox.Status.PENDING);
            item.setNextAttemptAtEpochMs(nextAttemptAtEpochMs);
        }
    }

    private void normalize(NotificationOutbox o) {
        if (o.getRecipientSafeUid() == null && o.getRecipientUid() != null) {
            o.setRecipientSafeUid(KeyEncoder.encodeUid(o.getRecipientUid()));
        }
        if (o.getNotificationId() == null && o.getOutboxId() != null) {
            o.setNotificationId("notif_" + o.getOutboxId());
        }
    }

    private String sanitizeError(String raw) {
        if (raw == null || raw.isBlank()) return "Delivery failed";
        String cleaned = raw.replaceAll("[\\r\\n]+", " ").trim();
        return cleaned.length() > 300 ? cleaned.substring(0, 300) : cleaned;
    }

    private NotificationOutbox copyOf(NotificationOutbox src) {
        NotificationOutbox c = new NotificationOutbox();
        c.setOutboxId(src.getOutboxId());
        c.setNotificationId(src.getNotificationId());
        c.setEventType(src.getEventType());
        c.setSourceResourceType(src.getSourceResourceType());
        c.setSourceResourceId(src.getSourceResourceId());
        c.setFarmId(src.getFarmId());
        c.setRecipientUid(src.getRecipientUid());
        c.setRecipientSafeUid(src.getRecipientSafeUid());
        c.setTitle(src.getTitle());
        c.setBody(src.getBody());
        c.setStatus(src.getStatus());
        c.setAttemptCount(src.getAttemptCount());
        c.setMaxAttempts(src.getMaxAttempts());
        c.setNextAttemptAtEpochMs(src.getNextAttemptAtEpochMs());
        c.setLeaseOwner(src.getLeaseOwner());
        c.setLeaseToken(src.getLeaseToken());
        c.setLeaseExpiresAtEpochMs(src.getLeaseExpiresAtEpochMs());
        c.setLastError(src.getLastError());
        c.setCreatedAtEpochMs(src.getCreatedAtEpochMs());
        c.setDeliveredAtEpochMs(src.getDeliveredAtEpochMs());
        return c;
    }

    private Map<String, Object> toMap(NotificationOutbox o) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("outboxId", o.getOutboxId());
        map.put("notificationId", o.getNotificationId());
        map.put("eventType", o.getEventType());
        map.put("sourceResourceType", o.getSourceResourceType());
        map.put("sourceResourceId", o.getSourceResourceId());
        map.put("farmId", o.getFarmId());
        map.put("recipientUid", o.getRecipientUid());
        map.put("recipientSafeUid", o.getRecipientSafeUid());
        map.put("title", o.getTitle());
        map.put("body", o.getBody());
        map.put("status", o.getStatus().name());
        map.put("attemptCount", o.getAttemptCount());
        map.put("maxAttempts", o.getMaxAttempts());
        map.put("nextAttemptAtEpochMs", o.getNextAttemptAtEpochMs());
        map.put("leaseOwner", o.getLeaseOwner());
        map.put("leaseToken", o.getLeaseToken());
        map.put("leaseExpiresAtEpochMs", o.getLeaseExpiresAtEpochMs());
        map.put("lastError", o.getLastError());
        map.put("createdAtEpochMs", o.getCreatedAtEpochMs());
        map.put("deliveredAtEpochMs", o.getDeliveredAtEpochMs());
        return map;
    }

    private NotificationOutbox fromSnapshot(DocumentSnapshot doc) {
        NotificationOutbox o = new NotificationOutbox();
        o.setOutboxId(doc.getId());
        o.setNotificationId(doc.getString("notificationId"));
        o.setEventType(doc.getString("eventType"));
        o.setSourceResourceType(doc.getString("sourceResourceType"));
        o.setSourceResourceId(doc.getString("sourceResourceId"));
        o.setFarmId(doc.getString("farmId"));
        o.setRecipientUid(doc.getString("recipientUid"));
        o.setRecipientSafeUid(doc.getString("recipientSafeUid"));
        o.setTitle(doc.getString("title"));
        o.setBody(doc.getString("body"));
        String statusStr = doc.getString("status");
        o.setStatus(statusStr != null ? NotificationOutbox.Status.valueOf(statusStr) : NotificationOutbox.Status.PENDING);
        Long attempts = doc.getLong("attemptCount");
        o.setAttemptCount(attempts != null ? attempts.intValue() : 0);
        Long maxAttempts = doc.getLong("maxAttempts");
        o.setMaxAttempts(maxAttempts != null ? maxAttempts.intValue() : 5);
        Long next = doc.getLong("nextAttemptAtEpochMs");
        o.setNextAttemptAtEpochMs(next != null ? next : 0L);
        o.setLeaseOwner(doc.getString("leaseOwner"));
        o.setLeaseToken(doc.getString("leaseToken"));
        Long leaseExp = doc.getLong("leaseExpiresAtEpochMs");
        o.setLeaseExpiresAtEpochMs(leaseExp != null ? leaseExp : 0L);
        o.setLastError(doc.getString("lastError"));
        Long created = doc.getLong("createdAtEpochMs");
        o.setCreatedAtEpochMs(created != null ? created : 0L);
        o.setDeliveredAtEpochMs(doc.getLong("deliveredAtEpochMs"));
        return o;
    }
}
