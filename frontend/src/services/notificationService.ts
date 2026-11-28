import { apiClient } from './apiClient';
import type { ApiResponse } from '../types/api';

export interface NotificationItem {
  id: string;
  type: 'JOB_APPLICATION_RECEIVED' | 'FIELD_ASSIGNMENT_CREATED' | 'APPLICATION_STATUS_CHANGED' | 'GENERIC' | string;
  title: string;
  body: string;
  resourceType?: string | null;
  resourceId?: string | null;
  farmId?: string | null;
  isRead: boolean;
  createdAt: string;
  createdAtEpochMs: number;
}

export interface NotificationPage {
  items: NotificationItem[];
  nextCursor: string | null;
  hasNext: boolean;
  pageSize: number;
}

export interface UnreadCountResponse {
  unreadCount: number;
}

export const notificationService = {
  async list(cursor?: string | null, size = 20): Promise<ApiResponse<NotificationPage>> {
    const boundedSize = Math.max(1, Math.min(50, Math.floor(size)));
    const params: Record<string, string | number> = { size: boundedSize };
    if (cursor != null && cursor.trim() !== '') {
      params.cursor = cursor.trim();
    }
    const response = await apiClient.get<ApiResponse<NotificationPage>>('/users/me/notifications', { params });
    return response.data;
  },

  async getUnreadCount(): Promise<ApiResponse<UnreadCountResponse>> {
    const response = await apiClient.get<ApiResponse<UnreadCountResponse>>('/users/me/notifications/unread-count');
    return response.data;
  },

  async markAsRead(notificationId: string): Promise<ApiResponse<{ id: string; isRead: boolean }>> {
    const response = await apiClient.patch<ApiResponse<{ id: string; isRead: boolean }>>(
      `/users/me/notifications/${encodeURIComponent(notificationId)}/read`
    );
    return response.data;
  },

  async markAllAsRead(): Promise<ApiResponse<{ updatedCount: number }>> {
    const response = await apiClient.post<ApiResponse<{ updatedCount: number }>>('/users/me/notifications/read-all');
    return response.data;
  },
};
