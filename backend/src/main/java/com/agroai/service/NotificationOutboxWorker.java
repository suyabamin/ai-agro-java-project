package com.agroai.service;

import com.agroai.model.Notification;
import com.agroai.model.NotificationOutbox;
import com.agroai.repository.NotificationOutboxRepository;
import com.agroai.repository.NotificationRepository;
import com.agroai.util.KeyEncoder;
import com.google.cloud.firestore.Transaction;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Async;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.HexFormat;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;

/**
 * Transactional Outbox coordinator & lease-fenced delivery worker.
 */
@Service
public class NotificationOutboxWorker {

    private static final Logger log = LoggerFactory.getLogger(NotificationOutboxWorker.class);
    private static final long BASE_BACKOFF_MS = 15_000L;
    private static final long MAX_BACKOFF_MS = 3_600_000L;

    private final NotificationOutboxRepository outboxRepository;
    private final NotificationRepository notificationRepository;
    private final String workerId = "worker-" + UUID.randomUUID().toString().substring(0, 8);

    @Value("${agroai.notifications.outbox.enabled:true}")
    private boolean outboxEnabled = true;

    @Value("${agroai.notifications.outbox.lease-ms:30000}")
    private long leaseDurationMs = 30_000L;

    @Value("${agroai.notifications.outbox.max-attempts:5}")
    private int maxAttempts = 5;

    public NotificationOutboxWorker(NotificationOutboxRepository outboxRepository,
                                    NotificationRepository notificationRepository) {
        this.outboxRepository = outboxRepository;
        this.notificationRepository = notificationRepository;
    }

