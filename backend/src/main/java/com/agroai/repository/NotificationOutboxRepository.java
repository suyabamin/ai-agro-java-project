package com.agroai.repository;

import com.agroai.model.NotificationOutbox;
import com.google.cloud.firestore.Transaction;

import java.util.List;
import java.util.Optional;

public interface NotificationOutboxRepository {

    NotificationOutbox saveIfAbsent(NotificationOutbox outbox);

    void saveInTransaction(Transaction transaction, NotificationOutbox outbox);

    Optional<NotificationOutbox> findById(String outboxId);

    List<NotificationOutbox> findClaimable(long nowEpochMs, int limit);

    /**
     * Atomically claims a lease for an outbox item if it is PENDING and due,
     * or PROCESSING with an expired lease. Returns the claimed record with its new leaseToken.
     */
    Optional<NotificationOutbox> tryClaimLease(String outboxId, String workerId, String leaseToken, long nowEpochMs, long leaseDurationMs);

    /**
     * Marks an outbox item as DELIVERED only if its current leaseToken matches (fencing check).
     */
    boolean markDelivered(String outboxId, String leaseToken, long deliveredAtEpochMs);

    /**
     * Records a failed attempt only if its current leaseToken matches (fencing check).
     * Transitions to DEAD_LETTER when attemptCount >= maxAttempts.
     */
    boolean markFailed(String outboxId, String leaseToken, String errorMessage, long nextAttemptAtEpochMs);

    void clearAllForTesting();
}
