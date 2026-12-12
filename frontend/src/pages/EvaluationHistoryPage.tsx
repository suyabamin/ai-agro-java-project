import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';
import { useScopedFieldSelection } from '../hooks/useScopedFieldSelection';
import { monitoringService, type MonitoringRecord } from '../services/monitoringService';
import { FieldScopeHeader } from '../components/monitoring/FieldScopeHeader';
import { StatusBadge } from '../components/ui/StatusBadge';
import { LoadingSkeleton } from '../components/ui/LoadingSkeleton';
import { EmptyState } from '../components/ui/EmptyState';
import { getApiErrorMessage } from '../utils/apiError';

const PAGE_SIZE = 25;

export const EvaluationHistoryPage: React.FC = () => {
  const { t } = useLanguage();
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
  } = useScopedFieldSelection('evaluation-history');

  const [records, setRecords] = useState<MonitoringRecord[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasNext, setHasNext] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const requestSeqRef = useRef(0);

  const canRunEvaluation = Boolean(
    isOwner ||
      selectedField?.permissions?.includes('MANAGE') ||
      selectedField?.permissions?.includes('WRITE_LOGS')
  );

  const loadEvaluations = useCallback(
    async (cursor?: string | null, append = false) => {
      if (!selectedField) {
        setRecords([]);
        setNextCursor(null);
        setHasNext(false);
        return;
      }

      const seq = ++requestSeqRef.current;
      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
        setError(null);
      }

      try {
        const resp = await monitoringService.listAgriculturalAnalyses(
          selectedField.farmId,
          selectedField.fieldId,
          cursor,
          PAGE_SIZE
        );
        if (seq !== requestSeqRef.current) return;
        const page = resp.data;
        const incoming = page?.items || [];
        setRecords((prev) => (append ? [...prev, ...incoming] : incoming));
        setNextCursor(page?.nextCursor || null);
        setHasNext(Boolean(page?.hasNext));
      } catch (err: unknown) {
        if (seq !== requestSeqRef.current) return;
        setError(getApiErrorMessage(err, t('monitoringPages.errorTitle')));
        if (!append) {
          setRecords([]);
        }
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [selectedField, t]
  );

  useEffect(() => {
    setRecords([]);
    setNextCursor(null);
    setHasNext(false);
    setError(null);
    setExpandedId(null);
    setActionMsg(null);
    setStatusFilter('ALL');
    loadEvaluations(null, false);
  }, [loadEvaluations]);

  const handleRunEvaluation = async () => {
    if (!selectedField || !canRunEvaluation) return;
    setActionBusy(true);
    setActionMsg(null);
    try {
      await monitoringService.createAnalysis(selectedField.farmId, selectedField.fieldId);
      setActionMsg(t('evalHistory.runNow'));
      await loadEvaluations(null, false);
    } catch (err: unknown) {
      setActionMsg(getApiErrorMessage(err, t('monitoringPages.errorTitle')));
    } finally {
      setActionBusy(false);
    }
  };

  const availableStatuses = useMemo(() => {
    const set = new Set<string>();
    records.forEach((item) => {
      if (item.status) set.add(String(item.status));
    });
    return Array.from(set);
  }, [records]);

  const visibleRecords = useMemo(() => {
    if (statusFilter === 'ALL') return records;
    return records.filter((item) => String(item.status || '') === statusFilter);
  }, [records, statusFilter]);

  return (
    <div className="space-y-6">
      <FieldScopeHeader
        icon="history_edu"
        title={t('evalHistory.title')}
        subtitle={t('evalHistory.subtitle')}
        isOwner={isOwner}
        farmName={activeFarm?.name}
        fields={fields}
        selectedField={selectedField}
        onSelectField={selectField}
        badge={
          records.length > 0 ? (
            <span className="px-2.5 py-0.5 rounded-full bg-primary/10 text-primary text-xs font-bold">
              {records.length}
              {hasNext ? '+' : ''}
            </span>
          ) : null
        }
        actions={
          canRunEvaluation && selectedField ? (
            <button
              type="button"
              disabled={actionBusy}
              onClick={handleRunEvaluation}
              className="h-9 px-4 rounded-xl bg-primary text-on-primary text-xs font-bold hover:bg-primary-container transition-colors disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]">play_arrow</span>
              <span>{actionBusy ? t('evalHistory.running') : t('evalHistory.runNow')}</span>
            </button>
          ) : null
        }
      />

      {actionMsg && (
        <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs font-semibold text-primary">
          {actionMsg}
        </div>
      )}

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

      {loadingFields || loading ? (
        <div className="space-y-3" aria-busy="true">
          <LoadingSkeleton className="h-28 rounded-2xl" />
          <LoadingSkeleton className="h-28 rounded-2xl" />
          <LoadingSkeleton className="h-28 rounded-2xl" />
        </div>
      ) : accessDenied ? (
        <div className="bg-surface-container-lowest rounded-2xl p-8 border border-error/30 text-center space-y-3">
          <span className="material-symbols-outlined text-[36px] text-error">lock_clock</span>
          <p className="text-sm font-bold text-error">Access Restricted</p>
          <p className="text-xs text-on-surface-variant">{t('monitoringPages.noFieldDesc')}</p>
          <Link
            to={isOwner ? '/dashboard/fields' : '/farmer/fields'}
            className="inline-flex h-9 px-4 items-center rounded-xl bg-primary text-on-primary text-xs font-bold no-underline"
          >
            {t('monitoringPages.backToField')}
          </Link>
        </div>
      ) : !selectedField ? (
        <EmptyState
          icon="grass"
          title={t('monitoringPages.noFieldTitle')}
          description={t('monitoringPages.noFieldDesc')}
        />
      ) : error ? (
        <div className="bg-surface-container-lowest rounded-2xl p-8 border border-error/30 text-center space-y-3">
          <span className="material-symbols-outlined text-[32px] text-error">error_outline</span>
          <p className="text-sm font-bold text-on-surface">{t('monitoringPages.errorTitle')}</p>
          <p className="text-xs text-on-surface-variant">{error}</p>
          <button
            type="button"
            onClick={() => loadEvaluations(null, false)}
            className="h-9 px-4 rounded-xl bg-primary text-on-primary text-xs font-bold cursor-pointer"
          >
            {t('monitoringPages.retry')}
          </button>
        </div>
      ) : records.length === 0 ? (
        <EmptyState
          icon="history_edu"
          title={t('evalHistory.emptyTitle')}
          description={t('evalHistory.emptyDesc')}
        />
      ) : (
        <section className="bg-surface-container-lowest rounded-2xl p-6 shadow-sm border border-outline-variant/30 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-on-surface">
              {t('evalHistory.title')} ({visibleRecords.length})
            </h2>
            <select
              aria-label={t('evalHistory.statusFilterAll')}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 px-3 rounded-xl bg-surface-container border border-outline-variant/35 text-xs font-semibold text-on-surface"
            >
              <option value="ALL">{t('evalHistory.statusFilterAll')}</option>
              {availableStatuses.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-3">
            {visibleRecords.map((item, idx) => {
              const id = String(item.analysisId || item.id || idx);
              const isExpanded = expandedId === id;
              return (
                <div
                  key={id}
                  className={`p-4 rounded-xl border transition-colors ${
                    idx === 0 && statusFilter === 'ALL'
                      ? 'border-primary/40 bg-primary/5 shadow-sm'
                      : 'border-outline-variant/30 bg-surface-container-low/40'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-xs text-on-surface">
                        {idx === 0 && statusFilter === 'ALL'
                          ? 'Latest Decision'
                          : `Decision #${visibleRecords.length - idx}`}
                      </span>
                      <StatusBadge status={String(item.status || 'COMPLETED')} />
                      {Boolean(item.analysisType) && (
                        <span className="px-2 py-0.5 rounded bg-surface-container text-[10px] font-semibold text-on-surface-variant">
                          {String(item.analysisType)}
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-on-surface-variant">
                      {item.createdAt ? new Date(String(item.createdAt)).toLocaleString() : 'N/A'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 my-2 text-xs">
                    <div className="bg-surface-container-lowest p-2.5 rounded-lg border border-outline-variant/20">
                      <span className="text-[10px] text-on-surface-variant uppercase font-semibold">Water Need</span>
                      <div className="font-bold text-on-surface mt-0.5">
                        {String(item.predictedWaterNeed || item.waterNeed || item.water_need || '—')}
                      </div>
                    </div>

                    <div className="bg-surface-container-lowest p-2.5 rounded-lg border border-outline-variant/20">
                      <span className="text-[10px] text-on-surface-variant uppercase font-semibold">Field Status</span>
                      <div className="font-bold text-on-surface mt-0.5">
                        {String(item.predictedFieldStatus || item.fieldStatus || item.field_status || '—')}
                      </div>
                    </div>

                    <div className="bg-surface-container-lowest p-2.5 rounded-lg border border-outline-variant/20">
                      <span className="text-[10px] text-on-surface-variant uppercase font-semibold">Optimal Crop</span>
                      <div className="font-bold text-primary capitalize mt-0.5">
                        {String(item.recommendedCrop || item.recommended_crop || item.optimalCrop || '—')}
                      </div>
                    </div>

                    <div className="bg-surface-container-lowest p-2.5 rounded-lg border border-outline-variant/20">
                      <span className="text-[10px] text-on-surface-variant uppercase font-semibold">
                        {t('evalHistory.modelLabel')}
                      </span>
                      <div className="font-bold text-on-surface-variant mt-0.5 truncate">
                        {String(item.modelVersion || item.diseaseDetectionStatus || 'Tabular AI')}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between mt-3 pt-2 border-t border-outline-variant/20 text-xs">
                    <span className="font-mono text-[11px] text-on-surface-variant">ID: {id}</span>
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : id)}
                      className="text-primary font-bold hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <span>{isExpanded ? t('evalHistory.hidePayload') : t('evalHistory.showPayload')}</span>
                      <span className="material-symbols-outlined text-[14px]">
                        {isExpanded ? 'expand_less' : 'expand_more'}
                      </span>
                    </button>
                  </div>

                  {isExpanded && (
                    <pre className="mt-3 p-3 bg-surface-container-lowest text-on-surface text-[11px] font-mono rounded-lg border border-outline-variant/30 overflow-x-auto max-h-60">
                      {JSON.stringify(item, null, 2)}
                    </pre>
                  )}
                </div>
              );
            })}
          </div>

          {hasNext && nextCursor && (
            <div className="pt-2 flex justify-center">
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => loadEvaluations(nextCursor, true)}
                className="h-9 px-5 rounded-xl bg-surface-container text-xs font-bold text-on-surface border border-outline-variant/40 hover:bg-surface-container-high transition-colors disabled:opacity-50 cursor-pointer"
              >
                {loadingMore ? t('monitoringPages.loadingMore') : t('monitoringPages.loadMore')}
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
