import { useCallback, useEffect, useRef, useState } from 'react';
import { notificationService, type NotificationItem } from '../services/notificationService';
import { getApiErrorMessage } from '../utils/apiError';

interface UseNotificationsOptions {
  enabled: boolean;
  pollIntervalMs?: number;
}

export function useNotifications({ enabled, pollIntervalMs = 60000 }: UseNotificationsOptions) {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasNext, setHasNext] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const inFlightRef = useRef<boolean>(false);
  const requestSeqRef = useRef<number>(0);

  const fetchUnreadCount = useCallback(async () => {
    if (!enabled) return;
    const seq = ++requestSeqRef.current;
    try {
      const resp = await notificationService.getUnreadCount();
      if (seq === requestSeqRef.current && resp.data && typeof resp.data.unreadCount === 'number') {
        setUnreadCount(resp.data.unreadCount);
      }
    } catch {
      // Silent background poll failure; full list fetch surfaces errors explicitly
    }
  }, [enabled]);

  const refresh = useCallback(async () => {
    if (!enabled || inFlightRef.current) return;
    inFlightRef.current = true;
    const seq = ++requestSeqRef.current;
    setLoading(true);
    setError(null);
    try {
      const [listResp, countResp] = await Promise.all([
        notificationService.list(null, 20),
        notificationService.getUnreadCount(),
      ]);
      if (seq !== requestSeqRef.current) return;
      if (listResp.data) {
        setItems(listResp.data.items);
        setNextCursor(listResp.data.nextCursor);
        setHasNext(listResp.data.hasNext);
      }
      if (countResp.data && typeof countResp.data.unreadCount === 'number') {
        setUnreadCount(countResp.data.unreadCount);
      }
    } catch (err) {
      if (seq === requestSeqRef.current) {
        setError(getApiErrorMessage(err, 'Could not load notifications.'));
      }
    } finally {
      if (seq === requestSeqRef.current) {
        setLoading(false);
      }
      inFlightRef.current = false;
    }
  }, [enabled]);

  const loadMore = useCallback(async () => {
    if (!enabled || !hasNext || !nextCursor || loadingMore) return;
    const seq = requestSeqRef.current;
    setLoadingMore(true);
    try {
      const resp = await notificationService.list(nextCursor, 20);
      if (seq !== requestSeqRef.current) return;
      if (resp.data) {
        const incoming = resp.data.items;
        setItems((prev) => {
          const seen = new Set(prev.map((n) => n.id));
          return [...prev, ...incoming.filter((n) => !seen.has(n.id))];
        });
        setNextCursor(resp.data.nextCursor);
        setHasNext(resp.data.hasNext);
      }
    } catch (err) {
      if (seq === requestSeqRef.current) {
        setError(getApiErrorMessage(err, 'Could not load earlier notifications.'));
      }
    } finally {
      if (seq === requestSeqRef.current) {
        setLoadingMore(false);
      }
    }
  }, [enabled, hasNext, nextCursor, loadingMore]);

  const markAsRead = useCallback(async (notificationId: string) => {
    const target = items.find((n) => n.id === notificationId);
    if (!target || target.isRead) return;

    requestSeqRef.current++;
    // Optimistic update
    setItems((prev) => prev.map((n) => (n.id === notificationId ? { ...n, isRead: true } : n)));
    setUnreadCount((c) => Math.max(0, c - 1));

    try {
      await notificationService.markAsRead(notificationId);
    } catch (err) {
      // Revert on failure
      setItems((prev) => prev.map((n) => (n.id === notificationId ? { ...n, isRead: false } : n)));
      setUnreadCount((c) => c + 1);
      setError(getApiErrorMessage(err, 'Failed to mark notification as read.'));
    }
  }, [items]);

  const markAllAsRead = useCallback(async () => {
    const hadUnread = items.some((n) => !n.isRead) || unreadCount > 0;
    if (!hadUnread) return;

    requestSeqRef.current++;
    const prevItems = items;
    const prevCount = unreadCount;
    setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);

    try {
      await notificationService.markAllAsRead();
    } catch (err) {
      setItems(prevItems);
      setUnreadCount(prevCount);
      setError(getApiErrorMessage(err, 'Failed to mark all notifications as read.'));
    }
  }, [items, unreadCount]);

  useEffect(() => {
    if (!enabled) {
      setItems([]);
      setUnreadCount(0);
      setNextCursor(null);
      setHasNext(false);
      return;
    }

    refresh();

    const handleFocus = () => {
      fetchUnreadCount();
    };
    window.addEventListener('focus', handleFocus);

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchUnreadCount();
      }
    }, pollIntervalMs);

    return () => {
      window.removeEventListener('focus', handleFocus);
      window.clearInterval(timer);
    };
  }, [enabled, pollIntervalMs, refresh, fetchUnreadCount]);

  return {
    items,
    unreadCount,
    hasNext,
    loading,
    loadingMore,
    error,
    refresh,
    loadMore,
    markAsRead,
    markAllAsRead,
  };
}
