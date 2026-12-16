import type { MonitoringRecord } from '../services/monitoringService';

export type AnalysisOutcomeKind =
  | 'NONE'
  | 'IN_FLIGHT'
  | 'TIMEOUT'
  | 'INSUFFICIENT_DATA'
  | 'BACKEND_FAILURE'
  | 'AI_FAILURE'
  | 'COMPLETED';

export function isAnalysisInFlight(analysis: MonitoringRecord | null | undefined): boolean {
  if (!analysis) return false;
  const rawStatus = String(analysis.status || '').toUpperCase();
  const rawTabularStatus = String(analysis.tabularStatus || '').toUpperCase();
  if (rawStatus === 'TIMEOUT' || rawStatus === 'FAILED' || rawStatus === 'INSUFFICIENT_DATA') {
    return false;
  }
  return (
    rawStatus === 'PENDING' ||
    rawStatus === 'PROCESSING' ||
    rawTabularStatus === 'PENDING' ||
    rawTabularStatus === 'PROCESSING'
  );
}

export function isAnalysisTerminal(analysis: MonitoringRecord | null | undefined): boolean {
  if (!analysis) return false;
  const status = String(analysis.status || '').toUpperCase();
  const tabStatus = String(analysis.tabularStatus || '').toUpperCase();
  return (
    (status === 'COMPLETED' && tabStatus !== 'PENDING' && tabStatus !== 'PROCESSING') ||
    status === 'FAILED' ||
    status === 'INSUFFICIENT_DATA'
  );
}

/**
 * Transitions the local UI view to TIMEOUT without mutating tabularStatus or
 * falsely marking an unfinished backend job as FAILED or COMPLETED.
 */
export function applyTimeoutState(
  prev: MonitoringRecord | null
): MonitoringRecord | null {
  if (!prev) return prev;
  return { ...prev, status: 'TIMEOUT' };
}

/**
 * Guards against stale in-flight poll responses overwriting a TIMEOUT or
 * superseded polling session.
 */
export function shouldAcceptPollResponse(
  cancelled: boolean,
  timedOut: boolean,
  responseSessionId: number,
  activeSessionId: number
): boolean {
  if (cancelled || timedOut) return false;
  return responseSessionId === activeSessionId;
}

/**
 * Distinguishes client-side polling timeout from backend failure and AI failure.
 */
export function getAnalysisOutcomeKind(
  analysis: MonitoringRecord | null | undefined
): AnalysisOutcomeKind {
  if (!analysis) return 'NONE';
  const status = String(analysis.status || '').toUpperCase();
  const tabStatus = String(analysis.tabularStatus || '').toUpperCase();

  if (status === 'TIMEOUT') return 'TIMEOUT';
  if (
    status === 'PENDING' ||
    status === 'PROCESSING' ||
    tabStatus === 'PENDING' ||
    tabStatus === 'PROCESSING'
  ) {
    return 'IN_FLIGHT';
  }
  if (status === 'FAILED') {
    const errCode = String(analysis.errorCode || '').toUpperCase();
    const errMsg = String(analysis.errorMessage || '').toUpperCase();
    if (
      errCode.includes('MODEL') ||
      errCode.includes('AI_') ||
      errMsg.includes('AI ') ||
      errMsg.includes('MODEL')
    ) {
      return 'AI_FAILURE';
    }
    return 'BACKEND_FAILURE';
  }
  if (status === 'INSUFFICIENT_DATA' || tabStatus === 'INSUFFICIENT_DATA') {
    return 'INSUFFICIENT_DATA';
  }
  if (tabStatus === 'FAILED' || tabStatus === 'MODEL_UNAVAILABLE') {
    return 'AI_FAILURE';
  }
  if (status === 'COMPLETED') return 'COMPLETED';
  return 'NONE';
}
