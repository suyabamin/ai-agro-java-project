import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useFarm } from '../context/FarmContext';
import { fieldService } from '../services/fieldService';
import { assignmentService } from '../services/assignmentService';
import { userService } from '../services/userService';
import {
  monitoringService,
  type MonitoringRecord,
} from '../services/monitoringService';
import type { Field } from '../types/field';
import type { FieldAssignment } from '../types/assignment';
import { StatusBadge } from '../components/ui/StatusBadge';
import { LoadingSkeleton } from '../components/ui/LoadingSkeleton';
import { DiseaseDetectionCard, formatDiseaseLabel, parseConfidencePercent } from '../components/monitoring/DiseaseDetectionCard';
import { UnifiedFieldIntelligencePanel } from '../components/monitoring/UnifiedFieldIntelligencePanel';
import { FieldHistoryTabs } from '../components/monitoring/FieldHistoryTabs';
import { FieldHistoryDashboard } from '../components/monitoring/FieldHistoryDashboard';
import {
  buildFieldDecisionRow,
  extractTelemetry8Parameters,
  formatConfidence,
  getMonitoringState,
  type Telemetry8Param,
} from '../utils/farmAiInsights';
import {
  applyTimeoutState,
  getAnalysisOutcomeKind,
  isAnalysisInFlight,
  isAnalysisTerminal,
  shouldAcceptPollResponse,
} from '../utils/analysisPollingState';

