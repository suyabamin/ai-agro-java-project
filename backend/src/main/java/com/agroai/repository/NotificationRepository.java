package com.agroai.repository;

import com.agroai.model.Notification;

import java.util.Optional;

public interface NotificationRepository {

    Notification save(Notification notification);

    Optional<Notification> findById(String notificationId);

    CursorPage<Notification> findByRecipientPage(String recipientUid, String cursorId, int limit);

    long countUnreadByRecipient(String recipientUid);

    boolean markAsRead(String recipientUid, String notificationId);

    int markAllAsRead(String recipientUid);
}
