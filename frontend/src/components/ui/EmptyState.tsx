import React from 'react';

interface EmptyStateProps {
  icon?: string;
  title: string;
  description: string;
  actionText?: string;
  onAction?: () => void;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon = 'inbox',
  title,
  description,
  actionText,
  onAction,
  className = '',
}) => {
  return (
    <div
      className={`bg-surface-container-lowest rounded-2xl p-8 sm:p-10 text-center flex flex-col items-center justify-center border border-dashed border-outline-variant/50 shadow-sm ${className}`}
    >
      <div className="w-14 h-14 rounded-2xl bg-surface-container-low text-primary flex items-center justify-center mb-4 border border-outline-variant/30">
        <span className="material-symbols-outlined text-[28px]">{icon}</span>
      </div>
      <h3 className="text-base font-bold text-on-surface mb-1 tracking-tight">
        {title}
      </h3>
      <p className="text-sm text-on-surface-variant max-w-md mb-6 leading-relaxed">
        {description}
      </p>
      {actionText && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="h-10 px-5 rounded-xl bg-primary hover:bg-secondary text-on-primary font-semibold text-sm transition-[background-color,transform] shadow-sm flex items-center gap-2 cursor-pointer active:scale-[0.98]"
        >
          <span className="material-symbols-outlined text-[18px]">add</span>
          <span>{actionText}</span>
        </button>
      )}
    </div>
  );
};