export const FieldDetailsPage: React.FC = () => {
  const { fieldId } = useParams<{ fieldId: string }>();
  const navigate = useNavigate();
  const { activeFarm } = useFarm();

  const [field, setField] = useState<Field | null>(null);
  const [farmFields, setFarmFields] = useState<Field[]>([]);
  const historyRefreshKey = 0;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Active assignment & farmer state
  const [activeAssignment, setActiveAssignment] = useState<FieldAssignment | null>(null);
  const [farmerDisplayName, setFarmerDisplayName] = useState<string | null>(null);
  const [loadingAssignment, setLoadingAssignment] = useState(false);

  // Telemetry & AI state
  const [telemetryReadings, setTelemetryReadings] = useState<MonitoringRecord[]>([]);
  const [latestAnalysis, setLatestAnalysis] = useState<MonitoringRecord | null>(null);
  const [latestDiseaseAnalysis, setLatestDiseaseAnalysis] = useState<MonitoringRecord | null>(null);
  const [diseaseAnalyses, setDiseaseAnalyses] = useState<MonitoringRecord[]>([]);
  const [researchBusy, setResearchBusy] = useState(false);
  const [loadingAi, setLoadingAi] = useState(false);
  const [isPolling, setIsPolling] = useState(false);
  const pollTimerRef = useRef<number | null>(null);
  const pollCountRef = useRef<number>(0);
  const pollSessionRef = useRef<number>(0);
  const pollTimedOutRef = useRef<boolean>(false);

  const [modelAvailability, setModelAvailability] = useState<MonitoringRecord | null>(null);

  // 1. Load Field Information
  useEffect(() => {
    if (!activeFarm || !fieldId) return;

    let mounted = true;
    async function loadField() {
      setLoading(true);
      setError(null);
      try {
        const resp = await fieldService.fetchFieldById(activeFarm!.farmId, fieldId!);
        if (mounted) {
          setField(resp.data || null);
        }
      } catch (err: unknown) {
        if (mounted) {
          setError(err instanceof Error ? err.message : 'Failed to load field details');
        }
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    }

    loadField();
    fieldService
      .fetchFields(activeFarm.farmId)
      .then((res) => {
        if (mounted) setFarmFields(res.data || []);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [activeFarm, fieldId]);

  // 2. Load Active Tenure & Farmer Information
  useEffect(() => {
    if (!activeFarm || !fieldId) return;

    let mounted = true;
    async function loadTenure() {
      setLoadingAssignment(true);
      try {
        const asgnResp = await assignmentService.fetchFieldAssignments(activeFarm!.farmId, fieldId!);
        const items = asgnResp.data?.items || [];
        const active = items.find((a) => a.status === 'ACTIVE') || null;

        if (mounted) {
          setActiveAssignment(active);
        }

        if (active) {
          if (active.farmerName && active.farmerName.trim().length > 0) {
            if (mounted) setFarmerDisplayName(active.farmerName);
          } else if (active.farmerUid) {
            try {
              const userResp = await userService.getPublicProfile(active.farmerUid);
              if (mounted && userResp.data?.fullName) {
                setFarmerDisplayName(userResp.data.fullName);
              } else if (mounted) {
                setFarmerDisplayName('Assigned Farmer');
              }
            } catch {
              if (mounted) setFarmerDisplayName('Assigned Farmer');
            }
          }
        } else {
          if (mounted) setFarmerDisplayName(null);
        }
      } catch {
        if (mounted) {
          setActiveAssignment(null);
          setFarmerDisplayName(null);
        }
      } finally {
        if (mounted) setLoadingAssignment(false);
      }
    }

    loadTenure();
    return () => {
      mounted = false;
    };
  }, [activeFarm, fieldId]);

  // 3. Load Telemetry, Latest Analysis & Diagnostic History
  const loadMonitoringData = useCallback(async () => {
    if (!activeFarm || !fieldId) return;

    setLoadingAi(true);
    try {
      const [telemetryResp, agriResp, diseaseResp, availabilityResp] =
        await Promise.all([
          monitoringService.telemetry(activeFarm.farmId, fieldId).catch(() => ({ data: [] })),
          monitoringService
            .listAgriculturalAnalyses(activeFarm.farmId, fieldId, null, 1)
            .catch(() => ({ data: { items: [], nextCursor: null, hasNext: false, pageSize: 1 } })),
          monitoringService
            .analyses(activeFarm.farmId, fieldId, null, 10)
            .catch(() => ({ data: { items: [], nextCursor: null, hasNext: false, pageSize: 10 } })),
          monitoringService
            .diseaseAvailability(activeFarm.farmId, fieldId)
            .catch(() => ({ data: null })),
        ]);

      setTelemetryReadings(telemetryResp.data || []);

      const analysesList = agriResp.data?.items || [];
      if (analysesList.length > 0) {
        setLatestAnalysis(analysesList[0]);
      } else {
        setLatestAnalysis(null);
      }

      const diseaseList = diseaseResp.data?.items || [];
      setDiseaseAnalyses(diseaseList);
      setLatestDiseaseAnalysis(diseaseList.length > 0 ? diseaseList[0] : null);

      setModelAvailability(availabilityResp.data || null);
    } catch (err: unknown) {
      console.warn('Could not load telemetry/analyses for field:', err);
    } finally {
      setLoadingAi(false);
    }
  }, [activeFarm, fieldId]);

  useEffect(() => {
    loadMonitoringData();
  }, [loadMonitoringData]);

  // 4. In-Flight AI Lifecycle Auto-Polling (2.5s, max 5 min, backoff after 50 s)
  useEffect(() => {
    if (!latestAnalysis || !activeFarm || !fieldId) return;

    const isInFlight = isAnalysisInFlight(latestAnalysis);
    let cancelled = false;

    if (isInFlight) {
      pollTimedOutRef.current = false;
      const sessionId = ++pollSessionRef.current;
      setIsPolling(true);
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
      pollCountRef.current = 0;

      // Poll at 2.5 s for the first 20 ticks (~50 s), then back off to 5 s.
      // Hard-stop after 120 ticks at 5 s each (10 min total worst case).
      const MAX_FAST_TICKS = 20;
      const MAX_TOTAL_TICKS = 120;

      const scheduleTick = (intervalMs: number) => {
        pollTimerRef.current = window.setInterval(async () => {
          if (cancelled || pollTimedOutRef.current) return;
          pollCountRef.current += 1;

          // Switch to slow interval after fast phase
          if (pollCountRef.current === MAX_FAST_TICKS && pollTimerRef.current !== null) {
            clearInterval(pollTimerRef.current);
            pollTimerRef.current = null;
            scheduleTick(5000);
            return;
          }

          // Hard limit: mark TIMEOUT after max ticks
          if (pollCountRef.current > MAX_TOTAL_TICKS) {
            cancelled = true;
            pollTimedOutRef.current = true;
            if (pollTimerRef.current) {
              clearInterval(pollTimerRef.current);
              pollTimerRef.current = null;
            }
            setIsPolling(false);
            setLatestAnalysis(applyTimeoutState);
            return;
          }

          try {
            const resp = await monitoringService.listAgriculturalAnalyses(
              activeFarm.farmId,
              fieldId,
              null,
              1
            );
            if (!shouldAcceptPollResponse(cancelled, pollTimedOutRef.current, sessionId, pollSessionRef.current)) {
              return;
            }
            const newest = resp.data?.items?.[0];
            if (newest) {
              setLatestAnalysis(newest);
              if (isAnalysisTerminal(newest)) {
                cancelled = true;
                if (pollTimerRef.current) {
                  clearInterval(pollTimerRef.current);
                  pollTimerRef.current = null;
                }
                setIsPolling(false);
                // Refresh full monitoring list once terminal state reached
                loadMonitoringData();
              }
            }
          } catch {
            // Keep polling silently or let interval retry
          }
        }, intervalMs);
      };

      scheduleTick(2500);
    } else {
      setIsPolling(false);
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    }

    return () => {
      cancelled = true;
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, [latestAnalysis, activeFarm, fieldId, loadMonitoringData]);

  // Derive Data Models
  const decisionModel = field ? buildFieldDecisionRow(field, latestAnalysis || undefined) : null;
  const analysisOutcome = getAnalysisOutcomeKind(latestAnalysis);
  const telemetry8Params = extractTelemetry8Parameters(telemetryReadings);
  const monitoringState = getMonitoringState(
    telemetryReadings,
    latestAnalysis?.createdAt ? String(latestAnalysis.createdAt) : null
  );

  // Confidence calculations
  const waterNeedConf =
    latestAnalysis?.waterNeedConfidence ??
    latestAnalysis?.confidence ??
    (latestAnalysis?.confidences as Record<string, unknown> | undefined)?.waterNeed;
  const fieldStatusConf =
    latestAnalysis?.fieldStatusConfidence ??
    latestAnalysis?.confidence ??
    (latestAnalysis?.confidences as Record<string, unknown> | undefined)?.fieldStatus;
  const cropConf =
    latestAnalysis?.cropConfidence ??
    latestAnalysis?.confidence ??
    (latestAnalysis?.confidences as Record<string, unknown> | undefined)?.recommendedCrop;

  if (!activeFarm) {
    return (
      <div className="p-8 text-center bg-surface-container-lowest rounded-2xl border border-outline-variant/30 max-w-xl mx-auto my-12 shadow-sm">
        <span className="material-symbols-outlined text-[48px] text-primary mb-3">warehouse</span>
        <h2 className="text-xl font-bold text-on-surface">No Farm Selected</h2>
        <p className="text-sm text-on-surface-variant mt-1 mb-6">
          Please select an active farm holding to inspect agricultural intelligence.
        </p>
        <Link
          to="/dashboard/farms"
          className="px-5 py-2.5 bg-primary text-on-primary rounded-xl text-xs font-bold shadow hover:bg-primary-container transition-colors"
        >
          Go to My Farms
        </Link>
      </div>
    );
  }

  if (loading) {
    return <LoadingSkeleton type="dashboard" />;
  }

  if (error || !field) {
    return (
      <div className="p-8 text-center bg-surface-container-lowest rounded-2xl border border-outline-variant/30 max-w-xl mx-auto my-12 shadow-sm">
        <span className="material-symbols-outlined text-[48px] text-error mb-3">error</span>
        <h2 className="text-xl font-bold text-on-surface">Field Zone Not Found</h2>
        <p className="text-sm text-on-surface-variant mt-1 mb-6">
          {error || 'The requested field zone was not located under the active farm holding.'}
        </p>
        <Link
          to="/dashboard/fields"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-on-primary text-xs font-bold shadow hover:bg-primary-container transition-colors"
        >
          <span className="material-symbols-outlined text-[18px]">arrow_back</span>
          <span>Return to Field List</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-[1600px] mx-auto pb-16">
      {/* 1. BREADCRUMBS & TOP BAR */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs font-semibold text-on-surface-variant">
          <Link to="/dashboard" className="hover:text-primary transition-colors">
            Dashboard
          </Link>
          <span>/</span>
          <Link to="/dashboard/fields" className="hover:text-primary transition-colors">
            Field Zones
          </Link>
          <span>/</span>
          <span className="text-on-surface font-bold truncate max-w-[200px] sm:max-w-xs">{field.name}</span>
        </nav>

        <div className="flex items-center gap-2.5">
          {/* Monitoring State Pill */}
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold tracking-wide border ${
              monitoringState === 'LIVE'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                : monitoringState === 'STALE'
                ? 'bg-amber-50 text-amber-800 border-amber-300'
                : 'bg-surface-container text-on-surface-variant border-outline-variant/40'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                monitoringState === 'LIVE'
                  ? 'bg-emerald-500 animate-pulse'
                  : monitoringState === 'STALE'
                  ? 'bg-amber-500'
                  : 'bg-neutral-400'
              }`}
            />
            <span>{monitoringState === 'LIVE' ? 'LIVE TELEMETRY' : monitoringState === 'STALE' ? 'STALE (>24H)' : 'NO TELEMETRY'}</span>
          </span>

          <StatusBadge status={field.status} />

          <button
            onClick={() => loadMonitoringData()}
            disabled={loadingAi}
            title="Refresh Telemetry and AI Decisions"
            className="h-8 px-3 rounded-lg border border-outline-variant/40 hover:bg-surface-container text-on-surface text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-50"
          >
            <span className={`material-symbols-outlined text-[16px] ${loadingAi ? 'animate-spin' : ''}`}>
              refresh
            </span>
            <span className="hidden sm:inline">Refresh</span>
          </button>

          <Link
            to={`/dashboard/fields/${field.fieldId}/edit`}
            className="h-8 px-3 rounded-lg bg-surface-container-low hover:bg-surface-container text-on-surface text-xs font-semibold flex items-center gap-1.5 transition-colors border border-outline-variant/30"
          >
            <span className="material-symbols-outlined text-[15px]">edit</span>
            <span>Edit Zone</span>
          </Link>
        </div>
      </div>

      {/* 2. FIELD ZONE HEADER & TENURE HERO (2 COLUMNS ON DESKTOP) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Cols: Field Overview Hero */}
        <div className="lg:col-span-2 bg-surface-container-lowest rounded-2xl p-6 sm:p-7 shadow-sm border border-outline-variant/30 relative overflow-hidden flex flex-col justify-between">
          <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-primary via-secondary to-tertiary-fixed-dim" />

          <div>
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <span className="px-2.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-container text-xs font-semibold">
                {activeFarm.name}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-surface-container-high text-on-surface-variant text-xs font-semibold">
                Sector Zone
              </span>
              <span className="text-xs text-on-surface-variant font-mono truncate max-w-[260px]">
                {field.fieldId}
              </span>
            </div>

            <div className="flex flex-wrap items-baseline gap-3">
              <h1 className="text-2xl sm:text-3xl font-bold text-on-surface tracking-tight">
                {field.name}
              </h1>
              <span className="px-3 py-1 rounded-xl bg-primary/10 text-primary font-bold text-xs uppercase tracking-wide border border-primary/20">
                {field.cropType}
              </span>
            </div>

            <p className="text-xs sm:text-sm text-on-surface-variant mt-2 max-w-2xl leading-relaxed">
              {field.notes || 'Precision monitored agricultural field sector with telemetry probes and agronomic decision modeling.'}
            </p>
          </div>

          {/* Quick Metrics Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6 pt-5 border-t border-outline-variant/20 text-xs">
            <div className="bg-surface-container-low/60 p-3 rounded-xl border border-outline-variant/20">
              <span className="text-[10px] text-on-surface-variant uppercase font-bold tracking-wider">Acreage</span>
              <div className="font-bold text-sm sm:text-base text-on-surface mt-0.5">
                {field.areaHectares} <span className="text-xs font-semibold text-on-surface-variant">ha</span>
              </div>
            </div>

            <div className="bg-surface-container-low/60 p-3 rounded-xl border border-outline-variant/20">
              <span className="text-[10px] text-on-surface-variant uppercase font-bold tracking-wider">Soil Profile</span>
              <div className="font-bold text-sm sm:text-base text-on-surface mt-0.5 truncate">
                {field.soilType || 'Loamy Clay'}
              </div>
            </div>

            <div className="bg-surface-container-low/60 p-3 rounded-xl border border-outline-variant/20">
              <span className="text-[10px] text-on-surface-variant uppercase font-bold tracking-wider">Irrigation Mode</span>
              <div className="font-bold text-sm sm:text-base text-on-surface mt-0.5 truncate">
                {field.irrigationType || 'Drip'}
              </div>
            </div>

            <div className="bg-surface-container-low/60 p-3 rounded-xl border border-outline-variant/20">
              <span className="text-[10px] text-on-surface-variant uppercase font-bold tracking-wider">Probes Online</span>
              <div className="font-bold text-sm sm:text-base text-emerald-700 mt-0.5 flex items-center gap-1">
                <span className="material-symbols-outlined text-[16px]">sensors</span>
                <span>{telemetryReadings.length} readings</span>
              </div>
            </div>
          </div>
        </div>

        {/* Right 1 Col: Active Tenure Card */}
        <div className="bg-surface-container-lowest rounded-2xl p-6 shadow-sm border border-outline-variant/30 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold text-primary flex items-center gap-1.5">
                <span className="material-symbols-outlined text-[16px]">badge</span>
                <span>Active Tenure</span>
              </span>
              {activeAssignment && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" />
                  <span>ACTIVE</span>
                </span>
              )}
            </div>

            {loadingAssignment ? (
              <div className="py-6 text-center text-xs text-on-surface-variant animate-pulse">
                Loading tenure profile...
              </div>
            ) : activeAssignment ? (
              <div className="space-y-3">
                <div className="flex items-center gap-3 p-3 rounded-xl bg-surface-container-low border border-outline-variant/20">
                  <div className="w-10 h-10 rounded-full bg-primary/15 text-primary flex items-center justify-center font-bold text-sm shrink-0">
                    <span className="material-symbols-outlined text-[22px]">person</span>
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-semibold text-on-surface-variant">Assigned Farmer</span>
                    <h3 className="font-bold text-sm text-on-surface truncate">
                      {farmerDisplayName || 'Assigned Farmer'}
                    </h3>
                  </div>
                </div>

                <div className="space-y-1.5 text-xs text-on-surface-variant pt-1">
                  <div className="flex justify-between items-center py-1 border-b border-outline-variant/20">
                    <span className="text-on-surface-variant font-medium">Holding Farm:</span>
                    <span className="font-bold text-on-surface truncate max-w-[150px]">{activeFarm.name}</span>
                  </div>
                  <div className="flex justify-between items-center py-1 border-b border-outline-variant/20">
                    <span className="text-on-surface-variant font-medium">Assigned On:</span>
                    <span className="font-semibold text-on-surface">
                      {activeAssignment.assignedAt
                        ? new Date(activeAssignment.assignedAt).toLocaleDateString()
                        : 'Active'}
                    </span>
                  </div>
                  <div className="flex justify-between items-center py-1">
                    <span className="text-on-surface-variant font-medium">Assignment ID:</span>
                    <span className="font-mono text-[11px] text-on-surface truncate max-w-[130px]">
                      {activeAssignment.assignmentId}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="py-4 text-center">
                <div className="w-12 h-12 rounded-full bg-amber-50 text-amber-600 mx-auto flex items-center justify-center mb-2 border border-amber-200">
                  <span className="material-symbols-outlined text-[24px]">person_off</span>
                </div>
                <h4 className="font-bold text-xs text-on-surface">No Active Farmer Assigned</h4>
                <p className="text-[11px] text-on-surface-variant mt-1 mb-3">
                  This field sector currently has no active tenure manager assigned.
                </p>
                <Link
                  to="/dashboard/assignments/new"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-on-primary text-xs font-bold hover:bg-primary-container transition-colors shadow-sm"
                >
                  <span className="material-symbols-outlined text-[15px]">person_add</span>
                  <span>Assign Farmer</span>
                </Link>
              </div>
            )}
          </div>

          {activeAssignment && (
            <div className="mt-4 pt-3 border-t border-outline-variant/20 flex justify-end">
              <Link
                to="/dashboard/assignments"
                className="text-xs font-bold text-primary hover:underline inline-flex items-center gap-1"
              >
                <span>Manage Assignments</span>
                <span className="material-symbols-outlined text-[14px]">chevron_right</span>
              </Link>
            </div>
          )}
        </div>
      </div>

      {/* 3. IN-FLIGHT AUTO-POLLING NOTIFICATION BANNER */}
      {isPolling && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs font-semibold flex items-center justify-between gap-3 shadow-sm animate-pulse">
          <div className="flex items-center gap-2.5">
            <span className="material-symbols-outlined text-[20px] text-amber-600 animate-spin">
              progress_activity
            </span>
            <span>
              Agricultural AI analysis is processing in real-time. Live auto-polling every 2.5 seconds...
            </span>
          </div>
          <span className="text-[11px] font-semibold tracking-wider px-2 py-0.5 rounded bg-amber-200 text-amber-900">
            PROCESSING
          </span>
        </div>
      )}

      {/* 3B. DEDICATED ANALYSIS POLLING TIMEOUT CARD */}
      {!isPolling && analysisOutcome === 'TIMEOUT' && (
        <div
          role="alert"
          data-testid="analysis-timeout-card"
          className="p-4 rounded-xl bg-orange-50 border border-orange-300 text-orange-950 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm"
        >
          <div className="flex items-start gap-2.5">
            <span className="material-symbols-outlined text-[20px] text-orange-600 mt-0.5">
              hourglass_disabled
            </span>
            <div className="space-y-1">
              <div className="font-bold flex items-center gap-2">
                <span>Analysis Status Polling Timed Out</span>
                <span className="text-[10px] font-semibold tracking-wider px-2 py-0.5 rounded bg-orange-200 text-orange-900">
                  TIMEOUT
                </span>
              </div>
              <p className="text-orange-900/90 leading-relaxed">
                Live status polling stopped after reaching the maximum wait limit. The analysis job on the
                server has not been marked failed or completed and may still finish in the background.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={loadingAi}
            onClick={() => {
              pollTimedOutRef.current = false;
              loadMonitoringData();
            }}
            className="shrink-0 px-3.5 py-2 rounded-lg bg-orange-600 text-white font-bold text-xs hover:bg-orange-700 disabled:opacity-50 transition-colors inline-flex items-center gap-1.5 shadow-sm"
          >
            <span className="material-symbols-outlined text-[15px]">refresh</span>
            <span>Check Status</span>
          </button>
        </div>
      )}

      {/* 3C. DISTINCT BACKEND / AI FAILURE CARD */}
      {!isPolling && (analysisOutcome === 'BACKEND_FAILURE' || analysisOutcome === 'AI_FAILURE') && (
        <div
          role="alert"
          data-testid="analysis-failure-card"
          className="p-4 rounded-xl bg-red-50 border border-red-300 text-red-950 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm"
        >
          <div className="flex items-start gap-2.5">
            <span className="material-symbols-outlined text-[20px] text-red-600 mt-0.5">error</span>
            <div className="space-y-1">
              <div className="font-bold flex items-center gap-2">
                <span>
                  {analysisOutcome === 'AI_FAILURE'
                    ? 'AI Model Inference Failed'
                    : 'Backend Analysis Request Failed'}
                </span>
                <span className="text-[10px] font-semibold tracking-wider px-2 py-0.5 rounded bg-red-200 text-red-900">
                  {analysisOutcome === 'AI_FAILURE' ? 'AI FAILURE' : 'BACKEND FAILURE'}
                </span>
              </div>
              <p className="text-red-900/90">
                {String(
                  latestAnalysis?.errorMessage ||
                    (analysisOutcome === 'AI_FAILURE'
                      ? 'The AI inference service could not complete this evaluation.'
                      : 'The backend service encountered an error while processing this analysis.')
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={loadingAi}
            onClick={() => loadMonitoringData()}
            className="shrink-0 px-3.5 py-2 rounded-lg bg-red-600 text-white font-bold text-xs hover:bg-red-700 disabled:opacity-50 transition-colors inline-flex items-center gap-1.5 shadow-sm"
          >
            <span className="material-symbols-outlined text-[15px]">refresh</span>
            <span>Refresh</span>
          </button>
        </div>
      )}

      {/* 4. FIELD AI DECISION CARDS (4 PREMIUM GRAPHICAL CARDS) */}
      <section aria-labelledby="ai-decisions-heading" className="space-y-3" id="ai-decision">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[20px] text-primary">psychology</span>
            <h2 id="ai-decisions-heading" className="text-lg font-bold text-on-surface">
              Field AI Decisions & Recommendations
            </h2>
          </div>
          {latestAnalysis && (
            <span className="text-xs text-on-surface-variant font-medium">
              Evaluated {decisionModel?.formattedDate || 'Recently'}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Card 1: Water Need */}
          <div className="bg-surface-container-lowest rounded-2xl p-5 border border-outline-variant/30 shadow-sm relative overflow-hidden flex flex-col justify-between hover:shadow-md transition-shadow">
            <div className="flex items-center justify-between mb-3">
              <span className="text-[11px] font-semibold text-on-surface-variant">
                Water Need
              </span>
              <div className="w-8 h-8 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center border border-blue-200">
                <span className="material-symbols-outlined text-[18px]">water_drop</span>
              </div>
            </div>

            <div className="my-2">
              <div className="text-2xl font-bold tabular-nums text-on-surface tracking-tight">
                {decisionModel?.waterNeed || (decisionModel?.status === 'UNEVALUATED' ? 'Unevaluated' : '—')}
              </div>
              <div className="flex items-center gap-2 mt-1">
                <span className="text-xs font-semibold text-on-surface-variant">Confidence:</span>
                <span className="text-xs font-bold text-blue-700">
                  {formatConfidence(waterNeedConf)}
                </span>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-outline-variant/20 flex items-center justify-between">
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                  decisionModel?.waterNeedBadge === 'urgent'
                    ? 'bg-red-50 text-red-700 border-red-300'
                    : decisionModel?.waterNeedBadge === 'high'
                    ? 'bg-amber-50 text-amber-700 border-amber-300'
                    : decisionModel?.waterNeedBadge === 'moderate'
                    ? 'bg-blue-50 text-blue-700 border-blue-300'
                    : decisionModel?.waterNeedBadge === 'low'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                    : 'bg-surface-container text-on-surface-variant border-outline-variant/40'
                }`}
              >
                {decisionModel?.waterNeed || 'NO EVALUATION'}
              </span>
              <span className="text-[10px] text-on-surface-variant font-mono">Baseline Model</span>
            </div>
          </div>

          {/* Card 2: Field Status */}
          <div className="bg-surface-container-lowest rounded-2xl p-5 border border-outline-variant/30 shadow-sm relative overflow-hidden flex flex-col justify-between hover:shadow-md transition-shadow">
            <div className="flex items-center justify-between mb-3">
              <span className="text-[11px] font-semibold text-on-surface-variant">
                Field Status
              </span>
              <div className="w-8 h-8 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center border border-emerald-200">
                <span className="material-symbols-outlined text-[18px]">vital_signs</span>
              </div>
            </div>

            <div className="my-2">
              <div className="text-2xl font-bold tabular-nums text-on-surface tracking-tight">
                {decisionModel?.fieldStatus || (decisionModel?.status === 'UNEVALUATED' ? 'Unevaluated' : '—')}
              </div>
              <div className="flex items-center gap-2 mt-1">
                <span className="text-xs font-semibold text-on-surface-variant">Confidence:</span>
                <span className="text-xs font-bold text-emerald-700">
                  {formatConfidence(fieldStatusConf)}
                </span>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-outline-variant/20 flex items-center justify-between">
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                  decisionModel?.fieldStatusBadge === 'critical'
                    ? 'bg-red-50 text-red-700 border-red-300'
                    : decisionModel?.fieldStatusBadge === 'attention'
                    ? 'bg-amber-50 text-amber-700 border-amber-300'
                    : decisionModel?.fieldStatusBadge === 'healthy'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                    : 'bg-surface-container text-on-surface-variant border-outline-variant/40'
                }`}
              >
                {decisionModel?.fieldStatus || 'NO STATUS'}
              </span>
              <span className="text-[10px] text-on-surface-variant font-mono">Multi-Class Classifier</span>
            </div>
          </div>

          {/* Card 3: Optimal Crop Recommendation */}
          <div className="bg-surface-container-lowest rounded-2xl p-5 border border-outline-variant/30 shadow-sm relative overflow-hidden flex flex-col justify-between hover:shadow-md transition-shadow">
            <div className="flex items-center justify-between mb-3">
              <span className="text-[11px] font-semibold text-on-surface-variant">
                Optimal Crop
              </span>
              <div className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center border border-primary/20">
                <span className="material-symbols-outlined text-[18px]">agriculture</span>
              </div>
            </div>

            <div className="my-2">
              <div className="text-2xl font-bold tabular-nums text-primary capitalize tracking-tight truncate">
                {decisionModel?.recommendedCrop || (decisionModel?.status === 'UNEVALUATED' ? 'Unevaluated' : '—')}
              </div>
              <div className="flex items-center gap-2 mt-1">
                <span className="text-xs font-semibold text-on-surface-variant">Confidence:</span>
                <span className="text-xs font-bold text-primary">
                  {formatConfidence(cropConf)}
                </span>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-outline-variant/20 flex items-center justify-between">
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-primary-fixed/40 text-primary border border-primary/20">
                {decisionModel?.recommendedCrop ? 'AI RECOMMENDED' : 'NO EVALUATION'}
              </span>
              <span className="text-[10px] text-on-surface-variant font-mono">22-Class Agronomic</span>
            </div>
          </div>

          {/* Card 4: Disease Diagnostic (Persisted TFLite Result / Fail-Closed) */}
          <div className="bg-surface-container-lowest rounded-2xl p-5 border border-outline-variant/30 shadow-sm relative overflow-hidden flex flex-col justify-between hover:shadow-md transition-shadow">
            <div className="flex items-center justify-between mb-3">
              <span className="text-[11px] font-semibold text-on-surface-variant">
                Disease Diagnostic
              </span>
              <div className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center border border-primary/20">
                <span className="material-symbols-outlined text-[18px]">health_and_safety</span>
              </div>
            </div>

            {(() => {
              const dStatus = String(latestDiseaseAnalysis?.status || '').toUpperCase();
              const dName = latestDiseaseAnalysis?.diseaseName || latestDiseaseAnalysis?.predictedClass;
              const dConf = parseConfidencePercent(latestDiseaseAnalysis);
              const dHealthy = typeof latestDiseaseAnalysis?.isHealthy === 'boolean' ? latestDiseaseAnalysis.isHealthy : null;
              return (
                <>
                  <div className="my-2">
                    <div className="text-base font-bold text-on-surface tracking-tight truncate">
                      {dStatus === 'COMPLETED' && dName
                        ? formatDiseaseLabel(String(dName))
                        : dStatus || String(modelAvailability?.status || 'NO SCAN YET')}
                    </div>
                    <p className="text-[11px] text-on-surface-variant mt-1 leading-snug">
                      {dStatus === 'COMPLETED' && dConf !== null
                        ? `${dHealthy === true ? 'Healthy' : dHealthy === false ? 'Disease Detected' : 'Result'} • ${dConf.toFixed(1)}% confidence`
                        : dStatus === 'FAILED' || dStatus === 'MODEL_UNAVAILABLE'
                          ? String(latestDiseaseAnalysis?.errorMessage || 'Disease inference unavailable.')
                          : 'Upload a crop leaf image to run TFLite disease detection.'}
                    </p>
                  </div>

                  <div className="mt-4 pt-3 border-t border-outline-variant/20 flex items-center justify-between">
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-surface-container text-on-surface border border-outline-variant/30">
                      {dStatus === 'COMPLETED'
                        ? dHealthy === true ? 'HEALTHY' : 'DISEASE DETECTED'
                        : dStatus || 'AWAITING SCAN'}
                    </span>
                    <span className="text-[10px] text-on-surface-variant font-mono">
                      {latestDiseaseAnalysis?.modelVersion ? String(latestDiseaseAnalysis.modelVersion) : 'TFLite 94-Class'}
                    </span>
                  </div>
                </>
              );
            })()}
          </div>
        </div>

        {/* 5B. LATEST PERSISTED CROP LEAF DISEASE SCAN & HISTORY */}
        <div className="space-y-4">
          <DiseaseDetectionCard
            analysis={latestDiseaseAnalysis}
            researchBusy={researchBusy}
            onTriggerResearch={async (analysisId) => {
              if (!activeFarm || !fieldId) return;
              setResearchBusy(true);
              try {
                await monitoringService.triggerDiseaseResearch(activeFarm.farmId, fieldId, analysisId);
                await loadMonitoringData();
              } finally {
                setResearchBusy(false);
              }
            }}
            title="Latest Persisted Leaf Disease Scan (Shared with Farmer)"
          />
          {diseaseAnalyses.length > 1 && (
            <div className="p-4 rounded-xl bg-surface-container-lowest border border-outline-variant/30 space-y-2">
              <h4 className="text-xs font-semibold text-on-surface">
                Disease Scan History ({diseaseAnalyses.length})
              </h4>
              <div className="divide-y divide-outline-variant/15">
                {diseaseAnalyses.map((item, idx) => {
                  const conf = parseConfidencePercent(item);
                  const dName = item.diseaseName || item.predictedClass;
                  return (
                    <div key={String(item.analysisId || item.id || idx)} className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] text-on-surface-variant">
                          {String(item.analysisId || item.id || '').substring(0, 18)}...
                        </span>
                        <StatusBadge status={String(item.status || 'UNKNOWN')} />
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-semibold text-on-surface">
                          {item.status === 'COMPLETED' && dName
                            ? `${formatDiseaseLabel(String(dName))}${conf !== null ? ` (${conf.toFixed(1)}%)` : ''}`
                            : String(item.errorMessage || item.status)}
                        </span>
                        <span className="text-[11px] text-on-surface-variant">
                          {item.createdAt ? new Date(String(item.createdAt)).toLocaleString() : ''}
                        </span>
                        <Link
                          to={`/dashboard/fields/${encodeURIComponent(field.fieldId)}/disease-detections/${encodeURIComponent(
                            String(item.analysisId || item.id)
                          )}`}
                          className="px-2.5 py-0.5 rounded bg-primary/10 text-primary font-bold text-[11px] no-underline hover:bg-primary/20"
                        >
                          View Details
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* 5. ANALYSIS PROVENANCE METADATA BAR */}
        {latestAnalysis && (
          <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/30 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-1.5">
                <span className="text-on-surface-variant font-semibold">Analysis ID:</span>
                <span className="font-mono text-on-surface font-bold bg-surface-container-lowest px-2 py-0.5 rounded border border-outline-variant/30">
                  {String(latestAnalysis.analysisId || latestAnalysis.id)}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-on-surface-variant font-semibold">Model Pipeline:</span>
                <span className="font-mono text-on-surface font-bold">
                  {String(latestAnalysis.tabularModelVersion || 'tabular-pipeline-v2.0')}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-on-surface-variant font-semibold">Provenance:</span>
                <span className="font-mono text-on-surface">
                  {String(latestAnalysis.labelProvenance || 'rule_derived')}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-on-surface-variant font-semibold">Lifecycle:</span>
              <StatusBadge status={String(latestAnalysis.status || 'COMPLETED')} />
            </div>
          </div>
        )}
      </section>

      {/* 6. FIELD TELEMETRY MATRIX (8 IN-SITU MEASUREMENTS) */}
      <section aria-labelledby="telemetry-matrix-heading" className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[20px] text-primary">sensors</span>
            <h2 id="telemetry-matrix-heading" className="text-lg font-bold text-on-surface">
              Field Telemetry Matrix (8 Core Agronomic Indicators)
            </h2>
          </div>
          <span className="text-xs text-on-surface-variant font-semibold">
            {telemetryReadings.length} In-situ Observations
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
          {telemetry8Params.map((param: Telemetry8Param) => (
            <div
              key={param.key}
              className="bg-surface-container-lowest rounded-xl p-3.5 border border-outline-variant/30 shadow-sm flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[11px] font-semibold text-on-surface-variant">
                    {param.name}
                  </span>
                  <span className="w-5 h-5 rounded-md bg-surface-container-low text-primary font-bold text-[10px] flex items-center justify-center">
                    {param.symbol}
                  </span>
                </div>

                <div className="text-lg font-bold text-on-surface mt-1">
                  {param.value !== null ? (
                    <>
                      <span>{param.value}</span>{' '}
                      <span className="text-[10px] font-semibold text-on-surface-variant">{param.unit}</span>
                    </>
                  ) : (
                    <span className="text-on-surface-variant text-sm font-normal">—</span>
                  )}
                </div>
              </div>

              <div className="mt-3 pt-2 border-t border-outline-variant/20 flex items-center justify-between">
                <span
                  className={`text-[9px] uppercase font-bold px-1.5 py-0.5 rounded ${
                    param.validationStatus === 'VALID'
                      ? 'bg-emerald-50 text-emerald-700'
                      : param.validationStatus === 'OUT_OF_RANGE'
                      ? 'bg-amber-100 text-amber-900'
                      : 'bg-surface-container text-on-surface-variant'
                  }`}
                >
                  {param.validationStatus}
                </span>
                {param.observedAt && (
                  <span
                    className="material-symbols-outlined text-[13px] text-on-surface-variant"
                    title={`Observed: ${new Date(param.observedAt).toLocaleString()}`}
                  >
                    schedule
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 7. DEDICATED MONITORING WORKFLOW PAGES */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Link
          to={`/dashboard/evaluation-history?fieldId=${encodeURIComponent(field.fieldId)}`}
          className="bg-surface-container-lowest rounded-2xl p-5 border border-outline-variant/30 shadow-sm hover:border-primary/45 transition-colors flex items-start gap-3.5 no-underline group"
        >
          <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]">history_edu</span>
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-bold text-on-surface group-hover:text-primary transition-colors">
              Evaluation History
            </h3>
            <p className="text-xs text-on-surface-variant mt-1">
              Open historical agricultural AI evaluations and trigger field assessments.
            </p>
          </div>
          <span className="material-symbols-outlined text-[18px] text-on-surface-variant group-hover:text-primary shrink-0">
            arrow_forward
          </span>
        </Link>

        <Link
          to={`/dashboard/field-diagnostics?fieldId=${encodeURIComponent(field.fieldId)}`}
          className="bg-surface-container-lowest rounded-2xl p-5 border border-outline-variant/30 shadow-sm hover:border-primary/45 transition-colors flex items-start gap-3.5 no-underline group"
        >
          <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]">tune</span>
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-bold text-on-surface group-hover:text-primary transition-colors">
              Field Diagnostics &amp; Operations
            </h3>
            <p className="text-xs text-on-surface-variant mt-1">
              Manage leaf image scans, manual telemetry readings, and irrigation plans.
            </p>
          </div>
          <span className="material-symbols-outlined text-[18px] text-on-surface-variant group-hover:text-primary shrink-0">
            arrow_forward
          </span>
        </Link>

        <Link
          to={`/dashboard/field-activity-log?fieldId=${encodeURIComponent(field.fieldId)}`}
          className="bg-surface-container-lowest rounded-2xl p-5 border border-outline-variant/30 shadow-sm hover:border-primary/45 transition-colors flex items-start gap-3.5 no-underline group"
        >
          <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]">list_alt</span>
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-bold text-on-surface group-hover:text-primary transition-colors">
              Field Activity Log
            </h3>
            <p className="text-xs text-on-surface-variant mt-1">
              Inspect filtered uploads, disease detections, and operational event logs.
            </p>
          </div>
          <span className="material-symbols-outlined text-[18px] text-on-surface-variant group-hover:text-primary shrink-0">
            arrow_forward
          </span>
        </Link>
      </section>

      {activeFarm?.farmId && field?.fieldId && (
        <section className="space-y-4">
          <FieldHistoryDashboard
            farmId={activeFarm.farmId}
            farmName={activeFarm.name}
            field={field}
            availableFields={farmFields}
            onSelectField={(nextId) => navigate(`/dashboard/fields/${encodeURIComponent(nextId)}`)}
            detailBasePath={`/dashboard/fields/${encodeURIComponent(field.fieldId)}/disease-detections`}
            refreshKey={historyRefreshKey}
          />
          <UnifiedFieldIntelligencePanel farmId={activeFarm.farmId} fieldId={field.fieldId} />
          <FieldHistoryTabs farmId={activeFarm.farmId} fieldId={field.fieldId} refreshKey={historyRefreshKey} />
        </section>
      )}
    </div>
  );
};
