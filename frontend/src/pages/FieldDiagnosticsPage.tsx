import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';
import { useScopedFieldSelection } from '../hooks/useScopedFieldSelection';
import {
  monitoringService,
  validateCropImageFile,
  type MonitoringRecord,
} from '../services/monitoringService';
import { FieldScopeHeader } from '../components/monitoring/FieldScopeHeader';
import { StatusBadge } from '../components/ui/StatusBadge';
import { LoadingSkeleton } from '../components/ui/LoadingSkeleton';
import { EmptyState } from '../components/ui/EmptyState';
import { extractTelemetry8Parameters } from '../utils/farmAiInsights';
import { getApiErrorMessage } from '../utils/apiError';
import { isManualFieldDataUploadEnabled } from '../utils/fieldSourceRules';

const PAGE_SIZE = 25;

export const FieldDiagnosticsPage: React.FC = () => {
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
  } = useScopedFieldSelection('field-diagnostics');

  const [modelAvailability, setModelAvailability] = useState<MonitoringRecord | null>(null);
  const [imagesList, setImagesList] = useState<MonitoringRecord[]>([]);
  const [imagesNextCursor, setImagesNextCursor] = useState<string | null>(null);
  const [imagesHasNext, setImagesHasNext] = useState(false);

  const [irrigationPlans, setIrrigationPlans] = useState<MonitoringRecord[]>([]);
  const [plansNextCursor, setPlansNextCursor] = useState<string | null>(null);
  const [plansHasNext, setPlansHasNext] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [opBusy, setOpBusy] = useState(false);
  const [opMessage, setOpMessage] = useState('');

  const [cropFile, setCropFile] = useState<File | null>(null);
  const [cropPreview, setCropPreview] = useState('');
  const [manualMeasurementType, setManualMeasurementType] = useState('SOIL_MOISTURE');
  const [manualTelemetryValue, setManualTelemetryValue] = useState('');

  const requestSeqRef = useRef(0);

  const canWriteField = Boolean(
    isOwner ||
      selectedField?.permissions?.includes('MANAGE') ||
      selectedField?.permissions?.includes('WRITE_LOGS')
  );
  const canManagePlans = Boolean(isOwner || selectedField?.permissions?.includes('MANAGE'));

  useEffect(() => {
    return () => {
      if (cropPreview) {
        URL.revokeObjectURL(cropPreview);
      }
    };
  }, [cropPreview]);

  const loadDiagnostics = useCallback(async () => {
    if (!selectedField) {
      setModelAvailability(null);
      setImagesList([]);
      setIrrigationPlans([]);
      return;
    }

    const seq = ++requestSeqRef.current;
    setLoading(true);
    setError(null);

    try {
      const [availResp, imgsResp, plansResp] = await Promise.all([
        monitoringService.diseaseAvailability(selectedField.farmId, selectedField.fieldId),
        monitoringService.listImages(selectedField.farmId, selectedField.fieldId, null, PAGE_SIZE),
        monitoringService.irrigationPlans(selectedField.farmId, selectedField.fieldId, null, PAGE_SIZE),
      ]);
      if (seq !== requestSeqRef.current) return;

      setModelAvailability(availResp.data || null);
      setImagesList(imgsResp.data?.items || []);
      setImagesNextCursor(imgsResp.data?.nextCursor || null);
      setImagesHasNext(Boolean(imgsResp.data?.hasNext));

      setIrrigationPlans(plansResp.data?.items || []);
      setPlansNextCursor(plansResp.data?.nextCursor || null);
      setPlansHasNext(Boolean(plansResp.data?.hasNext));
    } catch (err: unknown) {
      if (seq !== requestSeqRef.current) return;
      setError(getApiErrorMessage(err, t('monitoringPages.errorTitle')));
    } finally {
      if (seq === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, [selectedField, t]);

  useEffect(() => {
    setModelAvailability(null);
    setImagesList([]);
    setImagesNextCursor(null);
    setImagesHasNext(false);
    setIrrigationPlans([]);
    setPlansNextCursor(null);
    setPlansHasNext(false);
    setError(null);
    setOpMessage('');
    setCropFile(null);
    setCropPreview('');
    loadDiagnostics();
  }, [loadDiagnostics]);

  const handleLoadMoreImages = async () => {
    if (!selectedField || !imagesNextCursor) return;
    setOpBusy(true);
    try {
      const resp = await monitoringService.listImages(
        selectedField.farmId,
        selectedField.fieldId,
        imagesNextCursor,
        PAGE_SIZE
      );
      setImagesList((prev) => [...prev, ...(resp.data?.items || [])]);
      setImagesNextCursor(resp.data?.nextCursor || null);
      setImagesHasNext(Boolean(resp.data?.hasNext));
    } catch (err: unknown) {
      setOpMessage(getApiErrorMessage(err, t('monitoringPages.errorTitle')));
    } finally {
      setOpBusy(false);
    }
  };

  const handleLoadMorePlans = async () => {
    if (!selectedField || !plansNextCursor) return;
    setOpBusy(true);
    try {
      const resp = await monitoringService.irrigationPlans(
        selectedField.farmId,
        selectedField.fieldId,
        plansNextCursor,
        PAGE_SIZE
      );
      setIrrigationPlans((prev) => [...prev, ...(resp.data?.items || [])]);
      setPlansNextCursor(resp.data?.nextCursor || null);
      setPlansHasNext(Boolean(resp.data?.hasNext));
    } catch (err: unknown) {
      setOpMessage(getApiErrorMessage(err, t('monitoringPages.errorTitle')));
    } finally {
      setOpBusy(false);
    }
  };

  const handleUploadCropImage = async () => {
    if (!cropFile || !selectedField || !canWriteField) return;
    setOpBusy(true);
    setOpMessage('');
    try {
      const attemptKey = `diag_leaf_${Date.now()}_${cropFile.size}`;
      const uploaded = await monitoringService.uploadImage(
        selectedField.farmId,
        selectedField.fieldId,
        cropFile,
        {
          category: 'LEAF',
          destination: 'Disease Detection',
          idempotencyKey: `${attemptKey}_img`,
        }
      );
      const imgId = String(uploaded.data?.imageId || uploaded.data?.id || '');
      if (imgId) {
        const result = await monitoringService.analyzeDisease(
          selectedField.farmId,
          selectedField.fieldId,
          imgId,
          `${attemptKey}_dis`
        );
        const status = String(result.data?.status || 'UNKNOWN');
        setOpMessage(
          status === 'MODEL_UNAVAILABLE'
            ? 'Crop image uploaded. Disease detection is MODEL_UNAVAILABLE.'
            : `Analysis status: ${status}`
        );
      }
      setCropFile(null);
      setCropPreview('');
      await loadDiagnostics();
    } catch (err: unknown) {
      setOpMessage(getApiErrorMessage(err, 'Image processing failed'));
    } finally {
      setOpBusy(false);
    }
  };

  const handleManualTelemetry = async () => {
    if (!manualTelemetryValue || !selectedField || !canWriteField) return;
    const num = Number(manualTelemetryValue);
    if (Number.isNaN(num)) {
      setOpMessage('Please enter a valid numeric value.');
      return;
    }
    const def = extractTelemetry8Parameters([]).find((p) => p.key === manualMeasurementType);
    const rawUnit = def?.unit || '%';
    const apiUnit = rawUnit === '°C' ? 'C' : rawUnit;
    setOpBusy(true);
    setOpMessage('');
    try {
      await monitoringService.submitTelemetry(selectedField.farmId, selectedField.fieldId, {
        measurementType: manualMeasurementType,
        value: num,
        unit: apiUnit,
        observedAt: new Date().toISOString(),
        source: 'MANUAL',
      });
      setManualTelemetryValue('');
      setOpMessage(`Recorded ${manualMeasurementType}: ${num} ${rawUnit}`);
      await loadDiagnostics();
    } catch (err: unknown) {
      setOpMessage(getApiErrorMessage(err, 'Failed to record telemetry'));
    } finally {
      setOpBusy(false);
    }
  };

  const runPlanMutation = async (action: () => Promise<unknown>, successMsg: string) => {
    setOpBusy(true);
    setOpMessage('');
    try {
      await action();
      setOpMessage(successMsg);
      await loadDiagnostics();
    } catch (err: unknown) {
      setOpMessage(getApiErrorMessage(err, 'Irrigation operation failed'));
    } finally {
      setOpBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <FieldScopeHeader
        icon="tune"
        title={t('diagnosticsOps.title')}
        subtitle={t('diagnosticsOps.subtitle')}
        isOwner={isOwner}
        farmName={activeFarm?.name}
        fields={fields}
        selectedField={selectedField}
        onSelectField={selectField}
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

      {loadingFields || loading ? (
        <div className="space-y-4" aria-busy="true">
          <LoadingSkeleton className="h-20 rounded-2xl" />
          <LoadingSkeleton className="h-44 rounded-2xl" />
          <LoadingSkeleton className="h-44 rounded-2xl" />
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
            onClick={loadDiagnostics}
            className="h-9 px-4 rounded-xl bg-primary text-on-primary text-xs font-bold cursor-pointer"
          >
            {t('monitoringPages.retry')}
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {opMessage && (
            <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs font-semibold text-primary">
              {opMessage}
            </div>
          )}

          {!canWriteField && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 font-medium">
              {t('diagnosticsOps.readOnlyHint')}
            </div>
          )}

          {/* 1. Disease Inference Model Availability */}
          <section className="p-4 rounded-2xl bg-surface-container-lowest border border-outline-variant/30 shadow-sm flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2.5">
              <span className="material-symbols-outlined text-[20px] text-primary">biotech</span>
              <div>
                <p className="font-bold text-on-surface">{t('diagnosticsOps.modelStatusTitle')}</p>
                <p className="text-on-surface-variant text-[11px]">
                  {String(modelAvailability?.message || 'Production fail-closed')}
                </p>
              </div>
            </div>
            <StatusBadge
              status={
                modelAvailability?.available
                  ? 'AVAILABLE'
                  : String(modelAvailability?.status || 'MODEL_UNAVAILABLE')
              }
            />
          </section>

          {/* 2. Crop Foliar Inspection & Uploaded Images */}
          <section className="p-5 rounded-2xl bg-surface-container-lowest border border-outline-variant/30 shadow-sm space-y-4">
            <h2 className="font-bold text-sm text-on-surface flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px] text-primary">photo_camera</span>
              <span>{t('diagnosticsOps.scanTitle')}</span>
            </h2>

            {canWriteField && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    aria-label={t('diagnosticsOps.uploadPrompt')}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => {
                      const candidate = e.target.files?.[0] || null;
                      if (!candidate) {
                        setCropFile(null);
                        setCropPreview('');
                        return;
                      }
                      const validationMsg = validateCropImageFile(candidate);
                      if (validationMsg) {
                        setOpMessage(validationMsg);
                        setCropFile(null);
                        setCropPreview('');
                        return;
                      }
                      setCropFile(candidate);
                      setCropPreview(URL.createObjectURL(candidate));
                    }}
                    className="text-xs text-on-surface-variant file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-primary file:text-on-primary hover:file:bg-primary-container cursor-pointer"
                  />
                  <button
                    type="button"
                    disabled={opBusy || !cropFile}
                    onClick={handleUploadCropImage}
                    className="h-9 px-4 rounded-xl bg-primary text-on-primary text-xs font-bold hover:bg-primary-container disabled:opacity-50 cursor-pointer"
                  >
                    {opBusy ? t('diagnosticsOps.analyzing') : t('diagnosticsOps.analyzeBtn')}
                  </button>
                </div>
                {cropPreview && (
                  <img
                    src={cropPreview}
                    alt="Leaf preview"
                    className="w-40 h-28 object-cover rounded-lg border border-outline-variant/40"
                  />
                )}
              </div>
            )}

            <div className="pt-2 border-t border-outline-variant/20 space-y-2">
              <p className="text-xs font-bold text-on-surface-variant">
                {t('diagnosticsOps.imagesTitle')} ({imagesList.length})
              </p>
              {imagesList.length === 0 ? (
                <p className="text-xs text-on-surface-variant">{t('diagnosticsOps.noImages')}</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {imagesList.map((img) => (
                    <div
                      key={String(img.imageId || img.id)}
                      className="px-2.5 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant/30 text-[11px] flex items-center gap-2"
                    >
                      <span className="material-symbols-outlined text-[14px] text-primary">image</span>
                      <span className="font-mono truncate max-w-[160px]">
                        {String(img.originalFilename || img.imageId || img.id)}
                      </span>
                      <StatusBadge status={String(img.processingStatus || 'UPLOADED')} />
                    </div>
                  ))}
                </div>
              )}
              {imagesHasNext && imagesNextCursor && (
                <button
                  type="button"
                  disabled={opBusy}
                  onClick={handleLoadMoreImages}
                  className="text-xs font-bold text-primary hover:underline cursor-pointer"
                >
                  {t('monitoringPages.loadMore')}
                </button>
              )}
            </div>
          </section>

          {/* 3. Manual Sensor Telemetry */}
          {canWriteField && isManualFieldDataUploadEnabled(selectedField?.rawField?.source) && (
            <section className="p-5 rounded-2xl bg-surface-container-lowest border border-outline-variant/30 shadow-sm space-y-3">
              <h2 className="font-bold text-sm text-on-surface flex items-center gap-2">
                <span className="material-symbols-outlined text-[18px] text-primary">edit_note</span>
                <span>{t('diagnosticsOps.telemetryTitle')}</span>
              </h2>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <select
                  aria-label="Measurement type"
                  value={manualMeasurementType}
                  onChange={(e) => setManualMeasurementType(e.target.value)}
                  className="h-9 px-3 rounded-lg bg-surface-container border border-outline-variant/40 font-semibold text-on-surface text-xs"
                >
                  <option value="SOIL_MOISTURE">Soil Moisture (%)</option>
                  <option value="AIR_TEMPERATURE">Air Temperature (°C)</option>
                  <option value="RELATIVE_HUMIDITY">Relative Humidity (%)</option>
                  <option value="SOIL_PH">Soil pH (pH)</option>
                  <option value="NITROGEN">Nitrogen (mg/kg)</option>
                  <option value="PHOSPHORUS">Phosphorus (mg/kg)</option>
                  <option value="POTASSIUM">Potassium (mg/kg)</option>
                  <option value="RAINFALL">Rainfall (mm)</option>
                </select>
                <input
                  type="number"
                  step="0.1"
                  placeholder={t('diagnosticsOps.telemetryValue')}
                  value={manualTelemetryValue}
                  onChange={(e) => setManualTelemetryValue(e.target.value)}
                  className="h-9 px-3 rounded-lg bg-surface-container border border-outline-variant/40 font-semibold text-on-surface text-xs w-48"
                />
                <button
                  type="button"
                  disabled={opBusy || manualTelemetryValue === ''}
                  onClick={handleManualTelemetry}
                  className="h-9 px-4 rounded-xl bg-primary text-on-primary text-xs font-bold hover:bg-primary-container disabled:opacity-50 cursor-pointer"
                >
                  {opBusy ? t('diagnosticsOps.telemetrySubmitting') : t('diagnosticsOps.telemetrySubmit')}
                </button>
              </div>
            </section>
          )}

          {/* 4. Irrigation Plans */}
          <section className="p-5 rounded-2xl bg-surface-container-lowest border border-outline-variant/30 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-bold text-sm text-on-surface flex items-center gap-2">
                <span className="material-symbols-outlined text-[18px] text-primary">water</span>
                <span>
                  {t('diagnosticsOps.irrigationTitle')} ({irrigationPlans.length})
                </span>
              </h2>
              {canManagePlans && (
                <button
                  type="button"
                  disabled={opBusy}
                  onClick={() =>
                    runPlanMutation(
                      () => monitoringService.createIrrigationPlan(selectedField.farmId, selectedField.fieldId),
                      'Irrigation plan created.'
                    )
                  }
                  className="h-9 px-4 rounded-xl bg-secondary text-on-secondary text-xs font-bold hover:bg-secondary-container transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {opBusy ? t('diagnosticsOps.generatingPlan') : t('diagnosticsOps.generatePlan')}
                </button>
              )}
            </div>

            {irrigationPlans.length === 0 ? (
              <p className="text-xs text-on-surface-variant">{t('diagnosticsOps.noPlans')}</p>
            ) : (
              <div className="space-y-2">
                {irrigationPlans.map((plan) => {
                  const planId = String(plan.planId || plan.id);
                  return (
                    <div
                      key={planId}
                      className="p-3 bg-surface-container-low/50 rounded-xl border border-outline-variant/25 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <span className="font-bold text-on-surface">
                          {String(plan.recommendationStatus || plan.status || 'DRAFT')}
                        </span>
                        <span className="mx-2 text-on-surface-variant">•</span>
                        <span className="text-on-surface-variant">
                          {String(plan.rationale || 'Scheduled cycle')}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge status={String(plan.status || 'DRAFT')} />
                        {canManagePlans && plan.status === 'DRAFT' && (
                          <button
                            type="button"
                            disabled={opBusy}
                            onClick={() =>
                              runPlanMutation(
                                () =>
                                  monitoringService.updatePlanStatus(
                                    selectedField.farmId,
                                    selectedField.fieldId,
                                    planId,
                                    'SCHEDULED'
                                  ),
                                'Marked plan scheduled.'
                              )
                            }
                            className="px-2.5 py-1 rounded-lg bg-primary/10 text-primary text-[11px] font-bold cursor-pointer"
                          >
                            {t('diagnosticsOps.schedulePlan')}
                          </button>
                        )}
                        {canManagePlans && plan.status === 'SCHEDULED' && (
                          <button
                            type="button"
                            disabled={opBusy}
                            onClick={() =>
                              runPlanMutation(
                                () =>
                                  monitoringService.updatePlanStatus(
                                    selectedField.farmId,
                                    selectedField.fieldId,
                                    planId,
                                    'COMPLETED'
                                  ),
                                'Marked plan completed.'
                              )
                            }
                            className="px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 text-[11px] font-bold cursor-pointer"
                          >
                            {t('diagnosticsOps.completePlan')}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {plansHasNext && plansNextCursor && (
              <button
                type="button"
                disabled={opBusy}
                onClick={handleLoadMorePlans}
                className="text-xs font-bold text-primary hover:underline cursor-pointer"
              >
                {t('monitoringPages.loadMore')}
              </button>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
