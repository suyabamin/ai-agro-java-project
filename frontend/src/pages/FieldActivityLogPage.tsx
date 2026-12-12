import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';
import {
  setFieldActivityCount,
  useScopedFieldSelection,
} from '../hooks/useScopedFieldSelection';
import { monitoringService, type MonitoringRecord } from '../services/monitoringService';
import { FieldScopeHeader } from '../components/monitoring/FieldScopeHeader';
import { StatusBadge } from '../components/ui/StatusBadge';
import { LoadingSkeleton } from '../components/ui/LoadingSkeleton';
import { EmptyState } from '../components/ui/EmptyState';
import { getApiErrorMessage } from '../utils/apiError';

const EVENT_TYPE_OPTIONS = [
  'IMAGE_UPLOADED',
  'DISEASE_ANALYZED',
  'TELEMETRY_RECORDED',
  'ANALYSIS_CREATED',
  'IRRIGATION_PLAN_CREATED',
  'IRRIGATION_PLAN_UPDATED',
];

export const FieldActivityLogPage: React.FC = () => {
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
  } = useScopedFieldSelection('field-activity-log');

  const [events, setEvents] = useState<MonitoringRecord[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasNext, setHasNext] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [eventType, setEventType] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const requestSeqRef = useRef(0);

  const loadHistory = useCallback(
    async (cursor?: string | null, append = false) => {
      if (!selectedField) {
        setEvents([]);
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

      const fromEpochMs = fromDate ? new Date(`${fromDate}T00:00:00`).getTime() : undefined;
      const toEpochMs = toDate ? new Date(`${toDate}T23:59:59.999`).getTime() : undefined;

      try {
        const resp = await monitoringService.history(
          selectedField.farmId,
          selectedField.fieldId,
          cursor || undefined,
          eventType || undefined,
          fromEpochMs,
          toEpochMs
        );
        if (seq !== requestSeqRef.current) return;

        const page = resp.data;
        const incoming = page?.items || [];
        const more = Boolean(page?.hasNext);

        setEvents((prev) => {
          const merged = append ? [...prev, ...incoming] : incoming;
          if (!eventType && !fromDate && !toDate) {
            setFieldActivityCount(selectedField.farmId, selectedField.fieldId, {
              count: merged.length,
              hasMore: more,
            });
          }
          return merged;
        });

        setNextCursor(page?.nextCursor || null);
        setHasNext(more);
      } catch (err: unknown) {
        if (seq !== requestSeqRef.current) return;
        setError(getApiErrorMessage(err, t('monitoringPages.errorTitle')));
        if (!append) {
          setEvents([]);
        }
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [selectedField, eventType, fromDate, toDate, t]
  );

  useEffect(() => {
    setEvents([]);
    setNextCursor(null);
    setHasNext(false);
    setError(null);
    setExpandedId(null);
    loadHistory(null, false);
  }, [loadHistory]);

  const countLabel = `${events.length}${hasNext ? '+' : ''}`;

  return (
    <div className="space-y-6">
      <FieldScopeHeader
        icon="list_alt"
        title={t('activityLog.title')}
        subtitle={t('activityLog.subtitle')}
        isOwner={isOwner}
        farmName={activeFarm?.name}
        fields={fields}
        selectedField={selectedField}
        onSelectField={selectField}
        badge={
          selectedField && !loading && !error ? (
            <span className="px-2.5 py-0.5 rounded-full bg-primary/10 text-primary text-xs font-bold">
              {countLabel}
            </span>
          ) : null
        }
      />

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

      {selectedField && (
        <section className="bg-surface-container-lowest rounded-2xl p-4 shadow-sm border border-outline-variant/30 flex flex-wrap items-end gap-3 text-xs">
          <div className="flex flex-col gap-1 min-w-[180px]">
            <label htmlFor="activity-event-type" className="text-[11px] font-bold text-on-surface-variant">
              {t('activityLog.eventTypeFilter')}
            </label>
            <select
              id="activity-event-type"
              value={eventType}
              onChange={(e) => setEventType(e.target.value)}
              className="h-9 px-3 rounded-xl bg-surface-container border border-outline-variant/35 font-semibold text-on-surface"
            >
              <option value="">{t('activityLog.allEvents')}</option>
              {EVENT_TYPE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="activity-from-date" className="text-[11px] font-bold text-on-surface-variant">
              {t('activityLog.fromDate')}
            </label>
            <input
              id="activity-from-date"
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="h-9 px-3 rounded-xl bg-surface-container border border-outline-variant/35 font-semibold text-on-surface"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="activity-to-date" className="text-[11px] font-bold text-on-surface-variant">
              {t('activityLog.toDate')}
            </label>
            <input
              id="activity-to-date"
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="h-9 px-3 rounded-xl bg-surface-container border border-outline-variant/35 font-semibold text-on-surface"
            />
          </div>

          {(eventType || fromDate || toDate) && (
            <button
              type="button"
              onClick={() => {
                setEventType('');
                setFromDate('');
                setToDate('');
              }}
              className="h-9 px-3.5 rounded-xl bg-surface-container text-on-surface font-bold border border-outline-variant/40 hover:bg-surface-container-high cursor-pointer"
            >
              {t('activityLog.clearFilters')}
            </button>
          )}
        </section>
      )}

      {loadingFields || loading ? (
        <div className="space-y-3" aria-busy="true">
          <LoadingSkeleton className="h-16 rounded-xl" />
          <LoadingSkeleton className="h-16 rounded-xl" />
          <LoadingSkeleton className="h-16 rounded-xl" />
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
            onClick={() => loadHistory(null, false)}
            className="h-9 px-4 rounded-xl bg-primary text-on-primary text-xs font-bold cursor-pointer"
          >
            {t('monitoringPages.retry')}
          </button>
        </div>
      ) : events.length === 0 ? (
        <EmptyState
          icon="list_alt"
          title={t('activityLog.emptyTitle')}
          description={t('activityLog.emptyDesc')}
        />
      ) : (
        <section className="bg-surface-container-lowest rounded-2xl p-6 shadow-sm border border-outline-variant/30 space-y-3">
          <div className="flex items-center justify-between text-xs text-on-surface-variant pb-2 border-b border-outline-variant/20">
            <span className="font-bold text-on-surface">{t('activityLog.title')}</span>
            <span>
              {t('activityLog.loadedCount')}: <strong className="text-primary">{countLabel}</strong>
            </span>
          </div>

          <div className="space-y-2">
            {events.map((act, idx) => {
              const id = String(act.activityId || act.id || act.eventId || idx);
              const isExpanded = expandedId === id;
              return (
                <div
                  key={id}
                  className="p-3.5 rounded-xl bg-surface-container-low/40 border border-outline-variant/25 space-y-2 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="material-symbols-outlined text-[16px] text-primary">circle</span>
                      <span className="font-bold text-on-surface">{String(act.eventType || 'EVENT')}</span>
                      {Boolean(act.status) && <StatusBadge status={String(act.status)} />}
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="text-on-surface-variant text-[11px]">
                        {act.createdAt ? new Date(String(act.createdAt)).toLocaleString() : 'Recent'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : id)}
                        className="text-primary font-bold hover:underline cursor-pointer"
                      >
                        {t('activityLog.viewEvent')}
                      </button>
                      {isOwner && Boolean(act.activityId) && (
                        <Link
                          to={`/dashboard/activity/${encodeURIComponent(String(act.activityId))}`}
                          aria-label={t('activityLog.viewEvent')}
                          className="text-secondary hover:text-primary inline-flex items-center"
                        >
                          <span className="material-symbols-outlined text-[15px]">open_in_new</span>
                        </Link>
                      )}
                    </div>
                  </div>

                  {isExpanded && (
                    <pre className="p-3 bg-surface-container-lowest text-on-surface text-[11px] font-mono rounded-lg border border-outline-variant/30 overflow-x-auto max-h-56">
                      {JSON.stringify(act, null, 2)}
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
                onClick={() => loadHistory(nextCursor, true)}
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
