import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  monitoringService,
  type MonitoringPage,
  type MonitoringRecord,
} from '../../services/monitoringService';
import type { Field } from '../../types/field';
import { useLanguage } from '../../context/LanguageContext';
import { useAuthenticatedImage } from '../../hooks/useAuthenticatedImage';
import { StatusBadge } from '../ui/StatusBadge';
import { getApiErrorMessage } from '../../utils/apiError';
import {
  computeDateRangeEpochs,
  extractBilingualAdvisoryView,
  formatDetectionConfidence,
  formatDiseaseTitle,
  formatFileSize,
  resolveDetectionCrop,
  type DateRangePreset,
} from '../../utils/fieldHistoryHelpers';
import heroAgricultureImg from '../../assets/landing/hero-agriculture.jpg';

export type FieldHistoryPrimaryTab = 'fieldData' | 'diseaseDetection' | 'researchAdvice';

export interface FieldHistoryDashboardProps {
  farmId: string;
  farmName?: string;
  field: Field;
  availableFields?: Field[];
  onSelectField?: (fieldId: string) => void;
  detailBasePath: string;
  fieldOverviewHref?: string;
  refreshKey?: number;
  initialTab?: FieldHistoryPrimaryTab;
}

const AuthenticatedThumb: React.FC<{
  endpoint: string | null;
  alt: string;
  sizeClass?: string;
}> = ({ endpoint, alt, sizeClass = 'w-11 h-9' }) => {
  const { url, loading } = useAuthenticatedImage(endpoint, 0);
  if (loading) {
    return (
      <div
        className={`${sizeClass} rounded-lg bg-surface-container flex items-center justify-center border border-outline-variant/25 shrink-0`}
      >
        <span className="material-symbols-outlined text-[15px] text-on-surface-variant animate-spin">
          progress_activity
        </span>
      </div>
    );
  }
  if (!url) {
    return (
      <div
        className={`${sizeClass} rounded-lg bg-surface-container flex items-center justify-center border border-outline-variant/25 shrink-0`}
      >
        <span className="material-symbols-outlined text-[15px] text-on-surface-variant">
          image_not_supported
        </span>
      </div>
    );
  }
  return (
    <img
      src={url}
      alt={alt}
      className={`${sizeClass} rounded-lg object-cover border border-outline-variant/30 shrink-0`}
    />
  );
};

