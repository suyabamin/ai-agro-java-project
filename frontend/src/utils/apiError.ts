import axios from 'axios';

/**
 * Extracts a safe, user-facing error message from an Axios/API error response
 * so backend validation messages are shown instead of generic "Request failed with status code 400".
 */
export function getApiErrorMessage(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as { message?: unknown; error?: unknown } | undefined;
    if (typeof data?.message === 'string' && data.message.trim()) {
      return data.message.trim();
    }
    if (typeof data?.error === 'string' && data.error.trim()) {
      return data.error.trim();
    }
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return fallback;
}
