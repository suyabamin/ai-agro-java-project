import React, { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { useFarm } from '../context/FarmContext';
import { useLanguage } from '../context/LanguageContext';
import { assignmentService } from '../services/assignmentService';
import { fieldService } from '../services/fieldService';
import { monitoringService, type MonitoringRecord } from '../services/monitoringService';
import { useAuthenticatedImage } from '../hooks/useAuthenticatedImage';
import { LoadingSkeleton } from '../components/ui/LoadingSkeleton';
import { StatusBadge } from '../components/ui/StatusBadge';
import { getApiErrorMessage } from '../utils/apiError';
import {
  extractBilingualAdvisoryView,
  formatDetectionConfidence,
  formatDiseaseTitle,
  resolveDetectionCrop,
} from '../utils/fieldHistoryHelpers';
import type {
  BengaliResearchReportItem,
  ResearchPaperItem,
  ResearchSourceItem,
  TopPredictionItem,
} from '../components/monitoring/DiseaseDetectionCard';

export const DiseaseDetectionDetailsPage: React.FC = () => {
  const { fieldId: paramFieldId, detectionId: paramDetectionId, id: paramId } = useParams<{
    fieldId?: string;
    detectionId?: string;
    id?: string;
  }>();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const { activeFarm } = useFarm();
  const { t, language } = useLanguage();
  const isBn = language === 'bn';

  const isFarmerRoute = location.pathname.startsWith('/farmer');
  const resolvedFieldId = paramFieldId || searchParams.get('fieldId') || '';
  const resolvedDetectionId = paramDetectionId || paramId || '';

  const [farmId, setFarmId] = useState<string>(
    activeFarm?.farmId ||
      (resolvedFieldId.includes('--') ? resolvedFieldId.split('--')[0] : '')
  );
  const [fieldName, setFieldName] = useState<string>('');
  const [fieldCropType, setFieldCropType] = useState<string>('');
  const [record, setRecord] = useState<MonitoringRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fullImageOpen, setFullImageOpen] = useState(false);
  const [researchBusy, setResearchBusy] = useState(false);

  const loadDetails = useCallback(async () => {
    if (!resolvedFieldId || !resolvedDetectionId) {
      setError('Missing field or detection identifier.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const canonicalFarmPrefix = resolvedFieldId.includes('--')
        ? resolvedFieldId.split('--')[0]
        : '';
      let targetFarmId = isFarmerRoute
        ? canonicalFarmPrefix
        : canonicalFarmPrefix || activeFarm?.farmId || '';

      if (isFarmerRoute) {
        const fieldRes = await assignmentService.fetchMyAssignedField(resolvedFieldId);
        if (fieldRes.data) {
          targetFarmId = fieldRes.data.farmId || targetFarmId;
          setFieldName(fieldRes.data.name || '');
          setFieldCropType(fieldRes.data.cropType || '');
        }
      } else if (targetFarmId) {
        try {
          const fieldRes = await fieldService.fetchFieldById(targetFarmId, resolvedFieldId);
          if (fieldRes.data) {
            setFieldName(fieldRes.data.name || '');
            setFieldCropType(fieldRes.data.cropType || '');
          }
        } catch {
          // Record itself still holds fieldName / cropType
        }
      }

      if (!targetFarmId) {
        throw new Error('Unable to determine farm scope for this field.');
      }
      setFarmId(targetFarmId);

      const detRes = await monitoringService.fieldDiseaseDetection(
        targetFarmId,
        resolvedFieldId,
        resolvedDetectionId
      );
      setRecord(detRes.data || null);
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, 'Failed to load disease detection details.'));
    } finally {
      setLoading(false);
    }
  }, [activeFarm?.farmId, isFarmerRoute, resolvedDetectionId, resolvedFieldId]);

  useEffect(() => {
    loadDetails();
  }, [loadDetails]);

  const imageEndpoint =
    farmId && resolvedFieldId && resolvedDetectionId && record && record.hasImage !== false
      ? monitoringService.fieldDiseaseDetectionImageEndpoint(
          farmId,
          resolvedFieldId,
          resolvedDetectionId
        )
      : null;
  const { url: imageUrl, loading: imageLoading, error: imageError } = useAuthenticatedImage(
    imageEndpoint,
    0
  );

  const backHref = isFarmerRoute
    ? `/farmer/fields/${encodeURIComponent(resolvedFieldId)}`
    : resolvedFieldId
      ? `/dashboard/fields/${encodeURIComponent(resolvedFieldId)}`
      : '/dashboard/ai/history';

  const handleTriggerMissingResearch = async () => {
    if (!farmId || !resolvedFieldId || !resolvedDetectionId || researchBusy) return;
    setResearchBusy(true);
    try {
      await monitoringService.triggerDiseaseResearch(farmId, resolvedFieldId, resolvedDetectionId);
      const refreshed = await monitoringService.fieldDiseaseDetection(
        farmId,
        resolvedFieldId,
        resolvedDetectionId
      );
      if (refreshed.data) setRecord(refreshed.data);
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, 'Could not trigger research generation.'));
    } finally {
      setResearchBusy(false);
    }
  };

  if (loading) {
    return <LoadingSkeleton type="dashboard" />;
  }

  if (error || !record) {
    return (
      <div className="max-w-3xl mx-auto my-8 p-8 rounded-2xl bg-surface-container-lowest border border-error/30 text-center space-y-4 shadow-sm">
        <span className="material-symbols-outlined text-[44px] text-error">error</span>
        <h1 className="text-lg font-bold text-on-surface">{t('diseaseDetail.title')}</h1>
        <p className="text-xs text-error">{error || 'Disease detection record not found.'}</p>
        <Link
          to={backHref}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold no-underline"
        >
          <span className="material-symbols-outlined text-[16px]">arrow_back</span>
          <span>{t('diseaseDetail.backToField')}</span>
        </Link>
      </div>
    );
  }

  const status = String(record.status || 'UNKNOWN').toUpperCase();
  const isHealthy = typeof record.isHealthy === 'boolean' ? record.isHealthy : null;
  const diseaseDisplay =
    status === 'COMPLETED'
      ? isHealthy === true
        ? isBn
          ? 'সুস্থ (Healthy)'
          : 'Healthy'
        : formatDiseaseTitle(record.diseaseName || record.predictedClass)
      : status;
  const confidenceText = formatDetectionConfidence(record);
  const cropDisplay = resolveDetectionCrop(record, fieldCropType);
  const effectiveFieldName = String(record.fieldName || fieldName || resolvedFieldId);
  const topPredictions = Array.isArray(record.topPredictions)
    ? (record.topPredictions as TopPredictionItem[])
    : [];
  const limitations = Array.isArray(record.limitations) ? record.limitations.map(String) : [];

  const researchReport =
    (record.researchReport as Record<string, unknown> | undefined) || undefined;
  const bengaliReport =
    (researchReport?.bengaliReport as BengaliResearchReportItem | undefined) || undefined;
  const researchPapers = Array.isArray(researchReport?.researchPapers)
    ? (researchReport.researchPapers as ResearchPaperItem[])
    : [];
  const researchSources = Array.isArray(researchReport?.sources)
    ? (researchReport.sources as ResearchSourceItem[])
    : [];
  const advisoryView = extractBilingualAdvisoryView(record);

  const detectedAt = record.completedAt || record.createdAt;
  const formattedDate = detectedAt ? new Date(String(detectedAt)).toLocaleString() : '—';

  return (
    <div className="max-w-[1280px] mx-auto space-y-6 pb-12">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to={backHref}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-surface-container-lowest border border-outline-variant/35 text-xs font-bold text-primary hover:bg-surface-container-low no-underline shadow-xs"
        >
          <span className="material-symbols-outlined text-[16px]">arrow_back</span>
          <span>{t('diseaseDetail.backToField')}</span>
        </Link>

        <div className="flex items-center gap-2 text-xs">
          <span className="px-3 py-1 rounded-full bg-surface-container text-on-surface-variant font-mono text-[11px]">
            {String(record.analysisId || resolvedDetectionId)}
          </span>
          <StatusBadge status={status} />
        </div>
      </div>

      {/* SECTION A: Detection Information & Original Image */}
      <section className="rounded-3xl bg-surface-container-lowest border border-outline-variant/35 overflow-hidden shadow-sm">
        <div className="px-6 py-3.5 bg-[#145333] text-white flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[20px] text-emerald-200">
              biotech
            </span>
            <h1 className="text-base font-bold">{t('diseaseDetail.title')}</h1>
          </div>
          <span className="text-xs text-emerald-100">{formattedDate}</span>
        </div>

        <div className="p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Original Uploaded Image */}
          <div className="lg:col-span-5 space-y-2">
            <span className="text-xs font-bold text-on-surface-variant block">
              {isBn ? 'আপলোডকৃত মূল ছবি' : 'Original Uploaded Leaf Image'}
            </span>
            <div className="rounded-2xl border border-outline-variant/30 bg-surface-container-low min-h-[240px] flex items-center justify-center overflow-hidden p-2 relative">
              {imageLoading ? (
                <div className="text-xs text-on-surface-variant flex items-center gap-2">
                  <span className="material-symbols-outlined text-[18px] animate-spin">
                    progress_activity
                  </span>
                  <span>{t('common.loading')}</span>
                </div>
              ) : imageUrl ? (
                <>
                  <img
                    src={imageUrl}
                    alt={diseaseDisplay}
                    onClick={() => setFullImageOpen(true)}
                    className="max-h-72 w-full object-contain rounded-xl cursor-zoom-in"
                  />
                  <button
                    type="button"
                    onClick={() => setFullImageOpen(true)}
                    className="absolute bottom-3 right-3 px-2.5 py-1 rounded-lg bg-black/65 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[14px]">zoom_in</span>
                    <span>{isBn ? 'বড় করে দেখুন' : 'Full Size'}</span>
                  </button>
                </>
              ) : (
                <p className="text-xs text-on-surface-variant text-center p-4">
                  {imageError || 'Image preview unavailable.'}
                </p>
              )}
            </div>
            {Boolean(record.originalFilename) && (
              <p className="text-[11px] font-mono text-on-surface-variant truncate">
                {String(record.originalFilename)}
              </p>
            )}
          </div>

          {/* Core Detection Information */}
          <div className="lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-primary uppercase tracking-wide">
                {t('diseaseDetail.sectionInfo')}
              </h2>
              {isHealthy !== null && (
                <StatusBadge status={isHealthy ? 'HEALTHY' : 'DETECTED'} />
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/25">
                <span className="text-[11px] text-on-surface-variant block">
                  {isBn ? 'জমি ও খামার' : 'Farm & Field'}
                </span>
                <strong className="text-sm text-on-surface block mt-0.5">
                  {effectiveFieldName}
                </strong>
                <span className="font-mono text-[10px] text-on-surface-variant">
                  {String(record.farmId || farmId)}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/25">
                <span className="text-[11px] text-on-surface-variant block">
                  {isBn ? 'ফসলের নাম' : 'Crop Name'}
                </span>
                <strong className="text-sm text-on-surface block mt-0.5">{cropDisplay}</strong>
              </div>

              <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/25">
                <span className="text-[11px] text-on-surface-variant block">
                  {isBn ? 'শনাক্তকৃত রোগ / অবস্থা' : 'Detected Disease / Classification'}
                </span>
                <strong className="text-sm text-on-surface block mt-0.5">{diseaseDisplay}</strong>
              </div>

              <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/25">
                <span className="text-[11px] text-on-surface-variant block">
                  {isBn ? 'মডেল আস্থা (Confidence)' : 'Confidence Score'}
                </span>
                <strong className="text-lg font-extrabold text-primary tabular-nums block mt-0.5">
                  {confidenceText}
                </strong>
              </div>

              <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/25">
                <span className="text-[11px] text-on-surface-variant block">
                  {isBn ? 'সনাক্তকরণের সময়' : 'Detection Date & Time'}
                </span>
                <strong className="text-xs text-on-surface block mt-0.5">{formattedDate}</strong>
              </div>

              <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/25">
                <span className="text-[11px] text-on-surface-variant block">
                  {isBn ? 'শনাক্তকরণ অবস্থা' : 'Detection Status'}
                </span>
                <div className="mt-1 flex items-center gap-2">
                  <StatusBadge status={status} />
                  {Boolean(record.uploaderRole) && (
                    <span className="text-[10px] font-mono text-on-surface-variant">
                      via {String(record.uploaderRole)}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION B: Complete AI Analysis Output */}
      <section className="rounded-2xl bg-surface-container-lowest border border-outline-variant/35 p-5 sm:p-6 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-on-surface flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px] text-primary">psychology</span>
            <span>{t('diseaseDetail.sectionAi')}</span>
          </h2>
          {Boolean(record.modelName) && (
            <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-lg bg-surface-container text-on-surface-variant">
              {String(record.modelName)}
              {record.modelVersion ? `@${String(record.modelVersion)}` : ''}
            </span>
          )}
        </div>

        {(status === 'MODEL_UNAVAILABLE' || status === 'FAILED') && (
          <div className="p-4 rounded-xl bg-error/10 border border-error/30 text-xs text-error">
            {String(record.errorMessage || record.failureReason || 'AI inference could not complete.')}
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/20">
            <span className="text-on-surface-variant block">Predicted Class</span>
            <strong className="font-mono text-on-surface break-all">
              {String(record.predictedClass || '—')}
            </strong>
          </div>
          <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/20">
            <span className="text-on-surface-variant block">Classification</span>
            <strong className="text-on-surface">
              {isHealthy === true ? 'Healthy Leaf' : isHealthy === false ? 'Disease Detected' : '—'}
            </strong>
          </div>
          <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/20">
            <span className="text-on-surface-variant block">Confidence</span>
            <strong className="text-primary font-bold">{confidenceText}</strong>
          </div>
          <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/20">
            <span className="text-on-surface-variant block">Preprocessing</span>
            <strong className="font-mono text-on-surface truncate block">
              {String(record.preprocessingVersion || 'Standard')}
            </strong>
          </div>
        </div>

        {topPredictions.length > 0 && (
          <div className="space-y-2">
            <span className="text-xs font-bold text-on-surface-variant block">
              Top Model Predictions
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {topPredictions.slice(0, 3).map((p, idx) => {
                const pct =
                  typeof p.confidence === 'number'
                    ? p.confidence <= 1
                      ? p.confidence * 100
                      : p.confidence
                    : 0;
                return (
                  <div
                    key={idx}
                    className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/20 space-y-1.5 text-xs"
                  >
                    <div className="flex justify-between gap-2">
                      <span className="font-semibold text-on-surface truncate">
                        {idx + 1}. {formatDiseaseTitle(p.className)}
                      </span>
                      <span className="font-mono font-bold text-primary">{pct.toFixed(1)}%</span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-surface-container overflow-hidden">
                      <div
                        className="h-full bg-primary rounded-full"
                        style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {limitations.length > 0 && (
          <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/20 text-[11px] text-on-surface-variant">
            <strong className="block text-on-surface mb-1">Model Limitations & Scope</strong>
            <ul className="list-disc list-inside space-y-0.5">
              {limitations.map((lim, i) => (
                <li key={i}>{lim}</li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* SECTION D: Bilingual Recommendations & Advice (English + বাংলা Side by Side) */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-on-surface flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px] text-primary">translate</span>
            <span>{t('fieldHistory.researchTitle')}</span>
          </h2>
          <div className="flex items-center gap-2">
            <StatusBadge status={advisoryView.researchStatus} />
            {status === 'COMPLETED' &&
              (advisoryView.researchStatus === 'NOT_REQUESTED' ||
                advisoryView.researchStatus === 'FAILED' ||
                advisoryView.researchStatus === 'BLOCKED') && (
                <button
                  type="button"
                  disabled={researchBusy}
                  onClick={handleTriggerMissingResearch}
                  className="px-3 py-1 rounded-lg bg-primary text-on-primary text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {researchBusy
                    ? 'Starting Research...'
                    : isBn
                      ? 'গবেষণা পুনরায় আনুন'
                      : 'Fetch Research'}
                </button>
              )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* English Section */}
          <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/35 p-5 space-y-3.5 shadow-xs">
            <h3 className="text-sm font-bold text-primary border-b border-outline-variant/25 pb-2">
              {t('diseaseDetail.sectionEnglish')}
            </h3>

            {!advisoryView.hasResearch ? (
              <p className="text-xs text-on-surface-variant">
                English advisory and research details are not available yet (status:{' '}
                <strong>{advisoryView.researchStatus}</strong>).
              </p>
            ) : (
              <div className="space-y-3 text-xs">
                <div>
                  <h4 className="font-bold text-on-surface mb-1">
                    {t('diseaseDetail.explanationEn')}
                  </h4>
                  <p className="text-on-surface-variant leading-relaxed">
                    {advisoryView.english.explanation || 'No explanation saved.'}
                  </p>
                </div>

                <div>
                  <h4 className="font-bold text-on-surface mb-1">
                    {t('diseaseDetail.actionsEn')}
                  </h4>
                  {advisoryView.english.recommendedActions.length > 0 ? (
                    <ul className="list-disc list-inside space-y-1 text-on-surface-variant">
                      {advisoryView.english.recommendedActions.map((a, i) => (
                        <li key={i}>{a}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-on-surface-variant">No immediate actions recorded.</p>
                  )}
                </div>

                <div>
                  <h4 className="font-bold text-on-surface mb-1">
                    {t('diseaseDetail.preventionEn')}
                  </h4>
                  {advisoryView.english.treatmentPrevention.length > 0 ? (
                    <ul className="list-disc list-inside space-y-1 text-on-surface-variant">
                      {advisoryView.english.treatmentPrevention.map((a, i) => (
                        <li key={i}>{a}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-on-surface-variant">
                      No additional prevention advice recorded.
                    </p>
                  )}
                </div>

                <div>
                  <h4 className="font-bold text-on-surface mb-1">
                    {t('diseaseDetail.researchSummaryEn')}
                  </h4>
                  <p className="text-on-surface-variant">
                    {advisoryView.english.researchSummary || 'See research references below.'}
                  </p>
                </div>

                {advisoryView.english.disclaimer && (
                  <p className="text-[11px] text-on-surface-variant italic pt-2 border-t border-outline-variant/20">
                    {advisoryView.english.disclaimer}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Bangla Section */}
          <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/35 p-5 space-y-3.5 shadow-xs">
            <h3 className="text-sm font-bold text-primary border-b border-outline-variant/25 pb-2">
              {t('diseaseDetail.sectionBangla')}
            </h3>

            {!advisoryView.hasResearch ? (
              <p className="text-xs text-on-surface-variant">
                বাংলা পরামর্শ ও গবেষণার তথ্য এখনো পাওয়া যায়নি (অবস্থা:{' '}
                <strong>{advisoryView.researchStatus}</strong>)।
              </p>
            ) : (
              <div className="space-y-3 text-xs">
                <div>
                  <h4 className="font-bold text-on-surface mb-1">
                    {t('diseaseDetail.explanationBn')}
                  </h4>
                  <p className="text-on-surface-variant leading-relaxed">
                    {advisoryView.bangla.explanation ||
                      bengaliReport?.symptomsBn ||
                      'ব্যাখ্যা সংরক্ষিত নেই।'}
                  </p>
                </div>

                <div>
                  <h4 className="font-bold text-on-surface mb-1">
                    {t('diseaseDetail.actionsBn')}
                  </h4>
                  {advisoryView.bangla.recommendedActions.length > 0 ? (
                    <ul className="list-disc list-inside space-y-1 text-on-surface-variant">
                      {advisoryView.bangla.recommendedActions.map((a, i) => (
                        <li key={i}>{a}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-on-surface-variant">তাৎক্ষণিক করণীয় উল্লেখ নেই।</p>
                  )}
                </div>

                <div>
                  <h4 className="font-bold text-on-surface mb-1">
                    {t('diseaseDetail.preventionBn')}
                  </h4>
                  {advisoryView.bangla.treatmentPrevention.length > 0 ? (
                    <ul className="list-disc list-inside space-y-1 text-on-surface-variant">
                      {advisoryView.bangla.treatmentPrevention.map((a, i) => (
                        <li key={i}>{a}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-on-surface-variant">প্রতিরোধ সংক্রান্ত অতিরিক্ত তথ্য নেই।</p>
                  )}
                </div>

                <div>
                  <h4 className="font-bold text-on-surface mb-1">
                    {t('diseaseDetail.researchSummaryBn')}
                  </h4>
                  <p className="text-on-surface-variant">
                    {advisoryView.bangla.researchSummary ||
                      advisoryView.bangla.whenToConsult ||
                      'নিচের গবেষণাপত্র ও উৎস দেখুন।'}
                  </p>
                </div>

                {advisoryView.bangla.caution && (
                  <p className="text-[11px] text-on-surface-variant italic pt-2 border-t border-outline-variant/20">
                    {advisoryView.bangla.caution}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* SECTION C: Associated Scientific & Agricultural Research Sources */}
      <section className="rounded-2xl bg-surface-container-lowest border border-outline-variant/35 p-5 sm:p-6 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-on-surface flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px] text-primary">menu_book</span>
            <span>{t('diseaseDetail.sectionResearch')}</span>
          </h2>
          {Boolean(researchReport?.evidenceQuality) && (
            <span className="text-[11px] font-mono px-2.5 py-0.5 rounded bg-primary/10 text-primary font-bold">
              Evidence: {String(researchReport?.evidenceQuality)}
            </span>
          )}
        </div>

        {researchPapers.length === 0 && researchSources.length === 0 ? (
          <p className="text-xs text-on-surface-variant">
            {advisoryView.researchStatus === 'PROCESSING' ||
            advisoryView.researchStatus === 'PENDING'
              ? 'Research generation is currently in progress for this detection.'
              : `No scientific citations or external sources were recorded for this detection (status: ${advisoryView.researchStatus}).`}
          </p>
        ) : (
          <div className="space-y-4">
            {researchPapers.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-bold text-primary">
                  Scientific Papers ({researchPapers.length})
                </h3>
                <div className="space-y-2">
                  {researchPapers.map((p, idx) => (
                    <div
                      key={p.paperId || idx}
                      className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/25 text-xs space-y-1"
                    >
                      <a
                        href={p.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-bold text-primary hover:underline block"
                      >
                        {p.title}
                      </a>
                      <p className="text-[11px] text-on-surface-variant">
                        {p.authors?.slice(0, 3).join(', ')}{' '}
                        {p.publicationYear ? `(${p.publicationYear})` : ''}{' '}
                        {p.journal ? `• ${p.journal}` : ''}{' '}
                        {p.doi ? `• DOI: ${p.doi}` : ''}
                      </p>
                      {p.abstract && (
                        <p className="text-[11px] text-on-surface-variant leading-relaxed pt-1">
                          {p.abstract}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {researchSources.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-bold text-primary">
                  Agricultural References ({researchSources.length})
                </h3>
                <ul className="space-y-1.5">
                  {researchSources.map((src, idx) => (
                    <li
                      key={`${src.url || idx}`}
                      className="p-2.5 rounded-xl bg-surface-container-low border border-outline-variant/25 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <a
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-primary hover:underline"
                      >
                        {src.title || src.domain}
                      </a>
                      <span className="font-mono text-[10px] text-on-surface-variant">
                        {src.domain} {src.authoritativeTier ? `• ${src.authoritativeTier}` : ''}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Full-Size Image Lightbox */}
      {fullImageOpen && imageUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Full size leaf image viewer"
          onClick={() => setFullImageOpen(false)}
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
        >
          <div className="relative max-w-4xl w-full flex flex-col items-end gap-2">
            <button
              type="button"
              onClick={() => setFullImageOpen(false)}
              className="px-3 py-1.5 rounded-lg bg-white text-black text-xs font-bold cursor-pointer"
            >
              Close
            </button>
            <img
              src={imageUrl}
              alt={diseaseDisplay}
              className="max-h-[85vh] w-full object-contain rounded-xl bg-black/40"
              onClick={(e) => e.stopPropagation()}
            />
          </div>
        </div>
      )}
    </div>
  );
};
