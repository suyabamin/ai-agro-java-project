import React, { useEffect, useState } from 'react';
import { monitoringService, type DemoTelemetrySnapshot, type MonitoringRecord } from '../../services/monitoringService';
import { startGuardedInterval } from '../../utils/guardedInterval';

interface Props { farmId: string; fieldId: string }
export const DEMO_TELEMETRY_REFRESH_INTERVAL_MS = 20_000;

const labels: Record<string, string> = {
  TEMPERATURE: 'Temperature',
  HUMIDITY: 'Humidity',
  NITROGEN: 'Nitrogen (N)',
  PHOSPHORUS: 'Phosphorus (P)',
  POTASSIUM: 'Potassium (K)',
  PH: 'Soil pH',
  RAINFALL: 'Rainfall',
};

export const FieldDemoTelemetryPanel: React.FC<Props> = ({ farmId, fieldId }) => {
  const [snapshot, setSnapshot] = useState<DemoTelemetrySnapshot | null>(null);
  const [soilMoisture, setSoilMoisture] = useState<MonitoringRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    let controller: AbortController | null = null;
    setSnapshot(null);
    setSoilMoisture(null);
    setLoading(true);
    setError(false);
    setLastUpdatedAt(null);

    const refresh = async () => {
      if (!active) return;
      controller = new AbortController();
      try {
        const [demoResult, soilResult] = await Promise.allSettled([
          monitoringService.demoTelemetry(farmId, fieldId, controller.signal),
          monitoringService.telemetry(farmId, fieldId),
        ]);
        if (!active || controller.signal.aborted) return;
        if (demoResult.status === 'rejected') throw demoResult.reason;
        const demoResponse = demoResult.value;
        const demo = demoResponse.data;
        if (demo?.source !== 'SIMULATED' || demo.isDemo !== true || demo.fieldId !== fieldId || demo.farmId !== farmId) {
          throw new Error('Demo telemetry source or field scope is invalid');
        }
        setSnapshot(demo);
        if (soilResult.status === 'fulfilled') {
          const realReadings = soilResult.value.data || [];
          setSoilMoisture(realReadings.find((reading) =>
            reading.measurementType === 'SOIL_MOISTURE'
            && reading.source === 'SENSOR'
            && String(reading.sensorId || '').endsWith(':FC-28')
          ) || null);
        }
        setLastUpdatedAt(Date.now());
        setError(false);
      } catch {
        if (active && !controller?.signal.aborted) setError(true);
      } finally {
        if (active) setLoading(false);
      }
    };

    const stopPolling = startGuardedInterval(refresh, DEMO_TELEMETRY_REFRESH_INTERVAL_MS);
    return () => {
      active = false;
      stopPolling();
      controller?.abort();
    };
  }, [farmId, fieldId]);

  const generatedAt = snapshot?.generatedAtEpochMs
    ? new Date(snapshot.generatedAtEpochMs).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    : null;
  const soilValue = soilMoisture?.rawValue ?? soilMoisture?.value;
  const soilUnit = soilMoisture?.unit || '%';
  const stale = Boolean(error && snapshot);

  return (
    <section aria-label="Field demo telemetry" className="rounded-2xl border border-amber-300/70 bg-amber-50/60 p-4 sm:p-5 space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-on-surface">Field sensor readings</h2>
          <p className="mt-1 text-xs text-on-surface-variant">Demonstration values are excluded from decisions and AI analysis.</p>
        </div>
        <span className="inline-flex items-center rounded-full border border-amber-500/50 bg-amber-100 px-2.5 py-1 text-[10px] font-extrabold tracking-wide text-amber-900">DEMO / SIMULATED</span>
      </header>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <article className="rounded-xl border border-emerald-200 bg-white p-3 sm:col-span-2 xl:col-span-1">
          <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-on-surface">Soil moisture</h3>
            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[9px] font-bold text-emerald-900">ESP32 · REAL</span>
          </div>
          <p className="mt-2 text-xl font-bold text-on-surface">{soilValue == null ? '—' : `${soilValue} ${soilUnit}`}</p>
          <p className="mt-1 text-[10px] text-on-surface-variant">From the FC-28 sensor</p>
        </article>
        {(snapshot?.measurements || []).map((measurement) => (
          <article key={measurement.measurementType} className="rounded-xl border border-amber-200 bg-white p-3">
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-xs font-semibold text-on-surface">{labels[measurement.measurementType] || measurement.measurementType}</h3>
              <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[8px] font-extrabold text-amber-900">DEMO</span>
            </div>
            <p className="mt-2 text-xl font-bold text-on-surface">{measurement.value} <span className="text-xs font-medium">{measurement.unit}</span></p>
            <p className="mt-1 text-[10px] text-amber-800">SIMULATED</p>
          </article>
        ))}
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-on-surface-variant" aria-live="polite">
        <span>{loading && !snapshot
          ? 'Loading demo values…'
          : error && !snapshot
            ? 'Demo values unavailable'
            : stale
              ? 'Showing the last demo snapshot; refresh failed'
              : 'Demo values refresh every 20 seconds'}</span>
        <span>{generatedAt ? `Generated ${generatedAt}` : lastUpdatedAt ? `Updated ${new Date(lastUpdatedAt).toLocaleTimeString()}` : ''}</span>
      </footer>
    </section>
  );
};
