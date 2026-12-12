import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useLanguage } from '../../context/LanguageContext';
import { useFieldActivityCount } from '../../hooks/useScopedFieldSelection';

export type MonitoringModuleSlug =
  | 'overview'
  | 'evaluation-history'
  | 'field-diagnostics'
  | 'field-activity-log';

interface FieldMonitoringActionsBarProps {
  role: 'owner' | 'farmer';
  fieldId: string;
  farmId?: string | null;
}

export const FieldMonitoringActionsBar: React.FC<FieldMonitoringActionsBarProps> = ({
  role,
  fieldId,
  farmId,
}) => {
  const { t } = useLanguage();
  const location = useLocation();
  const activityBadge = useFieldActivityCount(farmId, fieldId);

  const prefix = role === 'farmer' ? '/farmer' : '/dashboard';
  const encodedFieldId = encodeURIComponent(fieldId);

  const buttons: {
    slug: MonitoringModuleSlug;
    to: string;
    label: string;
    icon: string;
    primaryHighlight?: boolean;
    badge?: string | null;
  }[] = [
    {
      slug: 'overview',
      to: `${prefix}/fields/${encodedFieldId}/overview`,
      label: t('nav.viewFieldDashboard'),
      icon: 'dashboard',
      primaryHighlight: true,
    },
    {
      slug: 'evaluation-history',
      to: `${prefix}/fields/${encodedFieldId}/evaluation-history`,
      label: t('nav.evaluationHistory'),
      icon: 'history_edu',
    },
    {
      slug: 'field-diagnostics',
      to: `${prefix}/fields/${encodedFieldId}/field-diagnostics`,
      label: t('nav.fieldDiagnostics'),
      icon: 'tune',
    },
    {
      slug: 'field-activity-log',
      to: `${prefix}/fields/${encodedFieldId}/field-activity-log`,
      label: t('nav.fieldActivityLog'),
      icon: 'list_alt',
      badge: activityBadge ? `${activityBadge.count}${activityBadge.hasMore ? '+' : ''}` : null,
    },
  ];

  return (
    <div
      role="navigation"
      aria-label="Field monitoring actions"
      className="flex flex-wrap items-center gap-2.5"
    >
      {buttons.map((btn) => {
        const isActive = location.pathname === btn.to || location.pathname.endsWith(`/${btn.slug}`);
        const className = isActive
          ? 'bg-primary text-on-primary border-primary'
          : btn.primaryHighlight
            ? 'bg-[#155a36] hover:bg-[#1b6e42] text-white border-[#155a36]'
            : 'bg-surface-container-lowest text-on-surface border-outline-variant/40 hover:border-primary/50 hover:text-primary';

        return (
          <Link
            key={btn.slug}
            to={btn.to}
            aria-current={isActive ? 'page' : undefined}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors no-underline shadow-sm ${className}`}
          >
            <span className="material-symbols-outlined text-[17px]">{btn.icon}</span>
            <span>{btn.label}</span>
            {btn.badge !== null && btn.badge !== undefined && (
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                  isActive || btn.primaryHighlight ? 'bg-white/20 text-white' : 'bg-primary/10 text-primary'
                }`}
              >
                {btn.badge}
              </span>
            )}
          </Link>
        );
      })}
    </div>
  );
};
