import { useEffect, useState } from 'react';
import { apiClient } from '../services/apiClient';

export interface AuthenticatedImageState {
  url: string | null;
  loading: boolean;
  error: string | null;
}

/**
 * Fetches an image endpoint through the authenticated apiClient as a Blob,
 * manages an object URL lifecycle, and revokes it on unmount or change.
 */
export function useAuthenticatedImage(
  endpoint: string | null | undefined,
  refreshKey: string | number = 0
): AuthenticatedImageState {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(Boolean(endpoint));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!endpoint) {
      setUrl(null);
      setLoading(false);
      setError(null);
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;
    setLoading(true);
    setError(null);

    apiClient
      .get<Blob>(endpoint, { responseType: 'blob' })
      .then((res) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(res.data);
        setUrl(objectUrl);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setUrl(null);
        setLoading(false);
        setError(err instanceof Error ? err.message : 'Failed to load image');
      });

    return () => {
      cancelled = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [endpoint, refreshKey]);

  return { url, loading, error };
}
