package com.agroai.service;

import com.agroai.dto.CursorPageResponse;
import com.agroai.dto.NotificationResponseDTO;
import com.agroai.dto.UnreadCountDTO;
import com.agroai.model.Notification;
import com.agroai.repository.CursorPage;
import com.agroai.repository.NotificationRepository;
import com.agroai.util.CursorPagination;
import com.agroai.util.KeyEncoder;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.UUID;

@Service
public class NotificationService {

    private static final Logger log = LoggerFactory.getLogger(NotificationService.class);

    private final NotificationRepository notificationRepository;

    public NotificationService(NotificationRepository notificationRepository) {
        this.notificationRepository = notificationRepository;
    }

    public Notification createNotification(String recipientUid,
                                           String type,
                                           String title,
                                           String body,
                                           String resourceType,
                                           String resourceId,
                                           String farmId) {
        if (recipientUid == null || recipientUid.isBlank()) {
            throw new IllegalArgumentException("recipientUid is required");
        }
        Notification n = new Notification();
        n.setId("notif-" + UUID.randomUUID());
        n.setRecipientUid(recipientUid.trim());
        n.setRecipientSafeUid(KeyEncoder.encodeUid(recipientUid.trim()));
        n.setType(type != null && !type.isBlank() ? type : "GENERIC");
        n.setTitle(title);
        n.setBody(body);
        n.setResourceType(resourceType);
        n.setResourceId(resourceId);
        n.setFarmId(farmId);
        n.setRead(false);
        n.setCreatedAt(Instant.now());
        return notificationRepository.save(n);
    }

    /**
     * Best-effort notification dispatch that never breaks the primary business transaction.
     */
    public void tryNotify(String recipientUid,
                          String type,
                          String title,
                          String body,
                          String resourceType,
                          String resourceId,
                          String farmId) {
        try {
            if (recipientUid == null || recipientUid.isBlank()) {
                return;
            }
            createNotification(recipientUid, type, title, body, resourceType, resourceId, farmId);
        } catch (Exception e) {
            log.warn("Best-effort notification dispatch failed for recipient {}: {}", recipientUid, e.getMessage());
        }
    }

    public CursorPageResponse<NotificationResponseDTO> getNotifications(String recipientUid, String cursor, Integer size) {
        if (recipientUid == null || recipientUid.isBlank()) {
            throw new IllegalArgumentException("recipientUid is required");
        }
        int pageSize = Math.min(50, CursorPagination.validatePageSize(size));
        CursorPage<Notification> page = notificationRepository.findByRecipientPage(
                recipientUid, CursorPagination.decode(cursor), pageSize);
        return CursorPageResponse.map(page, pageSize, NotificationResponseDTO::fromEntity, CursorPagination::encode);
    }

    public UnreadCountDTO getUnreadCount(String recipientUid) {
        if (recipientUid == null || recipientUid.isBlank()) {
            throw new IllegalArgumentException("recipientUid is required");
        }
        return new UnreadCountDTO(notificationRepository.countUnreadByRecipient(recipientUid));
    }

    public void markAsRead(String recipientUid, String notificationId) {
        if (recipientUid == null || recipientUid.isBlank()) {
            throw new IllegalArgumentException("recipientUid is required");
        }
        if (notificationId == null || notificationId.isBlank()) {
            throw new IllegalArgumentException("notificationId is required");
        }
        boolean updated = notificationRepository.markAsRead(recipientUid, notificationId);
        if (!updated) {
            boolean exists = notificationRepository.findById(notificationId).isPresent();
            if (exists) {
                throw new IllegalArgumentException("Notification not owned by recipient");
            }
            throw new IllegalArgumentException("Notification not found");
        }
    }

    public int markAllAsRead(String recipientUid) {
        if (recipientUid == null || recipientUid.isBlank()) {
            throw new IllegalArgumentException("recipientUid is required");
        }
        return notificationRepository.markAllAsRead(recipientUid);
    }
}
