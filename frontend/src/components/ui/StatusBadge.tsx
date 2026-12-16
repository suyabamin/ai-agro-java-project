import React from 'react';

export type BadgeVariant =
  | 'success'
  | 'warning'
  | 'danger'
  | 'info'
  | 'neutral'
  | 'primary';

interface StatusBadgeProps {
  status: string;
  variant?: BadgeVariant;
  className?: string;
  displayLabel?: string;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  status,
  variant,
  className = '',
  displayLabel,
}) => {
  const normalized = status.toUpperCase();

  let autoVariant: BadgeVariant = 'neutral';
  if (['ACTIVE', 'COMPLETED', 'APPROVED', 'SHORTLISTED', 'PUBLISHED', 'ONLINE', 'OPTIMAL', 'VALID', 'SUCCESS'].includes(normalized)) {
    autoVariant = 'success';
  } else if (['PENDING', 'PROCESSING', 'IN_REVIEW', 'PAUSED', 'WARNING', 'OUT_OF_RANGE'].includes(normalized)) {
    autoVariant = 'warning';
  } else if (['REJECTED', 'CLOSED', 'ARCHIVED', 'REVERSED', 'SUSPENDED', 'FAILED', 'ERROR', 'MODEL_UNAVAILABLE'].includes(normalized)) {
    autoVariant = 'danger';
  } else if (['RECORDED', 'SUBMITTED', 'DRAFT', 'LOW'].includes(normalized)) {
    autoVariant = 'info';
  }

  const finalVariant = variant || autoVariant;

  const variantClasses: Record<BadgeVariant, string> = {
    success: 'bg-[#eaf4ee] dark:bg-[#143521] text-[#1b4d32] dark:text-[#6ec28d] border-[#cce5d6] dark:border-[#1e4a30]',
    warning: 'bg-[#fbf4e8] dark:bg-[#3d2605] text-[#935b13] dark:text-[#f5ba5e] border-[#f0debe] dark:border-[#633e08]',
    danger: 'bg-[#faecea] dark:bg-[#3b1816] text-[#a82a1d] dark:text-[#f28b82] border-[#f2cfcb] dark:border-[#5c1c17]',
    info: 'bg-[#edf2f0] dark:bg-[#1f3326] text-[#2c5243] dark:text-[#b9e2cb] border-[#d2ded8] dark:border-[#2f4f3c]',
    neutral: 'bg-surface-container text-on-surface-variant border-outline-variant/60',
    primary: 'bg-[#e6efe9] dark:bg-[#1b4d32] text-primary dark:text-[#cde8d8] border-primary/30 dark:border-primary/50',
  };

  const label = displayLabel || status.toLowerCase().replace(/_/g, ' ');

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-medium border capitalize ${variantClasses[finalVariant]} ${className}`}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-current opacity-80" />
      {label}
    </span>
  );
};
