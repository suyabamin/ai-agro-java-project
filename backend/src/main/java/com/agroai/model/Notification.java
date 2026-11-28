package com.agroai.model;

import java.time.Instant;

/**
 * In-app notification stored in Firestore collection 'notifications/{notificationId}'.
 * Always scoped to a single recipient by their UID (and safeUid for index queries).
 */
public class Notification {

    private String id;
    private String recipientUid;
    private String recipientSafeUid;

    /** Discriminates the notification type for icon and copy selection on the client. */
    private String type; // JOB_APPLICATION_RECEIVED | FIELD_ASSIGNMENT_CREATED | APPLICATION_STATUS_CHANGED | GENERIC

    private String title;
    private String body;

    /** Optional: the resource type this notification relates to, e.g. "job_application". */
    private String resourceType;

    /** Optional: the resource document ID. */
    private String resourceId;

    /** Optional: farm context, if applicable. */
    private String farmId;

    /** Optional: outbox event ID for end-to-end delivery traceability. */
    private String outboxId;

    private boolean isRead;
    private Instant createdAt;
    private long createdAtEpochMs;

    public Notification() {
        this.createdAt = Instant.now();
        this.createdAtEpochMs = this.createdAt.toEpochMilli();
        this.isRead = false;
    }

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }

    public String getRecipientUid() { return recipientUid; }
    public void setRecipientUid(String recipientUid) { this.recipientUid = recipientUid; }

    public String getRecipientSafeUid() { return recipientSafeUid; }
    public void setRecipientSafeUid(String recipientSafeUid) { this.recipientSafeUid = recipientSafeUid; }

    public String getType() { return type; }
    public void setType(String type) { this.type = type; }

    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }

    public String getBody() { return body; }
    public void setBody(String body) { this.body = body; }

    public String getResourceType() { return resourceType; }
    public void setResourceType(String resourceType) { this.resourceType = resourceType; }

    public String getResourceId() { return resourceId; }
    public void setResourceId(String resourceId) { this.resourceId = resourceId; }

    public String getFarmId() { return farmId; }
    public void setFarmId(String farmId) { this.farmId = farmId; }

    public String getOutboxId() { return outboxId; }
    public void setOutboxId(String outboxId) { this.outboxId = outboxId; }

    public boolean isRead() { return isRead; }
    public void setRead(boolean read) { isRead = read; }

    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) {
        this.createdAt = createdAt;
        this.createdAtEpochMs = createdAt != null ? createdAt.toEpochMilli() : 0L;
    }

    public long getCreatedAtEpochMs() { return createdAtEpochMs; }
    public void setCreatedAtEpochMs(long createdAtEpochMs) { this.createdAtEpochMs = createdAtEpochMs; }
}
