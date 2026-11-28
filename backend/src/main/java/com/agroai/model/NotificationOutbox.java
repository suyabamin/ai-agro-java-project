package com.agroai.model;

/**
 * Durable transactional outbox record stored in Firestore collection 'notification_outbox/{outboxId}'.
 * Guarantees idempotent, lease-fenced delivery of notifications with exponential backoff and dead-lettering.
 */
public class NotificationOutbox {

    public enum Status {
        PENDING,
        PROCESSING,
        DELIVERED,
        DEAD_LETTER
    }

    private String outboxId;
    private String notificationId;
    private String eventType;
    private String sourceResourceType;
    private String sourceResourceId;
    private String farmId;
    private String recipientUid;
    private String recipientSafeUid;
    private String title;
    private String body;

    private Status status = Status.PENDING;
    private int attemptCount = 0;
    private int maxAttempts = 5;
    private long nextAttemptAtEpochMs;
    private String leaseOwner;
    private String leaseToken;
    private long leaseExpiresAtEpochMs;
    private String lastError;
    private long createdAtEpochMs;
    private Long deliveredAtEpochMs;

    public NotificationOutbox() {
        long now = System.currentTimeMillis();
        this.createdAtEpochMs = now;
        this.nextAttemptAtEpochMs = now;
    }

    public String getOutboxId() { return outboxId; }
    public void setOutboxId(String outboxId) { this.outboxId = outboxId; }

    public String getNotificationId() { return notificationId; }
    public void setNotificationId(String notificationId) { this.notificationId = notificationId; }

    public String getEventType() { return eventType; }
    public void setEventType(String eventType) { this.eventType = eventType; }

    public String getSourceResourceType() { return sourceResourceType; }
    public void setSourceResourceType(String sourceResourceType) { this.sourceResourceType = sourceResourceType; }

    public String getSourceResourceId() { return sourceResourceId; }
    public void setSourceResourceId(String sourceResourceId) { this.sourceResourceId = sourceResourceId; }

    public String getFarmId() { return farmId; }
    public void setFarmId(String farmId) { this.farmId = farmId; }

    public String getRecipientUid() { return recipientUid; }
    public void setRecipientUid(String recipientUid) { this.recipientUid = recipientUid; }

    public String getRecipientSafeUid() { return recipientSafeUid; }
    public void setRecipientSafeUid(String recipientSafeUid) { this.recipientSafeUid = recipientSafeUid; }

    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }

    public String getBody() { return body; }
    public void setBody(String body) { this.body = body; }

    public Status getStatus() { return status; }
    public void setStatus(Status status) { this.status = status; }

    public int getAttemptCount() { return attemptCount; }
    public void setAttemptCount(int attemptCount) { this.attemptCount = attemptCount; }

    public int getMaxAttempts() { return maxAttempts; }
    public void setMaxAttempts(int maxAttempts) { this.maxAttempts = maxAttempts; }

    public long getNextAttemptAtEpochMs() { return nextAttemptAtEpochMs; }
    public void setNextAttemptAtEpochMs(long nextAttemptAtEpochMs) { this.nextAttemptAtEpochMs = nextAttemptAtEpochMs; }

    public String getLeaseOwner() { return leaseOwner; }
    public void setLeaseOwner(String leaseOwner) { this.leaseOwner = leaseOwner; }

    public String getLeaseToken() { return leaseToken; }
    public void setLeaseToken(String leaseToken) { this.leaseToken = leaseToken; }

    public long getLeaseExpiresAtEpochMs() { return leaseExpiresAtEpochMs; }
    public void setLeaseExpiresAtEpochMs(long leaseExpiresAtEpochMs) { this.leaseExpiresAtEpochMs = leaseExpiresAtEpochMs; }

    public String getLastError() { return lastError; }
    public void setLastError(String lastError) { this.lastError = lastError; }

    public long getCreatedAtEpochMs() { return createdAtEpochMs; }
    public void setCreatedAtEpochMs(long createdAtEpochMs) { this.createdAtEpochMs = createdAtEpochMs; }

    public Long getDeliveredAtEpochMs() { return deliveredAtEpochMs; }
    public void setDeliveredAtEpochMs(Long deliveredAtEpochMs) { this.deliveredAtEpochMs = deliveredAtEpochMs; }
}