export const FieldHistoryDashboard: React.FC<FieldHistoryDashboardProps> = ({
  farmId,
  farmName,
  field,
  availableFields = [],
  onSelectField,
  detailBasePath,
  fieldOverviewHref,
  refreshKey = 0,
  initialTab = 'fieldData',
}) => {
  const { t, language } = useLanguage();
  const isBn = language === 'bn';

  const [activeTab, setActiveTab] = useState<FieldHistoryPrimaryTab>(initialTab);

  // Date & destination filter state
  const [datePreset, setDatePreset] = useState<DateRangePreset>('ALL');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [destinationFilter, setDestinationFilter] = useState('');

  // Upload History state
  const [uploads, setUploads] = useState<MonitoringRecord[]>([]);
  const [uploadsNextCursor, setUploadsNextCursor] = useState<string | null>(null);
  const [uploadsHasNext, setUploadsHasNext] = useState(false);
  const [uploadsLoading, setUploadsLoading] = useState(true);
  const [uploadsError, setUploadsError] = useState<string | null>(null);

  // Disease Detection History state
  const [detections, setDetections] = useState<MonitoringRecord[]>([]);
  const [detectionsNextCursor, setDetectionsNextCursor] = useState<string | null>(null);
  const [detectionsHasNext, setDetectionsHasNext] = useState(false);
  const [detectionsLoading, setDetectionsLoading] = useState(true);
  const [detectionsError, setDetectionsError] = useState<string | null>(null);

  // Upload detail modal state
  const [selectedUpload, setSelectedUpload] = useState<MonitoringRecord | null>(null);

  const reqSeqRef = useRef(0);
  const fieldId = field.fieldId;

  const loadHistories = useCallback(
    async (
      mode: 'reset' | 'moreUploads' | 'moreDetections' = 'reset',
      signal?: AbortSignal
    ) => {
      if (!farmId || !fieldId) return;
      const seq = mode === 'reset' ? ++reqSeqRef.current : reqSeqRef.current;
      const { fromEpochMs, toEpochMs } = computeDateRangeEpochs(datePreset, customFrom, customTo);

      if (mode === 'reset') {
        setUploadsLoading(true);
        setDetectionsLoading(true);
        setUploadsError(null);
        setDetectionsError(null);
      }

      if (mode === 'reset' || mode === 'moreUploads') {
        try {
          const cursor = mode === 'moreUploads' ? uploadsNextCursor : null;
          const res = await monitoringService.fieldUploads(farmId, fieldId, {
            cursor,
            size: 10,
            destination: destinationFilter || undefined,
            fromEpochMs,
            toEpochMs,
            signal,
          });
          if (seq !== reqSeqRef.current) return;
          const page = res.data as MonitoringPage<MonitoringRecord> | undefined;
          const items = page?.items || [];
          setUploads((prev) => (mode === 'moreUploads' ? [...prev, ...items] : items));
          setUploadsNextCursor(page?.nextCursor || null);
          setUploadsHasNext(Boolean(page?.hasNext));
        } catch (err: unknown) {
          if (signal?.aborted || seq !== reqSeqRef.current) return;
          setUploadsError(getApiErrorMessage(err, 'Failed to load upload history'));
        } finally {
          if (seq === reqSeqRef.current) setUploadsLoading(false);
        }
      }

      if (mode === 'reset' || mode === 'moreDetections') {
        try {
          const cursor = mode === 'moreDetections' ? detectionsNextCursor : null;
          const res = await monitoringService.fieldDiseaseDetections(farmId, fieldId, {
            cursor,
            size: 10,
            fromEpochMs,
            toEpochMs,
            signal,
          });
          if (seq !== reqSeqRef.current) return;
          const page = res.data as MonitoringPage<MonitoringRecord> | undefined;
          const items = page?.items || [];
          setDetections((prev) => (mode === 'moreDetections' ? [...prev, ...items] : items));
          setDetectionsNextCursor(page?.nextCursor || null);
          setDetectionsHasNext(Boolean(page?.hasNext));
        } catch (err: unknown) {
          if (signal?.aborted || seq !== reqSeqRef.current) return;
          setDetectionsError(getApiErrorMessage(err, 'Failed to load disease detection history'));
        } finally {
          if (seq === reqSeqRef.current) setDetectionsLoading(false);
        }
      }
    },
    [
      farmId,
      fieldId,
      datePreset,
      customFrom,
      customTo,
      destinationFilter,
      uploadsNextCursor,
      detectionsNextCursor,
    ]
  );

  // Immediately clear stale state when farmId or fieldId changes, then fetch fresh field data
  useEffect(() => {
    setUploads([]);
    setDetections([]);
    setUploadsNextCursor(null);
    setDetectionsNextCursor(null);
    setUploadsHasNext(false);
    setDetectionsHasNext(false);
    setSelectedUpload(null);

    const controller = new AbortController();
    loadHistories('reset', controller.signal);
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [farmId, fieldId, datePreset, customFrom, customTo, destinationFilter, refreshKey]);

  const formatDateTime = (raw: unknown): string => {
    if (!raw) return '—';
    const d = new Date(String(raw));
    if (Number.isNaN(d.getTime())) return String(raw);
    return d.toLocaleString(isBn ? 'bn-BD' : 'en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  };

  // Real metrics derived strictly from persisted records
  const totalUploadsDisplay = `${uploads.length}${uploadsHasNext ? '+' : ''}`;
  const diseasesDetectedCount = detections.filter(
    (d) => d.status === 'COMPLETED' && d.isHealthy !== true
  ).length;
  const advisoriesGivenCount = detections.filter((d) =>
    extractBilingualAdvisoryView(d).hasResearch
  ).length;

  const latestDetection = detections[0] || null;
  const latestUpload = uploads[0] || null;
  const latestAdvisoryDetection =
    detections.find((d) => extractBilingualAdvisoryView(d).hasResearch) || latestDetection;
  const latestAdvisoryView = extractBilingualAdvisoryView(latestAdvisoryDetection);

  const latestActivityEpoch = Math.max(
    typeof latestUpload?.createdAtEpochMs === 'number' ? latestUpload.createdAtEpochMs : 0,
    typeof latestDetection?.createdAtEpochMs === 'number' ? latestDetection.createdAtEpochMs : 0
  );
  const latestActivityDisplay = latestActivityEpoch
    ? formatDateTime(new Date(latestActivityEpoch).toISOString())
    : latestUpload?.createdAt || latestDetection?.createdAt
      ? formatDateTime(latestUpload?.createdAt || latestDetection?.createdAt)
      : '—';

  const latestHealthStatus = (() => {
    if (!latestDetection) return isBn ? 'স্ক্যান অপেক্ষমান' : 'Awaiting Scan';
    if (latestDetection.status !== 'COMPLETED') return String(latestDetection.status || 'PENDING');
    if (latestDetection.isHealthy === true) return isBn ? 'সুস্থ' : 'Healthy';
    return formatDiseaseTitle(latestDetection.diseaseName || latestDetection.predictedClass);
  })();

  const selectedUploadImageEndpoint =
    selectedUpload && selectedUpload.hasFile && selectedUpload.recordId
      ? monitoringService.fieldUploadContentEndpoint(
          farmId,
          fieldId,
          String(selectedUpload.recordId)
        )
      : null;
  const { url: selectedUploadImageUrl, loading: selectedUploadImgLoading } =
    useAuthenticatedImage(selectedUploadImageEndpoint, 0);

  return (
    <section
      aria-label="Permanent Field History Dashboard"
      className="space-y-5 bg-surface-container-lowest rounded-3xl border border-outline-variant/35 p-4 sm:p-6 shadow-sm"
    >
      {/* Top 4 KPI Summary Cards (Matching Attached Reference Layout with Real API Counts) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="p-4 rounded-2xl bg-emerald-50/90 dark:bg-emerald-950/35 border border-emerald-200/80 dark:border-emerald-800/40 flex items-center gap-3">
          <img
            src={heroAgricultureImg}
            alt="Field sector"
            className="w-12 h-12 rounded-xl object-cover border border-emerald-300/60 shrink-0"
          />
          <div className="min-w-0">
            <span className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 block truncate">
              {availableFields.length > 0
                ? isBn
                  ? 'অনুমোদিত জমি'
                  : 'Authorized Fields'
                : isBn
                  ? 'জমির আয়তন'
                  : 'Field Area'}
            </span>
            <span className="text-xl font-extrabold text-on-surface tabular-nums">
              {availableFields.length > 0 ? availableFields.length : `${field.areaHectares} ha`}
            </span>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-sky-50/90 dark:bg-sky-950/35 border border-sky-200/80 dark:border-sky-800/40 flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-sky-500/15 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[22px]">upload_file</span>
          </div>
          <div className="min-w-0">
            <span className="text-[11px] font-semibold text-sky-900 dark:text-sky-200 block truncate">
              {t('fieldHistory.totalUploads')}
            </span>
            <div className="flex items-baseline gap-1.5">
              <span className="text-xl font-extrabold text-on-surface tabular-nums">
                {uploadsLoading ? '…' : totalUploadsDisplay}
              </span>
              <span className="text-[10px] text-on-surface-variant truncate">
                {isBn ? 'স্থায়ী রেকর্ড' : 'saved'}
              </span>
            </div>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-violet-50/90 dark:bg-violet-950/35 border border-violet-200/80 dark:border-violet-800/40 flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-violet-500/15 text-violet-700 dark:text-violet-300 flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[22px]">health_and_safety</span>
          </div>
          <div className="min-w-0">
            <span className="text-[11px] font-semibold text-violet-900 dark:text-violet-200 block truncate">
              {t('fieldHistory.diseasesDetected')}
            </span>
            <div className="flex items-baseline gap-1.5">
              <span className="text-xl font-extrabold text-on-surface tabular-nums">
                {detectionsLoading ? '…' : diseasesDetectedCount}
              </span>
              <span className="text-[10px] text-on-surface-variant truncate">
                {isBn ? 'শনাক্তকৃত' : 'detected'}
              </span>
            </div>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-amber-50/90 dark:bg-amber-950/35 border border-amber-200/80 dark:border-amber-800/40 flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[22px]">lightbulb</span>
          </div>
          <div className="min-w-0">
            <span className="text-[11px] font-semibold text-amber-900 dark:text-amber-200 block truncate">
              {t('fieldHistory.advisoriesGiven')}
            </span>
            <div className="flex items-baseline gap-1.5">
              <span className="text-xl font-extrabold text-on-surface tabular-nums">
                {detectionsLoading ? '…' : advisoriesGivenCount}
              </span>
              <span className="text-[10px] text-on-surface-variant truncate">
                {isBn ? 'পরামর্শ' : 'advisories'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Main Middle Section: Field Card (Left) + 3-Tab History Workspace (Center) + Field Insights (Right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* LEFT COLUMN: Field Summary + Multi-Field Selector */}
        <div className="xl:col-span-3 rounded-2xl border border-outline-variant/30 bg-surface-container-low/50 overflow-hidden shadow-xs">
          <div className="h-32 w-full overflow-hidden bg-[#103823]">
            <img
              src={heroAgricultureImg}
              alt={field.name}
              className="w-full h-full object-cover"
            />
          </div>
          <div className="p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-base font-bold text-on-surface leading-snug break-words">
                {field.name}
              </h3>
              <StatusBadge status={field.status || 'ACTIVE'} />
            </div>

            <div className="space-y-1 text-xs text-on-surface-variant">
              <p className="truncate">
                <strong className="text-on-surface">{isBn ? 'খামার:' : 'Farm:'}</strong>{' '}
                {farmName || farmId}
              </p>
              <p className="flex items-center gap-1">
                <span className="material-symbols-outlined text-[14px] text-primary">
                  location_on
                </span>
                <span>
                  {isBn ? 'আয়তন:' : 'Area:'} {field.areaHectares} ha · {field.cropType}
                </span>
              </p>
            </div>

            {availableFields.length > 1 && onSelectField && (
              <div className="pt-1 space-y-1">
                <label
                  htmlFor="field-history-switcher"
                  className="text-[11px] font-bold text-on-surface block"
                >
                  {t('fieldHistory.switchField')}
                </label>
                <select
                  id="field-history-switcher"
                  aria-label={t('fieldHistory.switchField')}
                  value={field.fieldId}
                  onChange={(e) => onSelectField(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-xl bg-surface-container-lowest border border-outline-variant/40 text-xs font-semibold text-on-surface cursor-pointer"
                >
                  {availableFields.map((f) => (
                    <option key={f.fieldId} value={f.fieldId}>
                      {f.name} ({f.cropType})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {fieldOverviewHref ? (
              <Link
                to={fieldOverviewHref}
                className="w-full h-9 rounded-xl bg-[#155a36] hover:bg-[#1b6e42] text-white font-bold text-xs flex items-center justify-center gap-1.5 no-underline transition-colors"
              >
                <span>{isBn ? 'জমির বিস্তারিত দেখুন' : 'View Field Overview'}</span>
                <span className="material-symbols-outlined text-[15px]">arrow_forward</span>
              </Link>
            ) : (
              <a
                href="#ai-decision"
                className="w-full h-9 rounded-xl bg-[#155a36] hover:bg-[#1b6e42] text-white font-bold text-xs flex items-center justify-center gap-1.5 no-underline transition-colors"
              >
                <span>{isBn ? 'জমির বিস্তারিত দেখুন' : 'View Field Overview'}</span>
                <span className="material-symbols-outlined text-[15px]">arrow_forward</span>
              </a>
            )}
          </div>
        </div>

        {/* CENTER COLUMN: 3-Tab History Workspace */}
        <div className="xl:col-span-6 space-y-3 min-w-0">
          {/* 3 Primary Section Tabs matching JPG */}
          <div
            role="tablist"
            aria-label="Field history sections"
            className="flex flex-wrap gap-2"
          >
            {(
              [
                { id: 'fieldData', label: t('fieldHistory.tabFieldData'), icon: 'bar_chart' },
                {
                  id: 'diseaseDetection',
                  label: t('fieldHistory.tabDiseaseDetection'),
                  icon: 'bug_report',
                },
                {
                  id: 'researchAdvice',
                  label: t('fieldHistory.tabResearchAdvice'),
                  icon: 'lightbulb',
                },
              ] as const
            ).map((tabItem) => {
              const selected = activeTab === tabItem.id;
              return (
                <button
                  key={tabItem.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveTab(tabItem.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors border ${
                    selected
                      ? 'bg-[#1b653d] text-white border-[#1b653d] shadow-xs'
                      : 'bg-surface-container-lowest text-on-surface border-outline-variant/35 hover:bg-surface-container-low'
                  }`}
                >
                  <span className="material-symbols-outlined text-[16px]">{tabItem.icon}</span>
                  <span>{tabItem.label}</span>
                </button>
              );
            })}
          </div>

          {/* Active Tab Card */}
          <div className="rounded-2xl border border-outline-variant/30 bg-surface-container-lowest overflow-hidden shadow-xs">
            {/* Toolbar Header with Date & Destination Filters */}
            <div className="px-4 py-3 border-b border-outline-variant/25 flex flex-wrap items-center justify-between gap-2 bg-surface-container-low/40">
              <div className="flex items-center gap-2 min-w-0">
                <span className="material-symbols-outlined text-[18px] text-primary">
                  {activeTab === 'fieldData'
                    ? 'history'
                    : activeTab === 'diseaseDetection'
                      ? 'biotech'
                      : 'menu_book'}
                </span>
                <h3 className="text-sm font-bold text-on-surface truncate">
                  {activeTab === 'fieldData'
                    ? t('fieldHistory.uploadHistoryTitle')
                    : activeTab === 'diseaseDetection'
                      ? t('fieldHistory.diseaseHistoryTitle')
                      : t('fieldHistory.researchTitle')}
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {activeTab === 'fieldData' && (
                  <select
                    aria-label="Filter destination"
                    value={destinationFilter}
                    onChange={(e) => setDestinationFilter(e.target.value)}
                    className="h-8 px-2.5 rounded-lg bg-surface-container border border-outline-variant/30 text-xs font-medium text-on-surface"
                  >
                    <option value="">{t('fieldHistory.allDestinations')}</option>
                    <option value="AI Analysis">AI Analysis</option>
                    <option value="Disease Detection">Disease Detection</option>
                    <option value="Monitoring">Monitoring</option>
                    <option value="Soil Telemetry">Soil Telemetry</option>
                  </select>
                )}

                {activeTab !== 'researchAdvice' && (
                  <select
                    aria-label="Filter date range"
                    value={datePreset}
                    onChange={(e) => setDatePreset(e.target.value as DateRangePreset)}
                    className="h-8 px-2.5 rounded-lg bg-surface-container border border-outline-variant/30 text-xs font-medium text-on-surface"
                  >
                    <option value="ALL">{t('fieldHistory.allTime')}</option>
                    <option value="30D">{t('fieldHistory.last30Days')}</option>
                    <option value="6M">{t('fieldHistory.last6Months')}</option>
                    <option value="CUSTOM">{t('fieldHistory.customDates')}</option>
                  </select>
                )}
              </div>
            </div>

            {datePreset === 'CUSTOM' && activeTab !== 'researchAdvice' && (
              <div className="px-4 py-2 bg-surface-container-low/60 border-b border-outline-variant/20 flex flex-wrap items-center gap-3 text-xs">
                <label className="flex items-center gap-1.5">
                  <span className="font-semibold text-on-surface-variant">From:</span>
                  <input
                    type="date"
                    value={customFrom}
                    onChange={(e) => setCustomFrom(e.target.value)}
                    className="h-7 px-2 rounded-md border border-outline-variant/40 bg-surface-container-lowest text-on-surface"
                  />
                </label>
                <label className="flex items-center gap-1.5">
                  <span className="font-semibold text-on-surface-variant">To:</span>
                  <input
                    type="date"
                    value={customTo}
                    onChange={(e) => setCustomTo(e.target.value)}
                    className="h-7 px-2 rounded-md border border-outline-variant/40 bg-surface-container-lowest text-on-surface"
                  />
                </label>
              </div>
            )}

            {/* TAB 1: UPLOAD HISTORY TABLE */}
            {activeTab === 'fieldData' && (
              <div className="p-3 sm:p-4">
                {uploadsLoading && uploads.length === 0 ? (
                  <p className="py-8 text-center text-xs text-on-surface-variant">
                    {t('common.loading')}
                  </p>
                ) : uploadsError ? (
                  <div className="p-4 rounded-xl bg-error/10 border border-error/30 text-xs text-error flex items-center justify-between gap-2">
                    <span>{uploadsError}</span>
                    <button
                      type="button"
                      onClick={() => loadHistories('reset')}
                      className="px-3 py-1 rounded-lg bg-primary text-on-primary font-bold cursor-pointer"
                    >
                      {t('common.retry')}
                    </button>
                  </div>
                ) : uploads.length === 0 ? (
                  <div className="py-8 text-center text-xs text-on-surface-variant">
                    {t('fieldHistory.noUploads')}
                  </div>
                ) : (
                  <>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-outline-variant/30 text-on-surface-variant">
                            <th className="py-2 pr-2 font-bold">{t('fieldHistory.colSerial')}</th>
                            <th className="py-2 pr-3 font-bold">
                              {t('fieldHistory.colUploadDate')}
                            </th>
                            <th className="py-2 pr-3 font-bold">
                              {t('fieldHistory.colDataType')}
                            </th>
                            <th className="py-2 pr-3 font-bold">
                              {t('fieldHistory.colFilename')}
                            </th>
                            <th className="py-2 pr-3 font-bold">
                              {t('fieldHistory.colDestination')}
                            </th>
                            <th className="py-2 pr-3 font-bold">
                              {t('fieldHistory.colStatus')}
                            </th>
                            <th className="py-2 font-bold text-right">
                              {t('fieldHistory.colAction')}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-outline-variant/20">
                          {uploads.map((item, idx) => (
                            <tr
                              key={String(item.recordId || item.id || idx)}
                              className="hover:bg-surface-container-low/50 transition-colors"
                            >
                              <td className="py-2.5 pr-2 font-semibold text-on-surface-variant">
                                {idx + 1}
                              </td>
                              <td className="py-2.5 pr-3 whitespace-nowrap text-on-surface">
                                {formatDateTime(item.uploadedAt || item.createdAt)}
                              </td>
                              <td className="py-2.5 pr-3 font-semibold text-on-surface">
                                {String(item.dataType || 'Field Data')}
                              </td>
                              <td className="py-2.5 pr-3 font-mono text-[11px] text-on-surface-variant max-w-[140px] truncate">
                                {item.originalFilename
                                  ? String(item.originalFilename)
                                  : item.sourceType === 'TELEMETRY_BATCH'
                                    ? `Telemetry (${String((item.metadata as Record<string, unknown> | undefined)?.readingCount ?? 8)})`
                                    : 'Telemetry JSON'}
                              </td>
                              <td className="py-2.5 pr-3 text-on-surface">
                                {String(item.destination || 'Monitoring')}
                              </td>
                              <td className="py-2.5 pr-3">
                                <StatusBadge status={String(item.status || 'COMPLETED')} />
                              </td>
                              <td className="py-2.5 text-right">
                                <button
                                  type="button"
                                  onClick={() => setSelectedUpload(item)}
                                  className="px-2.5 py-1 rounded-lg border border-outline-variant/40 bg-surface-container-lowest hover:bg-surface-container text-[11px] font-bold text-on-surface cursor-pointer"
                                >
                                  {t('common.view')}
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {uploadsHasNext && (
                      <div className="pt-3 text-center">
                        <button
                          type="button"
                          onClick={() => loadHistories('moreUploads')}
                          className="px-4 py-1.5 rounded-lg bg-primary/10 hover:bg-primary/20 text-primary text-xs font-bold cursor-pointer"
                        >
                          {t('fieldHistory.loadMore')}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* TAB 2: FULL DISEASE DETECTION HISTORY */}
            {activeTab === 'diseaseDetection' && (
              <div className="p-3 sm:p-4">
                {detectionsLoading && detections.length === 0 ? (
                  <p className="py-8 text-center text-xs text-on-surface-variant">
                    {t('common.loading')}
                  </p>
                ) : detectionsError ? (
                  <div className="p-4 rounded-xl bg-error/10 border border-error/30 text-xs text-error flex items-center justify-between gap-2">
                    <span>{detectionsError}</span>
                    <button
                      type="button"
                      onClick={() => loadHistories('reset')}
                      className="px-3 py-1 rounded-lg bg-primary text-on-primary font-bold cursor-pointer"
                    >
                      {t('common.retry')}
                    </button>
                  </div>
                ) : detections.length === 0 ? (
                  <div className="py-8 text-center text-xs text-on-surface-variant">
                    {t('fieldHistory.noDetections')}
                  </div>
                ) : (
                  <>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-outline-variant/30 text-on-surface-variant">
                            <th className="py-2 pr-2 font-bold">{t('fieldHistory.colSerial')}</th>
                            <th className="py-2 pr-3 font-bold">
                              {t('fieldHistory.colDateTime')}
                            </th>
                            <th className="py-2 pr-3 font-bold">{t('fieldHistory.colImage')}</th>
                            <th className="py-2 pr-3 font-bold">{t('fieldHistory.colCrop')}</th>
                            <th className="py-2 pr-3 font-bold">{t('fieldHistory.colDisease')}</th>
                            <th className="py-2 pr-3 font-bold">
                              {t('fieldHistory.colConfidence')}
                            </th>
                            <th className="py-2 pr-3 font-bold">
                              {t('fieldHistory.colResearch')}
                            </th>
                            <th className="py-2 font-bold text-right">
                              {t('fieldHistory.colAction')}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-outline-variant/20">
                          {detections.map((item, idx) => {
                            const detId = String(item.analysisId || item.id || idx);
                            const imgEndpoint = monitoringService.fieldDiseaseDetectionImageEndpoint(
                              farmId,
                              fieldId,
                              detId
                            );
                            return (
                              <tr
                                key={detId}
                                className="hover:bg-surface-container-low/50 transition-colors"
                              >
                                <td className="py-2.5 pr-2 font-semibold text-on-surface-variant">
                                  {idx + 1}
                                </td>
                                <td className="py-2.5 pr-3 whitespace-nowrap text-on-surface">
                                  {formatDateTime(item.completedAt || item.createdAt)}
                                </td>
                                <td className="py-2.5 pr-3">
                                  <AuthenticatedThumb
                                    endpoint={item.hasImage === false ? null : imgEndpoint}
                                    alt={formatDiseaseTitle(item.diseaseName || item.predictedClass)}
                                  />
                                </td>
                                <td className="py-2.5 pr-3 text-on-surface">
                                  {resolveDetectionCrop(item, field.cropType)}
                                </td>
                                <td className="py-2.5 pr-3 font-semibold text-on-surface">
                                  {item.status === 'COMPLETED'
                                    ? item.isHealthy === true
                                      ? isBn
                                        ? 'সুস্থ (Healthy)'
                                        : 'Healthy'
                                      : formatDiseaseTitle(item.diseaseName || item.predictedClass)
                                    : String(item.status || 'UNKNOWN')}
                                </td>
                                <td className="py-2.5 pr-3 font-mono font-bold text-primary">
                                  {formatDetectionConfidence(item)}
                                </td>
                                <td className="py-2.5 pr-3">
                                  <StatusBadge
                                    status={String(item.researchStatus || 'NOT_REQUESTED')}
                                  />
                                </td>
                                <td className="py-2.5 text-right">
                                  <Link
                                    to={`${detailBasePath}/${encodeURIComponent(detId)}`}
                                    className="inline-flex items-center px-2.5 py-1 rounded-lg border border-outline-variant/40 bg-surface-container-lowest hover:bg-surface-container text-[11px] font-bold text-primary no-underline"
                                  >
                                    {t('common.view')}
                                  </Link>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {detectionsHasNext && (
                      <div className="pt-3 text-center">
                        <button
                          type="button"
                          onClick={() => loadHistories('moreDetections')}
                          className="px-4 py-1.5 rounded-lg bg-primary/10 hover:bg-primary/20 text-primary text-xs font-bold cursor-pointer"
                        >
                          {t('fieldHistory.loadMore')}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* TAB 3: RESEARCH & BILINGUAL ADVICE LIST */}
            {activeTab === 'researchAdvice' && (
              <div className="p-4 space-y-3">
                {detectionsLoading && detections.length === 0 ? (
                  <p className="py-8 text-center text-xs text-on-surface-variant">
                    {t('common.loading')}
                  </p>
                ) : detections.length === 0 ? (
                  <div className="py-8 text-center text-xs text-on-surface-variant">
                    {t('fieldHistory.noResearch')}
                  </div>
                ) : (
                  detections.map((item, idx) => {
                    const detId = String(item.analysisId || item.id || idx);
                    const advView = extractBilingualAdvisoryView(item);
                    const imgEndpoint = monitoringService.fieldDiseaseDetectionImageEndpoint(
                      farmId,
                      fieldId,
                      detId
                    );
                    return (
                      <div
                        key={detId}
                        className="p-3.5 rounded-xl bg-surface-container-low/60 border border-outline-variant/25 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <AuthenticatedThumb
                              endpoint={item.hasImage === false ? null : imgEndpoint}
                              alt="Leaf sample"
                              sizeClass="w-12 h-10"
                            />
                            <div>
                              <p className="text-xs font-bold text-on-surface">
                                {formatDiseaseTitle(item.diseaseName || item.predictedClass)}{' '}
                                <span className="font-mono text-primary">
                                  ({formatDetectionConfidence(item)})
                                </span>
                              </p>
                              <p className="text-[11px] text-on-surface-variant">
                                {formatDateTime(item.completedAt || item.createdAt)}
                              </p>
                            </div>
                          </div>
                          <StatusBadge status={advView.researchStatus} />
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                          <div className="p-2.5 rounded-lg bg-surface-container-lowest border border-outline-variant/20">
                            <span className="text-[11px] font-bold text-on-surface block mb-1">
                              English:
                            </span>
                            <p className="text-on-surface-variant leading-relaxed">
                              {advView.english.recommendedActions[0] ||
                                advView.english.explanation ||
                                `Status: ${advView.researchStatus}`}
                            </p>
                          </div>
                          <div className="p-2.5 rounded-lg bg-surface-container-lowest border border-outline-variant/20">
                            <span className="text-[11px] font-bold text-on-surface block mb-1">
                              বাংলা:
                            </span>
                            <p className="text-on-surface-variant leading-relaxed">
                              {advView.bangla.recommendedActions[0] ||
                                advView.bangla.explanation ||
                                `গবেষণার অবস্থা: ${advView.researchStatus}`}
                            </p>
                          </div>
                        </div>

                        <div className="flex justify-end">
                          <Link
                            to={`${detailBasePath}/${encodeURIComponent(detId)}`}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#155a36] hover:bg-[#1b6e42] text-white text-xs font-bold no-underline transition-colors"
                          >
                            <span>{t('fieldHistory.readFullResearch')}</span>
                            <span className="material-symbols-outlined text-[14px]">
                              arrow_forward
                            </span>
                          </Link>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: Field Insights Card */}
        <div className="xl:col-span-3 rounded-2xl bg-emerald-50/75 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/40 p-4 space-y-4 shadow-xs">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px] text-[#155a36] dark:text-emerald-300">
              bar_chart
            </span>
            <h3 className="text-sm font-bold text-on-surface">
              {t('fieldHistory.fieldInsights')}
            </h3>
          </div>

          <div className="space-y-3 divide-y divide-emerald-200/70 dark:divide-emerald-800/40">
            <div className="flex items-start gap-3 pt-1">
              <div className="w-9 h-9 rounded-full bg-emerald-500/15 text-[#155a36] dark:text-emerald-300 flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[18px]">eco</span>
              </div>
              <div className="min-w-0">
                <span className="text-[11px] font-medium text-on-surface-variant block">
                  {t('fieldHistory.healthStatus')}
                </span>
                <span className="text-sm font-extrabold text-on-surface break-words">
                  {latestHealthStatus}
                </span>
              </div>
            </div>

            <div className="flex items-start gap-3 pt-3">
              <div className="w-9 h-9 rounded-full bg-emerald-500/15 text-[#155a36] dark:text-emerald-300 flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[18px]">calendar_month</span>
              </div>
              <div className="min-w-0">
                <span className="text-[11px] font-medium text-on-surface-variant block">
                  {t('fieldHistory.lastActivity')}
                </span>
                <span className="text-xs font-bold text-on-surface">
                  {latestActivityDisplay}
                </span>
              </div>
            </div>

            <div className="flex items-start gap-3 pt-3">
              <div className="w-9 h-9 rounded-full bg-emerald-500/15 text-[#155a36] dark:text-emerald-300 flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[18px]">verified</span>
              </div>
              <div className="min-w-0">
                <span className="text-[11px] font-medium text-on-surface-variant block">
                  {t('fieldHistory.latestConfidence')}
                </span>
                <span className="text-sm font-extrabold text-primary tabular-nums">
                  {formatDetectionConfidence(latestDetection)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Row Matching JPG: Disease Detection History Preview (Left) + Bilingual Research & Advice Preview (Right) */}
      {activeTab === 'fieldData' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {/* Bottom Left: Disease Detection History Preview */}
          <div className="lg:col-span-7 rounded-2xl border border-outline-variant/30 bg-surface-container-lowest overflow-hidden shadow-xs flex flex-col">
            <div className="px-4 py-2.5 bg-[#145333] text-white flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[18px] text-emerald-200">
                  biotech
                </span>
                <h4 className="text-xs sm:text-sm font-bold">
                  {t('fieldHistory.diseaseHistoryTitle')}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('diseaseDetection')}
                className="px-2.5 py-1 rounded-lg bg-white text-[#145333] text-[11px] font-bold flex items-center gap-1 cursor-pointer hover:bg-emerald-50 transition-colors"
              >
                <span>{t('fieldHistory.viewAll')}</span>
                <span className="material-symbols-outlined text-[13px]">arrow_forward</span>
              </button>
            </div>

            <div className="p-3 sm:p-4 flex-1">
              {detectionsLoading && detections.length === 0 ? (
                <p className="py-6 text-center text-xs text-on-surface-variant">
                  {t('common.loading')}
                </p>
              ) : detections.length === 0 ? (
                <p className="py-6 text-center text-xs text-on-surface-variant">
                  {t('fieldHistory.noDetections')}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-outline-variant/25 text-on-surface-variant">
                        <th className="py-2 pr-2 font-bold">{t('fieldHistory.colSerial')}</th>
                        <th className="py-2 pr-2 font-bold">{t('fieldHistory.colDateTime')}</th>
                        <th className="py-2 pr-2 font-bold">{t('fieldHistory.colImage')}</th>
                        <th className="py-2 pr-2 font-bold">{t('fieldHistory.colDisease')}</th>
                        <th className="py-2 pr-2 font-bold">{t('fieldHistory.colConfidence')}</th>
                        <th className="py-2 pr-2 font-bold">{t('fieldHistory.colResult')}</th>
                        <th className="py-2 font-bold text-right">{t('fieldHistory.colAction')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant/20">
                      {detections.slice(0, 5).map((item, idx) => {
                        const detId = String(item.analysisId || item.id || idx);
                        const imgEndpoint = monitoringService.fieldDiseaseDetectionImageEndpoint(
                          farmId,
                          fieldId,
                          detId
                        );
                        const resultBadge =
                          item.status !== 'COMPLETED'
                            ? String(item.status || 'UNKNOWN')
                            : item.isHealthy === true
                              ? 'HEALTHY'
                              : 'DETECTED';
                        return (
                          <tr key={detId} className="hover:bg-surface-container-low/50">
                            <td className="py-2 pr-2 text-on-surface-variant font-semibold">
                              {idx + 1}
                            </td>
                            <td className="py-2 pr-2 whitespace-nowrap text-on-surface">
                              {formatDateTime(item.completedAt || item.createdAt)}
                            </td>
                            <td className="py-2 pr-2">
                              <AuthenticatedThumb
                                endpoint={item.hasImage === false ? null : imgEndpoint}
                                alt={formatDiseaseTitle(item.diseaseName || item.predictedClass)}
                              />
                            </td>
                            <td className="py-2 pr-2 font-semibold text-on-surface">
                              {item.status === 'COMPLETED'
                                ? item.isHealthy === true
                                  ? isBn
                                    ? 'সুস্থ'
                                    : 'Healthy'
                                  : formatDiseaseTitle(item.diseaseName || item.predictedClass)
                                : String(item.status || 'UNKNOWN')}
                            </td>
                            <td className="py-2 pr-2 font-mono font-bold text-on-surface">
                              {formatDetectionConfidence(item)}
                            </td>
                            <td className="py-2 pr-2">
                              <StatusBadge status={resultBadge} />
                            </td>
                            <td className="py-2 text-right">
                              <Link
                                to={`${detailBasePath}/${encodeURIComponent(detId)}`}
                                className="inline-flex items-center px-2.5 py-1 rounded-lg border border-outline-variant/40 bg-surface-container-lowest hover:bg-surface-container text-[11px] font-bold text-primary no-underline"
                              >
                                {t('common.view')}
                              </Link>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* Bottom Right: Research & Advice (Bilingual) Preview */}
          <div className="lg:col-span-5 rounded-2xl border border-outline-variant/30 bg-surface-container-lowest overflow-hidden shadow-xs flex flex-col">
            <div className="px-4 py-2.5 bg-[#145333] text-white flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[18px] text-emerald-200">
                  menu_book
                </span>
                <h4 className="text-xs sm:text-sm font-bold">
                  {t('fieldHistory.researchTitle')}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('researchAdvice')}
                className="px-2.5 py-1 rounded-lg bg-white text-[#145333] text-[11px] font-bold flex items-center gap-1 cursor-pointer hover:bg-emerald-50 transition-colors"
              >
                <span>{t('fieldHistory.viewAll')}</span>
                <span className="material-symbols-outlined text-[13px]">arrow_forward</span>
              </button>
            </div>

            <div className="p-4 flex-1 flex flex-col justify-between gap-3">
              {!latestAdvisoryDetection ? (
                <p className="py-6 text-center text-xs text-on-surface-variant">
                  {t('fieldHistory.noResearch')}
                </p>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-on-surface">
                      {isBn
                        ? 'এই জমির সর্বশেষ পরামর্শ'
                        : 'Latest Advisory for This Field'}
                    </span>
                    <span className="text-[11px] text-on-surface-variant">
                      {formatDateTime(
                        latestAdvisoryDetection.completedAt || latestAdvisoryDetection.createdAt
                      )}
                    </span>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-3 items-start">
                    <AuthenticatedThumb
                      endpoint={
                        latestAdvisoryDetection.hasImage === false
                          ? null
                          : monitoringService.fieldDiseaseDetectionImageEndpoint(
                              farmId,
                              fieldId,
                              String(latestAdvisoryDetection.analysisId || latestAdvisoryDetection.id)
                            )
                      }
                      alt="Latest advisory crop leaf"
                      sizeClass="w-full sm:w-28 h-24"
                    />
                    <div className="space-y-2 text-xs min-w-0 flex-1">
                      <div>
                        <span className="font-bold text-on-surface block">English:</span>
                        <p className="text-on-surface-variant line-clamp-2">
                          {latestAdvisoryView.english.recommendedActions[0] ||
                            latestAdvisoryView.english.explanation ||
                            `Research status: ${latestAdvisoryView.researchStatus}`}
                        </p>
                      </div>
                      <div>
                        <span className="font-bold text-on-surface block">বাংলা:</span>
                        <p className="text-on-surface-variant line-clamp-2">
                          {latestAdvisoryView.bangla.recommendedActions[0] ||
                            latestAdvisoryView.bangla.explanation ||
                            `গবেষণার অবস্থা: ${latestAdvisoryView.researchStatus}`}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="pt-1 flex justify-end">
                    <Link
                      to={`${detailBasePath}/${encodeURIComponent(
                        String(latestAdvisoryDetection.analysisId || latestAdvisoryDetection.id)
                      )}`}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#155a36] hover:bg-[#1b6e42] text-white text-xs font-bold no-underline transition-colors"
                    >
                      <span>{t('fieldHistory.readFullResearch')}</span>
                      <span className="material-symbols-outlined text-[15px]">arrow_forward</span>
                    </Link>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Footer Permanence Banner Matching JPG */}
      <div className="px-4 py-3 rounded-2xl bg-emerald-50/75 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
        <div className="flex items-start gap-2.5 text-on-surface">
          <div className="w-7 h-7 rounded-full bg-emerald-500/15 text-[#155a36] dark:text-emerald-300 flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[16px]">verified_user</span>
          </div>
          <div className="space-y-0.5 text-[11px] sm:text-xs">
            <p className="font-medium">{t('fieldHistory.permanentNotice')}</p>
            <p className="text-on-surface-variant">{t('fieldHistory.accessAnytime')}</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 font-bold text-[#155a36] dark:text-emerald-300 shrink-0">
          <span className="material-symbols-outlined text-[16px]">eco</span>
          <span>{t('fieldHistory.tagline')}</span>
        </div>
      </div>

      {/* Upload Details Inspection Modal */}
      {selectedUpload && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Field upload record details"
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/35 shadow-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="text-[11px] font-bold text-primary uppercase">
                  {String(selectedUpload.dataType || 'Field Data Upload')}
                </span>
                <h3 className="text-lg font-bold text-on-surface">
                  {selectedUpload.originalFilename
                    ? String(selectedUpload.originalFilename)
                    : String(selectedUpload.destination || 'Upload Record')}
                </h3>
                <p className="text-[11px] font-mono text-on-surface-variant">
                  ID: {String(selectedUpload.recordId || selectedUpload.id)}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close upload details"
                onClick={() => setSelectedUpload(null)}
                className="w-8 h-8 rounded-lg hover:bg-surface-container flex items-center justify-center text-on-surface-variant cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs p-3.5 rounded-xl bg-surface-container-low border border-outline-variant/25">
              <div>
                <span className="text-on-surface-variant block">Field</span>
                <strong className="text-on-surface">
                  {String(selectedUpload.fieldName || field.name)}
                </strong>
              </div>
              <div>
                <span className="text-on-surface-variant block">Destination</span>
                <strong className="text-on-surface">
                  {String(selectedUpload.destination || '—')}
                </strong>
              </div>
              <div>
                <span className="text-on-surface-variant block">Uploader Role</span>
                <strong className="text-on-surface">
                  {String(selectedUpload.uploaderRole || '—')}
                </strong>
              </div>
              <div>
                <span className="text-on-surface-variant block">Status</span>
                <StatusBadge status={String(selectedUpload.status || 'COMPLETED')} />
              </div>
              <div>
                <span className="text-on-surface-variant block">Uploaded At</span>
                <strong className="text-on-surface">
                  {formatDateTime(selectedUpload.uploadedAt || selectedUpload.createdAt)}
                </strong>
              </div>
              <div>
                <span className="text-on-surface-variant block">File Size</span>
                <strong className="text-on-surface">
                  {formatFileSize(selectedUpload.fileSizeBytes)}
                </strong>
              </div>
            </div>

            {Boolean(selectedUpload.hasFile) && (
              <div className="rounded-xl border border-outline-variant/25 overflow-hidden bg-surface-container-low p-3">
                <span className="text-xs font-bold text-on-surface block mb-2">
                  Stored Upload Media (Authorized Delivery)
                </span>
                {selectedUploadImgLoading ? (
                  <p className="text-xs text-on-surface-variant">Loading file preview...</p>
                ) : selectedUploadImageUrl ? (
                  <img
                    src={selectedUploadImageUrl}
                    alt={String(selectedUpload.originalFilename || 'Uploaded field image')}
                    className="max-h-64 w-full object-contain rounded-lg"
                  />
                ) : (
                  <p className="text-xs text-on-surface-variant">
                    Original file preview unavailable.
                  </p>
                )}
              </div>
            )}

            {selectedUpload.metadata !== null && typeof selectedUpload.metadata === 'object' && (
              <div className="space-y-2">
                <span className="text-xs font-bold text-on-surface block">Saved Metadata</span>
                <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/25 text-xs space-y-1.5">
                  {Array.isArray(
                    (selectedUpload.metadata as Record<string, unknown>).measurements
                  ) ? (
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        (selectedUpload.metadata as Record<string, unknown>)
                          .measurements as Array<Record<string, unknown>>
                      ).map((m, i) => (
                        <div
                          key={i}
                          className="p-2 rounded-lg bg-surface-container-lowest border border-outline-variant/20"
                        >
                          <span className="text-[10px] font-bold text-on-surface-variant block">
                            {String(m.measurementType)}
                          </span>
                          <span className="font-bold text-on-surface">
                            {String(m.value)} {String(m.unit || '')}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <pre className="text-[11px] font-mono overflow-x-auto whitespace-pre-wrap">
                      {JSON.stringify(selectedUpload.metadata, null, 2)}
                    </pre>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
