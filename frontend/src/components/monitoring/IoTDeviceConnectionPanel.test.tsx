import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { IoTDeviceConnectionPanel } from './IoTDeviceConnectionPanel';

describe('IoTDeviceConnectionPanel', () => {
  it('shows one-time provisioning, wiring and voltage safety instructions', () => {
    const html = renderToStaticMarkup(<IoTDeviceConnectionPanel farmId="farm-1" fieldId="field-1" initialProvisioning={{
      deviceId: 'dev-1', deviceSecret: 'once-secret', authorizationHeader: 'Device dev-1.once-secret',
      endpoint: '/api/v1/iot/telemetry', samplingIntervalSeconds: 20,
    }} canManage />);
    expect(html).toContain('Save this one-time device secret');
    expect(html).toContain('once-secret');
    expect(html).toContain('GPIO 34');
    expect(html).toContain('This firmware does not read DHT11 data.');
    expect(html).not.toContain('Temperature</span>');
    expect(html).not.toContain('Relative humidity</span>');
    expect(html).toContain('never exceed the ESP32 ADC');
    expect(html).toContain('Download Arduino Code (.ino)');
    expect(html).toContain('Firmware connection mode');
    expect(html).toContain('Production (HTTPS)');
    expect(html).toContain('Local Development (private LAN HTTP)');
    expect(html).not.toContain('without encryption');
  });

  it('does not display a device secret on a normal field dashboard', () => {
    const html = renderToStaticMarkup(<IoTDeviceConnectionPanel farmId="farm-1" fieldId="field-1" />);
    expect(html).not.toContain('deviceSecret');
    expect(html).not.toContain('Save this one-time device secret');
  });

  it('does not expose one-time provisioning details or downloads to a non-owner', () => {
    const html = renderToStaticMarkup(<IoTDeviceConnectionPanel farmId="farm-1" fieldId="field-1" initialProvisioning={{
      deviceId: 'dev-1', deviceSecret: 'owner-only-secret', authorizationHeader: 'Device dev-1.owner-only-secret',
      endpoint: '/api/v1/iot/telemetry', samplingIntervalSeconds: 20,
    }} canManage={false} />);
    expect(html).not.toContain('owner-only-secret');
    expect(html).not.toContain('Download Arduino Code (.ino)');
  });
});
