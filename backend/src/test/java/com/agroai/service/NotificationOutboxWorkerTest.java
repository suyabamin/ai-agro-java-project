package com.agroai.service;

import com.agroai.config.FirebaseConfig;
import com.agroai.model.Notification;
import com.agroai.model.NotificationOutbox;
import com.agroai.repository.FirestoreNotificationOutboxRepository;
import com.agroai.repository.FirestoreNotificationRepository;
import com.agroai.repository.NotificationRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;

@DisplayName("NotificationOutboxWorker Reliability, Fencing & Recovery Tests")
class NotificationOutboxWorkerTest {

    private FirestoreNotificationOutboxRepository outboxRepo;
    private FirestoreNotificationRepository notifRepo;
    private NotificationOutboxWorker worker;

    @BeforeEach
    void setUp() {
        FirebaseConfig cfg = new FirebaseConfig();
        outboxRepo = new FirestoreNotificationOutboxRepository(cfg);
        notifRepo = new FirestoreNotificationRepository(cfg);
        worker = new NotificationOutboxWorker(outboxRepo, notifRepo);
    }

    @Test
    @DisplayName("Idempotency: duplicate enqueue and repeated delivery produce a single notification")
    void idempotentDeliveryAndDeduplication() {
        NotificationOutbox first = outboxRepo.saveIfAbsent(worker.buildOutboxRecord(
                "owner-1", "JOB_APPLICATION_RECEIVED", "New application", "Body",
                "job_application", "app-1", "farm-1", "submitted"));
        NotificationOutbox duplicate = outboxRepo.saveIfAbsent(worker.buildOutboxRecord(
                "owner-1", "JOB_APPLICATION_RECEIVED", "New application", "Body",
                "job_application", "app-1", "farm-1", "submitted"));

        assertEquals(first.getOutboxId(), duplicate.getOutboxId());
        assertTrue(worker.processSingle(first.getOutboxId(), System.currentTimeMillis()));

        // Even if a second notification saveIfAbsent runs with same ID, count remains 1
        Notification n = new Notification();
        n.setId(first.getNotificationId());
        n.setRecipientUid("owner-1");
        n.setType("JOB_APPLICATION_RECEIVED");
        assertFalse(notifRepo.saveIfAbsent(n));
        assertEquals(1, notifRepo.findByRecipientPage("owner-1", null, 20).items().size());
    }

    @Test
    @DisplayName("Lease expiry recovery: expired PROCESSING lease is reclaimed and delivered by another worker")
    void leaseExpiryCrashRecovery() {
        NotificationOutbox obx = worker.enqueueStandalone(
                "farmer-1", "FIELD_ASSIGNMENT_CREATED", "Assigned", "Field A",
                "field_assignment", "asgn-1", "farm-1", "assigned");

        long t0 = System.currentTimeMillis();
        // Worker 1 claims lease for 30s and "crashes"
        Optional<NotificationOutbox> claimed = outboxRepo.tryClaimLease(
                obx.getOutboxId(), "crashed-worker", "stale-token", t0, 30_000L);
        assertTrue(claimed.isPresent());
        assertEquals(NotificationOutbox.Status.PROCESSING, claimed.get().getStatus());

        // Before expiry, cannot be claimed
        assertTrue(outboxRepo.tryClaimLease(obx.getOutboxId(), "w2", "t2", t0 + 10_000L, 30_000L).isEmpty());

        // After expiry, worker recovers and delivers
        assertTrue(worker.processSingle(obx.getOutboxId(), t0 + 31_000L));
        NotificationOutbox delivered = outboxRepo.findById(obx.getOutboxId()).orElseThrow();
        assertEquals(NotificationOutbox.Status.DELIVERED, delivered.getStatus());
        assertEquals(1, notifRepo.findByRecipientPage("farmer-1", null, 20).items().size());
    }

