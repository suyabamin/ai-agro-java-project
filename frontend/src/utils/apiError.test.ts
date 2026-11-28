import { describe, expect, it } from 'vitest';
import { AxiosError, AxiosHeaders } from 'axios';
import { getApiErrorMessage } from './apiError';

describe('getApiErrorMessage', () => {
  it('prefers backend ApiResponse.message from AxiosError responses', () => {
    const err = new AxiosError(
      'Request failed with status code 400',
      'ERR_BAD_REQUEST',
      undefined,
      undefined,
      {
        status: 400,
        statusText: 'Bad Request',
        headers: new AxiosHeaders(),
        config: { headers: new AxiosHeaders() },
        data: { success: false, message: 'Expected unit C for AIR_TEMPERATURE' },
      }
    );
    expect(getApiErrorMessage(err, 'Fallback')).toBe('Expected unit C for AIR_TEMPERATURE');
  });

  it('falls back to Error.message when no backend message is present', () => {
    expect(getApiErrorMessage(new Error('Network Error'), 'Fallback')).toBe('Network Error');
  });

  it('returns fallback for unknown non-Error values', () => {
    expect(getApiErrorMessage(null, 'Fallback')).toBe('Fallback');
  });
});
