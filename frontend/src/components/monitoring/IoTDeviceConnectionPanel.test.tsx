import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { IoTDeviceConnectionPanel } from './IoTDeviceConnectionPanel';

describe('IoTDeviceConnectionPanel', () => {
  it('shows one-time provisioning, wiring and voltage safety instructions', () => {
    const html = renderToStaticMarkup(<IoTDeviceConnectionPanel farmId="farm-1" fieldId="field-1" initialProvisioning={{
      deviceId: 'dev-1', deviceSecret: 'once-secret', authorizationHeader: 'Device dev-1.once-secret',
      endpoint: '/api/v1/iot/telemetry', samplingIntervalSeconds: 20,
    }} />);
    expect(html).toContain('Save this one-time device secret');
    expect(html).toContain('once-secret');
    expect(html).toContain('GPIO 4');
    expect(html).toContain('GPIO 34');
    expect(html).toContain('never exceed the ESP32 ADC');
  });

  it('does not display a device secret on a normal field dashboard', () => {
    const html = renderToStaticMarkup(<IoTDeviceConnectionPanel farmId="farm-1" fieldId="field-1" />);
    expect(html).not.toContain('deviceSecret');
    expect(html).not.toContain('Save this one-time device secret');
  });
});
