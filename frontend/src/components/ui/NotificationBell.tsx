import React from 'react';

interface NotificationBellProps {
  unreadCount: number;
  isOpen: boolean;
  label: string;
  onClick: () => void;
}

export const NotificationBell: React.FC<NotificationBellProps> = ({
  unreadCount,
  isOpen,
  label,
  onClick,
}) => {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={unreadCount > 0 ? `${label} (${unreadCount} unread)` : label}
      aria-expanded={isOpen}
      aria-haspopup="dialog"
      className="relative w-9 h-9 rounded-xl bg-surface-container-low hover:bg-surface-container border border-outline-variant/30 flex items-center justify-center text-on-surface cursor-pointer transition-colors"
    >
      <span className="material-symbols-outlined text-[19px]">notifications</span>
      {unreadCount > 0 && (
        <span
          data-testid="notification-unread-badge"
          className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-primary text-on-primary text-[10px] font-bold flex items-center justify-center leading-none shadow-xs"
        >
          {unreadCount > 99 ? '99+' : unreadCount}
        </span>
      )}
    </button>
  );
};
