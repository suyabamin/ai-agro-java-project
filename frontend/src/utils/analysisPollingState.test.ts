import { describe, it, expect } from 'vitest';
import {
  applyTimeoutState,
  getAnalysisOutcomeKind,
  isAnalysisInFlight,
  isAnalysisTerminal,
  shouldAcceptPollResponse,
} from './analysisPollingState';

describe('analysisPollingState', () => {
  it('detects in-flight vs terminal vs timeout states accurately', () => {
    expect(isAnalysisInFlight({ status: 'PROCESSING' })).toBe(true);
    expect(isAnalysisInFlight({ status: 'COMPLETED', tabularStatus: 'PENDING' })).toBe(true);
    expect(isAnalysisInFlight({ status: 'TIMEOUT', tabularStatus: 'PROCESSING' })).toBe(false);
    expect(isAnalysisInFlight({ status: 'FAILED' })).toBe(false);

    expect(isAnalysisTerminal({ status: 'COMPLETED', tabularStatus: 'COMPLETED' })).toBe(true);
    expect(isAnalysisTerminal({ status: 'COMPLETED', tabularStatus: 'PROCESSING' })).toBe(false);
    expect(isAnalysisTerminal({ status: 'FAILED' })).toBe(true);
    expect(isAnalysisTerminal({ status: 'TIMEOUT' })).toBe(false);
  });

  it('marks local state as TIMEOUT without falsifying tabularStatus as FAILED or COMPLETED', () => {
    const prev = { analysisId: 'a-1', status: 'PROCESSING', tabularStatus: 'PENDING' };
    const next = applyTimeoutState(prev);
    expect(next?.status).toBe('TIMEOUT');
    expect(next?.tabularStatus).toBe('PENDING');
  });

  it('rejects stale poll responses after timeout or cancellation', () => {
    expect(shouldAcceptPollResponse(false, false, 3, 3)).toBe(true);
    expect(shouldAcceptPollResponse(true, false, 3, 3)).toBe(false);
    expect(shouldAcceptPollResponse(false, true, 3, 3)).toBe(false);
    expect(shouldAcceptPollResponse(false, false, 2, 3)).toBe(false);
  });

  it('distinguishes TIMEOUT and INSUFFICIENT_DATA from backend and model failures', () => {
    expect(getAnalysisOutcomeKind({ status: 'TIMEOUT' })).toBe('TIMEOUT');
    expect(
      getAnalysisOutcomeKind({ status: 'INSUFFICIENT_DATA', tabularStatus: 'INSUFFICIENT_DATA' })
    ).toBe('INSUFFICIENT_DATA');
    expect(
      getAnalysisOutcomeKind({ status: 'COMPLETED', tabularStatus: 'INSUFFICIENT_DATA' })
    ).toBe('INSUFFICIENT_DATA');
    expect(
      getAnalysisOutcomeKind({
        status: 'FAILED',
        tabularStatus: 'MODEL_UNAVAILABLE',
        errorCode: 'AI_MODEL_UNAVAILABLE',
      })
    ).toBe('AI_FAILURE');
    expect(
      getAnalysisOutcomeKind({
        status: 'FAILED',
        errorMessage: 'Database connection error',
      })
    ).toBe('BACKEND_FAILURE');
    expect(
      getAnalysisOutcomeKind({ status: 'FAILED', tabularStatus: 'INSUFFICIENT_DATA', errorMessage: 'Persistence failed' })
    ).toBe('BACKEND_FAILURE');
    expect(
      getAnalysisOutcomeKind({ status: 'FAILED', tabularStatus: 'FAILED', errorMessage: 'Firestore write failed' })
    ).toBe('BACKEND_FAILURE');
    expect(getAnalysisOutcomeKind({ status: 'COMPLETED', tabularStatus: 'COMPLETED' })).toBe(
      'COMPLETED'
    );
    expect(getAnalysisOutcomeKind({ status: 'COMPLETED', tabularStatus: 'FAILED' })).toBe('AI_FAILURE');
  });
});
