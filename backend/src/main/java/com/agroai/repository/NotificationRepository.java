package com.agroai.repository;

import com.agroai.model.Notification;

import java.util.Optional;

public interface NotificationRepository {

    Notification save(Notification notification);

    /**
     * Idempotent insert: creates the notification only if no document with notification.getId() exists yet.
     * Returns true if inserted, false if it already existed.
     */
    boolean saveIfAbsent(Notification notification);

    Optional<Notification> findById(String notificationId);

    CursorPage<Notification> findByRecipientPage(String recipientUid, String cursorId, int limit);

    long countUnreadByRecipient(String recipientUid);

    boolean markAsRead(String recipientUid, String notificationId);

    int markAllAsRead(String recipientUid);
}