    @Test
    @DisplayName("Stale worker fencing: outdated leaseToken cannot markDelivered or markFailed")
    void staleWorkerFencingProtection() {
        NotificationOutbox obx = worker.enqueueStandalone(
                "farmer-2", "FIELD_ASSIGNMENT_CREATED", "Assigned", "Field B",
                "field_assignment", "asgn-2", "farm-1", "assigned");

        long t0 = System.currentTimeMillis();
        outboxRepo.tryClaimLease(obx.getOutboxId(), "w1", "token-1", t0, 30_000L);
        // Lease expires and w2 claims with token-2
        outboxRepo.tryClaimLease(obx.getOutboxId(), "w2", "token-2", t0 + 35_000L, 30_000L);

        assertFalse(outboxRepo.markDelivered(obx.getOutboxId(), "token-1", t0 + 36_000L));
        assertFalse(outboxRepo.markFailed(obx.getOutboxId(), "token-1", "err", t0 + 40_000L));
        assertTrue(outboxRepo.markDelivered(obx.getOutboxId(), "token-2", t0 + 36_000L));
    }

    @Test
    @DisplayName("Retry, exponential backoff, and DEAD_LETTER after 5 failed attempts")
    void retryBackoffAndDeadLetter() {
        NotificationRepository failingRepo = new NotificationRepository() {
            @Override public Notification save(Notification n) { throw new RuntimeException("Simulated outage"); }
            @Override public boolean saveIfAbsent(Notification n) { throw new RuntimeException("Simulated outage\nwith newline"); }
            @Override public Optional<Notification> findById(String id) { return Optional.empty(); }
            @Override public com.agroai.repository.CursorPage<Notification> findByRecipientPage(String u, String c, int l) { return null; }
            @Override public long countUnreadByRecipient(String u) { return 0; }
            @Override public boolean markAsRead(String u, String id) { return false; }
            @Override public int markAllAsRead(String u) { return 0; }
        };

        NotificationOutboxWorker failingWorker = new NotificationOutboxWorker(outboxRepo, failingRepo);
        NotificationOutbox obx = failingWorker.enqueueStandalone(
                "owner-2", "JOB_APPLICATION_RECEIVED", "App", "Body",
                "job_application", "app-99", "farm-1", "submitted");

        long now = System.currentTimeMillis();
        for (int attempt = 1; attempt <= 5; attempt++) {
            assertFalse(failingWorker.processSingle(obx.getOutboxId(), now));
            NotificationOutbox state = outboxRepo.findById(obx.getOutboxId()).orElseThrow();
            assertEquals(attempt, state.getAttemptCount());
            if (attempt < 5) {
                assertEquals(NotificationOutbox.Status.PENDING, state.getStatus());
                assertTrue(state.getNextAttemptAtEpochMs() > now);
                now = state.getNextAttemptAtEpochMs() + 1;
            } else {
                assertEquals(NotificationOutbox.Status.DEAD_LETTER, state.getStatus());
                assertFalse(state.getLastError().contains("\n"));
            }
        }
    }

    @Test
    @DisplayName("Concurrent workers claim and deliver each outbox item exactly once")
    void concurrentWorkersSingleDelivery() throws InterruptedException {
        List<String> ids = new ArrayList<>();
        for (int i = 0; i < 10; i++) {
            ids.add(worker.enqueueStandalone(
                    "farmer-conc", "FIELD_ASSIGNMENT_CREATED", "T" + i, "B" + i,
                    "field_assignment", "asgn-c-" + i, "farm-1", "assigned").getOutboxId());
        }

        AtomicInteger deliveries = new AtomicInteger(0);
        ExecutorService pool = Executors.newFixedThreadPool(4);
        CountDownLatch latch = new CountDownLatch(4);
        for (int w = 0; w < 4; w++) {
            pool.submit(() -> {
                try {
                    for (String id : ids) {
                        if (worker.processSingle(id, System.currentTimeMillis())) {
                            deliveries.incrementAndGet();
                        }
                    }
                } finally {
                    latch.countDown();
                }
            });
        }
        latch.await();
        pool.shutdown();

        assertEquals(10, deliveries.get());
        assertEquals(10, notifRepo.findByRecipientPage("farmer-conc", null, 50).items().size());
    }

    @Test
    @DisplayName("Backoff computation stays within [1000ms, 3600000ms] for large attempt counts")
    void backoffNeverExceedsLimits() {
        for (int attempt = 0; attempt <= 25; attempt++) {
            long delay = NotificationOutboxWorker.computeBackoffMs(attempt);
            assertTrue(delay >= 1_000L, "Backoff below 1s for attempt " + attempt + ": " + delay);
            assertTrue(delay <= 3_600_000L, "Backoff exceeded 1h for attempt " + attempt + ": " + delay);
        }
    }
}
