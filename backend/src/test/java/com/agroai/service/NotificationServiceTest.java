package com.agroai.service;

import com.agroai.config.FirebaseConfig;
import com.agroai.dto.CursorPageResponse;
import com.agroai.dto.NotificationResponseDTO;
import com.agroai.model.Notification;
import com.agroai.repository.FirestoreNotificationRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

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
}
