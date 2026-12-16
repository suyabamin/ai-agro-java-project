import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';
import {
  useScopedFieldSelection,
  type ScopedFieldOption,
} from '../hooks/useScopedFieldSelection';
import type { Field } from '../types/field';
import { FieldMonitoringActionsBar } from '../components/monitoring/FieldMonitoringActionsBar';
import { FieldHistoryDashboard } from '../components/monitoring/FieldHistoryDashboard';
import { FieldDemoTelemetryPanel } from '../components/monitoring/FieldDemoTelemetryPanel';
import { UnifiedFieldIntelligencePanel } from '../components/monitoring/UnifiedFieldIntelligencePanel';
import { FieldHistoryTabs } from '../components/monitoring/FieldHistoryTabs';
import { LoadingSkeleton } from '../components/ui/LoadingSkeleton';
import { EmptyState } from '../components/ui/EmptyState';

function toFieldEntity(option: ScopedFieldOption): Field {
  if (option.rawField) {
    return option.rawField;
  }
  return {
    fieldId: option.fieldId,
    localFieldId: option.fieldId,
    farmId: option.farmId,
    name: option.name,
    cropType: (option.cropType as Field['cropType']) || 'OTHER',
    areaHectares: 0,
    status: 'ACTIVE',
    version: 1,
    createdAt: '',
    updatedAt: '',
  };
}

export const FieldDashboardOverviewPage: React.FC = () => {
  const { t, language } = useLanguage();
  const isBn = language === 'bn';

  const {
    isOwner,
    activeFarm,
    fields,
    selectedField,
    loadingFields,
    fieldsError,
    accessDenied,
    reloadFields,
    selectField,
  } = useScopedFieldSelection('overview');

  const availableFieldEntities = useMemo(() => fields.map(toFieldEntity), [fields]);
  const currentFieldEntity = useMemo(
    () => (selectedField ? toFieldEntity(selectedField) : null),
    [selectedField]
  );

  const prefix = isOwner ? '/dashboard' : '/farmer';
  const backToFieldHref = selectedField
    ? `${prefix}/fields/${encodeURIComponent(selectedField.fieldId)}`
    : `${prefix}/fields`;

  return (
    <div className="space-y-5 max-w-[1600px] mx-auto pb-12">
      <div className="bg-surface-container-lowest rounded-2xl p-5 sm:p-6 shadow-sm border border-outline-variant/30 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-on-surface-variant">
            <Link
              to={backToFieldHref}
              className="inline-flex items-center gap-1 font-semibold text-primary hover:underline no-underline"
            >
              <span className="material-symbols-outlined text-[16px]">arrow_back</span>
              <span>{selectedField ? selectedField.name : isBn ? 'জমির তালিকা' : 'Fields'}</span>
            </Link>
            <span>/</span>
            <span className="font-semibold text-on-surface">{t('nav.fieldDashboardOverview')}</span>
          </div>

          <Link
            to={backToFieldHref}
            className="h-8 px-3 rounded-lg bg-surface-container-low hover:bg-surface-container text-on-surface text-xs font-semibold inline-flex items-center gap-1.5 border border-outline-variant/30 no-underline transition-colors"
          >
            <span className="material-symbols-outlined text-[15px]">arrow_back</span>
            <span>{t('monitoringPages.backToField')}</span>
          </Link>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[24px]">dashboard</span>
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-on-surface tracking-tight">
                {t('nav.fieldDashboardOverview')}
              </h1>
              <p className="text-xs text-on-surface-variant mt-0.5">
                {selectedField
                  ? `${selectedField.name}${activeFarm?.name ? ` • ${activeFarm.name}` : ''}`
                  : t('monitoringPages.noFieldDesc')}
              </p>
            </div>
          </div>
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

      {fieldsError && (
        <div className="p-4 rounded-2xl bg-error/10 border border-error/30 flex items-center justify-between gap-3 text-xs text-error">
          <span>{fieldsError}</span>
          <button
            type="button"
            onClick={reloadFields}
            className="px-3 py-1.5 rounded-lg bg-error text-white font-bold cursor-pointer"
          >
            {t('monitoringPages.retry')}
          </button>
        </div>
      )}

      {loadingFields ? (
        <LoadingSkeleton type="dashboard" />
      ) : accessDenied ? (
        <div className="bg-surface-container-lowest rounded-2xl p-8 border border-error/30 text-center space-y-3">
          <span className="material-symbols-outlined text-[36px] text-error">lock_clock</span>
          <p className="text-sm font-bold text-error">Access Restricted</p>
          <p className="text-xs text-on-surface-variant">{t('monitoringPages.noFieldDesc')}</p>
          <Link
            to={`${prefix}/fields`}
            className="inline-flex h-9 px-4 items-center rounded-xl bg-primary text-on-primary text-xs font-bold no-underline"
          >
            {t('monitoringPages.backToField')}
          </Link>
        </div>
      ) : !selectedField || !currentFieldEntity ? (
        <EmptyState
          icon="grass"
          title={t('monitoringPages.noFieldTitle')}
          description={t('monitoringPages.noFieldDesc')}
        />
      ) : (
        <section className="space-y-4">
          <FieldDemoTelemetryPanel
            key={`demo-telemetry-${selectedField.fieldId}`}
            farmId={selectedField.farmId}
            fieldId={selectedField.fieldId}
          />
          <FieldHistoryDashboard
            key={`history-dash-${selectedField.fieldId}`}
            farmId={selectedField.farmId}
            farmName={activeFarm?.name}
            field={currentFieldEntity}
            availableFields={availableFieldEntities}
            onSelectField={selectField}
            detailBasePath={`${prefix}/fields/${encodeURIComponent(selectedField.fieldId)}/disease-detections`}
            fieldOverviewHref={backToFieldHref}
          />
          <UnifiedFieldIntelligencePanel
            key={`intel-${selectedField.fieldId}`}
            farmId={selectedField.farmId}
            fieldId={selectedField.fieldId}
          />
          <FieldHistoryTabs
            key={`tabs-${selectedField.fieldId}`}
            farmId={selectedField.farmId}
            fieldId={selectedField.fieldId}
          />
        </section>
      )}
    </div>
  );
};
