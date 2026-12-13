import React, { useEffect, useState, useCallback, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useFarm } from '../context/FarmContext';
import { monitoringService, type MonitoringRecord, type MonitoringPage } from '../services/monitoringService';
import { useAuthenticatedImage } from '../hooks/useAuthenticatedImage';
import { LoadingSkeleton } from '../components/ui/LoadingSkeleton';
import { StatusBadge } from '../components/ui/StatusBadge';

/**
 * Formats an analysis confidence value for history table display.
 * Backend `confidence` is already a 0-100 percentage; `confidenceScore` is 0-1.
 */
export function formatHistoryConfidence(item: MonitoringRecord | { confidence?: unknown; confidenceScore?: unknown } | null | undefined): string {
  if (!item) return '—';
  if (item.confidence !== null && item.confidence !== undefined && item.confidence !== '') {
    const num = Number(item.confidence);
    if (Number.isFinite(num)) {
      return `${num.toFixed(0)}%`;
    }
  }
  if (item.confidenceScore !== null && item.confidenceScore !== undefined && item.confidenceScore !== '') {
    const score = Number(item.confidenceScore);
    if (Number.isFinite(score)) {
      const pct = score <= 1 ? score * 100 : score;
      return `${pct.toFixed(0)}%`;
    }
  }
  return '—';
}

interface ThumbnailProps { farmId: string; fieldId: string; analysisId: string; }
const AnalysisThumbnail: React.FC<ThumbnailProps> = ({ farmId, fieldId, analysisId }) => {
  const endpoint = monitoringService.diseaseAnalysisImageEndpoint(farmId, fieldId, analysisId);
  const { url, loading } = useAuthenticatedImage(endpoint, 0);
  if (loading) return <span className="material-symbols-outlined text-[18px] text-on-surface-variant animate-spin">progress_activity</span>;
  if (!url) return <span className="material-symbols-outlined text-[18px] text-on-surface-variant">image_not_supported</span>;
  return <img src={url} alt="crop" className="w-10 h-10 rounded object-cover border border-outline-variant/30" />;
};

export const AnalysisHistoryPage: React.FC = () => {
  const { activeFarm } = useFarm();
  const [searchParams] = useSearchParams();
  const fieldId = searchParams.get('fieldId') || '';

  const [page, setPage] = useState<MonitoringPage<MonitoringRecord> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const reqSeqRef = useRef(0);

  const load = useCallback(async (cur?: string | null) => {
    const seq = ++reqSeqRef.current;
    if (!cur) setPage(null);
    if (!activeFarm || !fieldId) { setLoading(false); return; }
    setLoading(true); setError(null);
    try {
      const res = await monitoringService.analyses(activeFarm.farmId, fieldId, cur);
      if (seq !== reqSeqRef.current) return;
      setPage(res.data || { items: [], nextCursor: null, hasNext: false, pageSize: 25 });
    } catch (e: unknown) {
      if (seq !== reqSeqRef.current) return;
      setError(e instanceof Error ? e.message : 'Failed to load analysis history');
    } finally {
      if (seq === reqSeqRef.current) setLoading(false);
    }
  }, [activeFarm, fieldId]);

  useEffect(() => { load(null); }, [load]);

  const items = page?.items || [];

  return (
    <div className="space-y-6 max-w-[1200px] mx-auto">
      <div className="flex items-center justify-between">
        <Link to="/dashboard/ai" className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline">
          <span className="material-symbols-outlined text-[16px]">arrow_back</span>
          <span>AI Analysis Dashboard</span>
        </Link>
        <h1 className="text-lg font-bold text-on-surface">Analysis History</h1>
      </div>

      {!fieldId && (
        <div className="p-6 rounded-2xl bg-surface-container-low border border-outline-variant/30 text-center">
          <span className="material-symbols-outlined text-[40px] text-on-surface-variant mb-2 block">info</span>
          <p className="text-sm text-on-surface-variant">Select a field from the AI Analysis Dashboard to view its history.</p>
          <Link to="/dashboard/ai" className="mt-3 inline-block px-4 py-2 bg-primary text-on-primary rounded-lg text-xs font-bold">Go to Dashboard</Link>
        </div>
      )}

      {fieldId && loading && <LoadingSkeleton type="dashboard" />}

      {fieldId && !loading && error && (
        <div className="p-6 rounded-2xl bg-error/10 border border-error/30 text-center">
          <p className="text-sm text-error">{error}</p>
          <button onClick={() => load(null)} className="mt-2 px-4 py-2 bg-primary text-on-primary rounded-lg text-xs font-bold cursor-pointer">Retry</button>
        </div>
      )}

      {fieldId && !loading && !error && items.length === 0 && (
        <div className="p-10 rounded-2xl bg-surface-container-low border border-outline-variant/30 text-center">
          <span className="material-symbols-outlined text-[48px] text-on-surface-variant block mb-2">biotech</span>
          <p className="text-sm font-semibold text-on-surface">No analyses found</p>
          <p className="text-xs text-on-surface-variant mt-1">No disease analysis records exist for this field yet.</p>
          <Link to="/dashboard/ai/upload" className="mt-3 inline-block px-4 py-2 bg-primary text-on-primary rounded-lg text-xs font-bold">Upload Crop Image</Link>
        </div>
      )}

      {fieldId && !loading && !error && items.length > 0 && (
        <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/30 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-surface-container border-b border-outline-variant/30">
                <tr>
                  {['Image', 'Analysis ID', 'Status', 'Disease', 'Confidence', 'Date', 'Actions'].map(h => (
                    <th key={h} className="px-4 py-3 text-left text-xs font-bold text-on-surface-variant uppercase tracking-wider">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/20">
                {items.map((item, i) => {
                  const id = String(item.id || item.analysisId || i);
                  const disease = String(item.diseaseName || item.disease || 'N/A');
                  const confidence = formatHistoryConfidence(item);
                  const status = String(item.status || 'UNKNOWN');
                  const date = item.createdAt ? new Date(String(item.createdAt)).toLocaleDateString() : '—';
                  return (
                    <tr key={id} className="hover:bg-surface-container/50 transition-colors">
                      <td className="px-4 py-3">
                        {activeFarm && <AnalysisThumbnail farmId={activeFarm.farmId} fieldId={fieldId} analysisId={id} />}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-on-surface-variant">{id.slice(0, 12)}…</td>
                      <td className="px-4 py-3"><StatusBadge status={status} /></td>
                      <td className="px-4 py-3 text-sm text-on-surface">{disease}</td>
                      <td className="px-4 py-3 text-sm text-on-surface">{confidence}</td>
                      <td className="px-4 py-3 text-xs text-on-surface-variant">{date}</td>
                      <td className="px-4 py-3">
                        <Link
                          to={`/dashboard/fields/${encodeURIComponent(fieldId)}/disease-detections/${encodeURIComponent(id)}`}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-primary/10 text-primary text-xs font-semibold hover:bg-primary/20 transition-colors"
                        >
                          <span className="material-symbols-outlined text-[14px]">open_in_new</span> View
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {page?.hasNext && (
            <div className="flex justify-center p-4 border-t border-outline-variant/20">
              <button
                onClick={() => load(page.nextCursor || null)}
                className="px-6 py-2 bg-primary text-on-primary rounded-lg text-xs font-bold cursor-pointer hover:bg-primary/90"
              >
                Load More
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