    public static String buildIdempotencyKey(String eventType, String sourceResourceId, String recipientUid, String qualifier) {
        String safeUid = KeyEncoder.encodeUid(recipientUid.trim());
        String raw = String.join(":",
                eventType != null ? eventType : "GENERIC",
                sourceResourceId != null ? sourceResourceId : "none",
                safeUid,
                qualifier != null ? qualifier : "v1");
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(raw.getBytes(StandardCharsets.UTF_8));
            return "obx_" + HexFormat.of().formatHex(digest, 0, 16);
        } catch (Exception e) {
            return "obx_" + UUID.nameUUIDFromBytes(raw.getBytes(StandardCharsets.UTF_8));
        }
    }

    public NotificationOutbox buildOutboxRecord(String recipientUid,
                                                String eventType,
                                                String title,
                                                String body,
                                                String resourceType,
                                                String resourceId,
                                                String farmId,
                                                String qualifier) {
        String outboxId = buildIdempotencyKey(eventType, resourceId, recipientUid, qualifier);
        NotificationOutbox outbox = new NotificationOutbox();
        outbox.setOutboxId(outboxId);
        outbox.setNotificationId("notif_" + outboxId);
        outbox.setEventType(eventType != null ? eventType : "GENERIC");
        outbox.setSourceResourceType(resourceType);
        outbox.setSourceResourceId(resourceId);
        outbox.setFarmId(farmId);
        outbox.setRecipientUid(recipientUid.trim());
        outbox.setRecipientSafeUid(KeyEncoder.encodeUid(recipientUid.trim()));
        outbox.setTitle(title);
        outbox.setBody(body);
        outbox.setStatus(NotificationOutbox.Status.PENDING);
        outbox.setMaxAttempts(maxAttempts);
        return outbox;
    }

    public NotificationOutbox enqueueInTransaction(Transaction tx,
                                                   String recipientUid,
                                                   String eventType,
                                                   String title,
                                                   String body,
                                                   String resourceType,
                                                   String resourceId,
                                                   String farmId,
                                                   String qualifier) {
        NotificationOutbox outbox = buildOutboxRecord(recipientUid, eventType, title, body, resourceType, resourceId, farmId, qualifier);
        outboxRepository.saveInTransaction(tx, outbox);
        return outbox;
    }

    public NotificationOutbox enqueueStandalone(String recipientUid,
                                                String eventType,
                                                String title,
                                                String body,
                                                String resourceType,
                                                String resourceId,
                                                String farmId,
                                                String qualifier) {
        NotificationOutbox outbox = buildOutboxRecord(recipientUid, eventType, title, body, resourceType, resourceId, farmId, qualifier);
        return outboxRepository.saveIfAbsent(outbox);
    }

    @Async("analysisTaskExecutor")
    public void triggerImmediateDelivery(String outboxId) {
        if (!outboxEnabled || outboxId == null) return;
        processSingle(outboxId, System.currentTimeMillis());
    }

    @Scheduled(fixedDelayString = "${agroai.notifications.outbox.poll-delay-ms:15000}")
    public void pollAndDeliver() {
        if (!outboxEnabled) return;
        long now = System.currentTimeMillis();
        List<NotificationOutbox> claimable = outboxRepository.findClaimable(now, 25);
        for (NotificationOutbox candidate : claimable) {
            processSingle(candidate.getOutboxId(), System.currentTimeMillis());
        }
    }

    public boolean processSingle(String outboxId, long nowEpochMs) {
        String leaseToken = UUID.randomUUID().toString();
        Optional<NotificationOutbox> claimedOpt = outboxRepository.tryClaimLease(
                outboxId, workerId, leaseToken, nowEpochMs, leaseDurationMs);
        if (claimedOpt.isEmpty()) {
            return false;
        }
        NotificationOutbox claimed = claimedOpt.get();
        try {
            Notification notification = new Notification();
            notification.setId(claimed.getNotificationId());
            notification.setOutboxId(claimed.getOutboxId());
            notification.setRecipientUid(claimed.getRecipientUid());
            notification.setRecipientSafeUid(claimed.getRecipientSafeUid());
            notification.setType(claimed.getEventType());
            notification.setTitle(claimed.getTitle());
            notification.setBody(claimed.getBody());
            notification.setResourceType(claimed.getSourceResourceType());
            notification.setResourceId(claimed.getSourceResourceId());
            notification.setFarmId(claimed.getFarmId());
            notification.setRead(false);
            notification.setCreatedAt(Instant.ofEpochMilli(claimed.getCreatedAtEpochMs()));

            notificationRepository.saveIfAbsent(notification);
            return outboxRepository.markDelivered(claimed.getOutboxId(), leaseToken, System.currentTimeMillis());
        } catch (Exception e) {
            long nextAttempt = nowEpochMs + computeBackoffMs(claimed.getAttemptCount() + 1);
            outboxRepository.markFailed(claimed.getOutboxId(), leaseToken, e.getClass().getSimpleName() + ": " + e.getMessage(), nextAttempt);
            if (claimed.getAttemptCount() + 1 >= claimed.getMaxAttempts()) {
                log.error("Notification outbox {} moved to DEAD_LETTER after {} attempts (eventType={}, resourceId={})",
                        claimed.getOutboxId(), claimed.getAttemptCount() + 1, claimed.getEventType(), claimed.getSourceResourceId());
            } else {
                log.warn("Notification outbox {} delivery attempt {} failed; retry scheduled (eventType={})",
                        claimed.getOutboxId(), claimed.getAttemptCount() + 1, claimed.getEventType());
            }
            return false;
        }
    }

    public static long computeBackoffMs(int attemptNumber) {
        int exp = Math.max(0, Math.min(attemptNumber - 1, 5));
        int shift = Math.min(exp * 2, 20);
        long base = Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * (1L << shift));
        long jitterRange = Math.max(1L, base / 10L);
        long jitter = ThreadLocalRandom.current().nextLong(-jitterRange, jitterRange + 1);
        return Math.min(MAX_BACKOFF_MS, Math.max(1_000L, base + jitter));
    }

    public void setOutboxEnabled(boolean outboxEnabled) {
        this.outboxEnabled = outboxEnabled;
    }

    public void setLeaseDurationMs(long leaseDurationMs) {
        this.leaseDurationMs = leaseDurationMs;
    }
}
