import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DEMO_TELEMETRY_REFRESH_INTERVAL_MS, FieldDemoTelemetryPanel } from './FieldDemoTelemetryPanel';

describe('FieldDemoTelemetryPanel', () => {
  it('separates real FC-28 moisture from clearly marked simulated dashboard values', () => {
    const html = renderToStaticMarkup(<FieldDemoTelemetryPanel farmId="farm-1" fieldId="field-1" />);

    expect(html).toContain('Soil moisture');
    expect(html).toContain('ESP32 · REAL');
    expect(html).toContain('DEMO / SIMULATED');
    expect(html).toContain('Demonstration values are excluded from decisions and AI analysis.');
    expect(html).toContain('Loading demo values');
    expect(DEMO_TELEMETRY_REFRESH_INTERVAL_MS).toBe(20_000);
  });
});
