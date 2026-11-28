import { describe, it, expect, vi, beforeEach } from 'vitest';
import { notificationService } from './notificationService';
import { apiClient } from './apiClient';

vi.mock('./apiClient', () => ({
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
  },
}));

describe('NotificationService Frontend Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('list calls GET /users/me/notifications with size and optional cursor', async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce({
      data: {
        success: true,
        data: { items: [], nextCursor: null, hasNext: false, pageSize: 20 },
        message: 'OK',
      },
    });

    await notificationService.list('cursor-abc', 15);
    expect(apiClient.get).toHaveBeenCalledWith('/users/me/notifications', {
      params: { size: 15, cursor: 'cursor-abc' },
    });
  });

  it('getUnreadCount calls GET /users/me/notifications/unread-count', async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce({
      data: { success: true, data: { unreadCount: 3 }, message: 'OK' },
    });

    const resp = await notificationService.getUnreadCount();
    expect(apiClient.get).toHaveBeenCalledWith('/users/me/notifications/unread-count');
    expect(resp.data?.unreadCount).toBe(3);
  });

  it('markAsRead calls PATCH /users/me/notifications/{id}/read', async () => {
    vi.mocked(apiClient.patch).mockResolvedValueOnce({
      data: { success: true, data: { id: 'notif-1', isRead: true }, message: 'OK' },
    });

    await notificationService.markAsRead('notif-1');
    expect(apiClient.patch).toHaveBeenCalledWith('/users/me/notifications/notif-1/read');
  });

  it('markAllAsRead calls POST /users/me/notifications/read-all', async () => {
    vi.mocked(apiClient.post).mockResolvedValueOnce({
      data: { success: true, data: { updatedCount: 4 }, message: 'OK' },
    });

    const resp = await notificationService.markAllAsRead();
    expect(apiClient.post).toHaveBeenCalledWith('/users/me/notifications/read-all');
    expect(resp.data?.updatedCount).toBe(4);
  });
});
