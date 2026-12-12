import React from 'react';
import { Link } from 'react-router-dom';
import type { ScopedFieldOption } from '../../hooks/useScopedFieldSelection';
import { useLanguage } from '../../context/LanguageContext';
import {
  FieldMonitoringActionsBar,
  type MonitoringModuleSlug,
} from './FieldMonitoringActionsBar';

interface FieldScopeHeaderProps {
  icon: string;
  title: string;
  subtitle: string;
  isOwner: boolean;
  farmName?: string | null;
  fields: ScopedFieldOption[];
  selectedField: ScopedFieldOption | null;
  onSelectField: (fieldId: string) => void;
  moduleSlug?: MonitoringModuleSlug;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
}

export const FieldScopeHeader: React.FC<FieldScopeHeaderProps> = ({
  icon,
  title,
  subtitle,
  isOwner,
  farmName,
  fields,
  selectedField,
  onSelectField,
  badge,
  actions,
}) => {
  const { language } = useLanguage();
  const isBn = language === 'bn';

  const fieldDetailHref = selectedField
    ? isOwner
      ? `/dashboard/fields/${encodeURIComponent(selectedField.fieldId)}`
      : `/farmer/fields/${encodeURIComponent(selectedField.fieldId)}`
    : isOwner
      ? '/dashboard/fields'
      : '/farmer/fields';

  return (
    <div className="bg-surface-container-lowest rounded-2xl p-6 shadow-sm border border-outline-variant/30 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-on-surface-variant">
          <Link
            to={fieldDetailHref}
            className="inline-flex items-center gap-1 font-semibold text-primary hover:underline no-underline"
          >
            <span className="material-symbols-outlined text-[16px]">arrow_back</span>
            <span>{selectedField ? selectedField.name : isBn ? 'জমির তালিকা' : 'Fields'}</span>
          </Link>
          <span>/</span>
          <span className="font-semibold text-on-surface">{title}</span>
        </div>

        {actions}
      </div>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[24px]">{icon}</span>
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-bold text-on-surface tracking-tight">{title}</h1>
              {badge}
            </div>
            <p className="text-xs sm:text-sm text-on-surface-variant mt-1">{subtitle}</p>
            {farmName && (
              <p className="text-[11px] font-semibold text-primary mt-1">
                {isBn ? 'খামার:' : 'Farm:'} {farmName}
              </p>
            )}
          </div>
        </div>

        {fields.length > 0 && selectedField && (
          <div className="flex flex-col gap-1 min-w-[220px]">
            <label
              htmlFor="scoped-field-selector"
              className="text-[11px] font-bold text-on-surface-variant"
            >
              {isBn ? 'জমি নির্বাচন করুন' : 'Selected Field'}
            </label>
            <select
              id="scoped-field-selector"
              aria-label={isBn ? 'জমি নির্বাচন করুন' : 'Selected Field'}
              value={selectedField.fieldId}
              onChange={(e) => onSelectField(e.target.value)}
              className="h-9 px-3 rounded-xl bg-surface-container border border-outline-variant/35 text-xs font-semibold text-on-surface cursor-pointer"
            >
              {fields.map((f) => (
                <option key={f.fieldId} value={f.fieldId}>
                  {f.name}
                  {f.cropType ? ` (${f.cropType})` : ''}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {selectedField && (
        <div className="pt-3 border-t border-outline-variant/20">
          <FieldMonitoringActionsBar
            role={isOwner ? 'owner' : 'farmer'}
            fieldId={selectedField.fieldId}
            farmId={selectedField.farmId}
          />
        </div>
      )}
    </div>
  );
};
