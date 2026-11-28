package com.agroai.service;

import com.agroai.config.FirebaseConfig;
import com.agroai.dto.CursorPageResponse;
import com.agroai.dto.NotificationResponseDTO;
import com.agroai.model.Notification;
import com.agroai.repository.FirestoreNotificationRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import static org.junit.jupiter.api.Assertions.*;

@DisplayName("NotificationService Unit Tests")
class NotificationServiceTest {

    private NotificationService notificationService;

    @BeforeEach
    void setUp() {
        FirebaseConfig config = new FirebaseConfig();
        FirestoreNotificationRepository repo = new FirestoreNotificationRepository(config);
        notificationService = new NotificationService(repo);
    }

    @Test
    @DisplayName("Creates notifications scoped to recipient and tracks unread count")
    void createsAndCountsNotifications() {
        notificationService.createNotification(
                "owner-1",
                "JOB_APPLICATION_RECEIVED",
                "New job application received",
                "Rahim applied for Rice Instructor.",
                "job_application",
                "app-1",
                "farm-1"
        );
        notificationService.createNotification(
                "farmer-1",
                "FIELD_ASSIGNMENT_CREATED",
                "New field assignment",
                "You have been assigned to Field A.",
                "field_assignment",
                "assign-1",
                "farm-1"
        );

        assertEquals(1, notificationService.getUnreadCount("owner-1").getUnreadCount());
        assertEquals(1, notificationService.getUnreadCount("farmer-1").getUnreadCount());

        CursorPageResponse<NotificationResponseDTO> ownerPage = notificationService.getNotifications("owner-1", null, 20);
        assertEquals(1, ownerPage.items().size());
        assertEquals("JOB_APPLICATION_RECEIVED", ownerPage.items().get(0).getType());
        assertFalse(ownerPage.items().get(0).isRead());
    }

    @Test
    @DisplayName("Enforces recipient isolation on markAsRead and supports markAllAsRead")
    void enforcesRecipientIsolation() {
        Notification n1 = notificationService.createNotification(
                "farmer-1",
                "FIELD_ASSIGNMENT_CREATED",
                "Assigned",
                "Assigned to Field B.",
                "field_assignment",
                "assign-2",
                "farm-1"
        );
        notificationService.createNotification(
                "farmer-1",
                "APPLICATION_STATUS_CHANGED",
                "Approved",
                "Application approved.",
                "job_application",
                "app-2",
                "farm-1"
        );

        assertThrows(IllegalArgumentException.class, () ->
                notificationService.markAsRead("other-user", n1.getId()));

        notificationService.markAsRead("farmer-1", n1.getId());
        assertEquals(1, notificationService.getUnreadCount("farmer-1").getUnreadCount());

        int marked = notificationService.markAllAsRead("farmer-1");
        assertEquals(1, marked);
        assertEquals(0, notificationService.getUnreadCount("farmer-1").getUnreadCount());
    }

    @Test
    @DisplayName("Paginates across pages without skipping or duplicating items even when a new notification arrives")
    void paginationStability() throws InterruptedException {
        for (int i = 1; i <= 5; i++) {
            notificationService.createNotification("user-p", "GENERIC", "Title " + i, "Body " + i, null, null, null);
            Thread.sleep(5);
        }

        CursorPageResponse<NotificationResponseDTO> page1 = notificationService.getNotifications("user-p", null, 2);
        assertEquals(2, page1.items().size());
        assertTrue(page1.hasNext());

        // Insert a newer notification while paginating
        Thread.sleep(5);
        notificationService.createNotification("user-p", "GENERIC", "Title 6", "Body 6", null, null, null);

        CursorPageResponse<NotificationResponseDTO> page2 = notificationService.getNotifications("user-p", page1.nextCursor(), 2);
        CursorPageResponse<NotificationResponseDTO> page3 = notificationService.getNotifications("user-p", page2.nextCursor(), 2);

        List<String> collectedIds = new ArrayList<>();
        page1.items().forEach(n -> collectedIds.add(n.getId()));
        page2.items().forEach(n -> collectedIds.add(n.getId()));
        page3.items().forEach(n -> collectedIds.add(n.getId()));

        Set<String> uniqueIds = new HashSet<>(collectedIds);
        assertEquals(5, collectedIds.size(), "Should return all 5 original items without duplicates");
        assertEquals(5, uniqueIds.size(), "All IDs across pages must be unique");
    }

    @Test
    @DisplayName("Concurrent markAsRead operations are thread-safe")
    void concurrentMarkAsReadSafety() throws InterruptedException {
        List<Notification> created = new ArrayList<>();
        for (int i = 0; i < 10; i++) {
            created.add(notificationService.createNotification("user-c", "GENERIC", "T" + i, "B" + i, null, null, null));
        }

        ExecutorService pool = Executors.newFixedThreadPool(4);
        CountDownLatch latch = new CountDownLatch(created.size());
        for (Notification n : created) {
            pool.submit(() -> {
                try {
                    notificationService.markAsRead("user-c", n.getId());
                } finally {
                    latch.countDown();
                }
            });
        }
        latch.await();
        pool.shutdown();

        assertEquals(0, notificationService.getUnreadCount("user-c").getUnreadCount());
    }
}
