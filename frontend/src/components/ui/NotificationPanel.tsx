import React from 'react';
import { Link } from 'react-router-dom';
import type { NotificationItem } from '../../services/notificationService';

interface NotificationPanelProps {
  items: NotificationItem[];
  unreadCount: number;
  hasNext: boolean;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  isOwner: boolean;
  onRefresh: () => void;
  onLoadMore: () => void;
  onMarkAsRead: (id: string) => void;
  onMarkAllAsRead: () => void;
  onClose: () => void;
}

function getIconForType(type: string): string {
  switch (type) {
    case 'JOB_APPLICATION_RECEIVED':
      return 'assignment_ind';
    case 'FIELD_ASSIGNMENT_CREATED':
      return 'grass';
    case 'APPLICATION_STATUS_CHANGED':
      return 'fact_check';
    default:
      return 'notifications';
  }
}

function getTargetRoute(item: NotificationItem, isOwner: boolean): string {
  if (isOwner) {
    if (item.type === 'JOB_APPLICATION_RECEIVED') return '/dashboard/applications';
    if (item.resourceType === 'field_assignment') return '/dashboard/assignments';
    return '/dashboard/activity';
  }
  if (item.type === 'FIELD_ASSIGNMENT_CREATED') return '/farmer/fields';
  if (item.type === 'APPLICATION_STATUS_CHANGED') return '/farmer/applications';
  return '/farmer/dashboard';
}

function formatRelativeTime(isoOrEpoch: string | number): string {
  const ms = typeof isoOrEpoch === 'number' ? isoOrEpoch : Date.parse(isoOrEpoch);
  if (!Number.isFinite(ms)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

export const NotificationPanel: React.FC<NotificationPanelProps> = ({
  items,
  unreadCount,
  hasNext,
  loading,
  loadingMore,
  error,
  isOwner,
  onRefresh,
  onLoadMore,
  onMarkAsRead,
  onMarkAllAsRead,
  onClose,
}) => {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Notifications"
      className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl bg-surface-container-lowest border border-outline-variant/40 shadow-xl z-50 text-xs overflow-hidden"
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-outline-variant/30 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-bold text-sm text-on-surface">Notifications</span>
          {unreadCount > 0 && (
            <span
              aria-live="polite"
              className="px-1.5 py-0.5 rounded-full bg-primary/15 text-primary text-[10px] font-semibold"
            >
              {unreadCount} unread
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            title="Refresh notifications"
            aria-label="Refresh notifications"
            className="p-1 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container cursor-pointer transition-colors disabled:opacity-50"
          >
            <span className={`material-symbols-outlined text-[16px] ${loading ? 'animate-spin' : ''}`}>
              refresh
            </span>
          </button>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={onMarkAllAsRead}
              className="px-2 py-1 rounded-lg text-[11px] font-semibold text-primary hover:bg-primary/10 cursor-pointer transition-colors"
            >
              Mark all read
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="max-h-80 overflow-y-auto divide-y divide-outline-variant/20">
        {error && (
          <div className="px-4 py-3 text-error bg-error-container/30 text-[11px]">
            {error}
          </div>
        )}

        {loading && items.length === 0 ? (
          <div className="px-4 py-8 text-center text-on-surface-variant">
            Loading notifications...
          </div>
        ) : items.length === 0 ? (
          <div className="px-4 py-8 text-center space-y-1">
            <span className="material-symbols-outlined text-[24px] text-on-surface-variant/60">
              notifications_none
            </span>
            <p className="font-medium text-on-surface">No notifications yet</p>
            <p className="text-[11px] text-on-surface-variant">
              Updates on applications and field assignments will appear here.
            </p>
          </div>
        ) : (
          items.map((item) => {
            const target = getTargetRoute(item, isOwner);
            return (
              <Link
                key={item.id}
                to={target}
                onClick={() => {
                  if (!item.isRead) {
                    onMarkAsRead(item.id);
                  }
                  onClose();
                }}
                className={`flex items-start gap-3 px-4 py-3 hover:bg-surface-container-low transition-colors no-underline ${
                  item.isRead ? 'opacity-75' : 'bg-primary/[0.04]'
                }`}
              >
                <div className="w-8 h-8 rounded-lg bg-surface-container flex items-center justify-center shrink-0 mt-0.5 text-primary">
                  <span className="material-symbols-outlined text-[17px]">
                    {getIconForType(item.type)}
                  </span>
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-on-surface truncate">
                      {item.title}
                    </span>
                    <span className="text-[10px] text-on-surface-variant shrink-0">
                      {formatRelativeTime(item.createdAtEpochMs || item.createdAt)}
                    </span>
                  </div>
                  <p className="text-[11px] text-on-surface-variant leading-snug mt-0.5 line-clamp-2">
                    {item.body}
                  </p>
                </div>
                {!item.isRead && (
                  <span
                    aria-label="Unread"
                    className="w-2 h-2 rounded-full bg-primary shrink-0 mt-2"
                  />
                )}
              </Link>
            );
          })
        )}

        {hasNext && (
          <div className="p-2 text-center">
            <button
              type="button"
              onClick={onLoadMore}
              disabled={loadingMore}
              className="w-full py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface font-semibold cursor-pointer transition-colors disabled:opacity-50"
            >
              {loadingMore ? 'Loading...' : 'Load earlier'}
            </button>
          </div>
        )}
      </div>

      {/* Footer */}
      {isOwner && (
        <div className="px-4 py-2.5 border-t border-outline-variant/30 bg-surface-container-low/50 flex items-center justify-between gap-2">
          <Link
            to="/dashboard/settings/notifications"
            onClick={onClose}
            className="text-[11px] font-semibold text-primary hover:underline no-underline"
          >
            Alert preferences
          </Link>
          <Link
            to="/dashboard/activity"
            onClick={onClose}
            className="text-[11px] font-semibold text-on-surface-variant hover:text-on-surface no-underline"
          >
            Audit log
          </Link>
        </div>
      )}
    </div>
  );
};
