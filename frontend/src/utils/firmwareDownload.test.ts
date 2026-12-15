import { describe, expect, it } from 'vitest';
import type { IoTProvisioning } from '../services/iotService';
import type { ArduinoFirmwareConfig } from './arduinoFirmware';
import { createArduinoFirmwareDownload, getProductionApiOrigin, selectFirmwareMode, startArduinoFirmwareDownload, type FirmwareDownloadBrowser } from './firmwareDownload';

const productionConfig: ArduinoFirmwareConfig = {
  apiMode: 'PRODUCTION',
  wifiSsid: 'FarmNet',
  wifiPassword: 'wifi-secret',
  apiBaseUrl: 'https://api.agroai.example',
  rootCaPem: '-----BEGIN CERTIFICATE-----\nAQID\n-----END CERTIFICATE-----',
  dryAdc: 3000,
  wetAdc: 1300,
};

const provisioning: IoTProvisioning = {
  deviceId: 'device-123',
  deviceSecret: 'one-time-secret',
  authorizationHeader: 'Device device-123.one-time-secret',
  endpoint: '/api/v1/iot/telemetry',
  samplingIntervalSeconds: 20,
};

const makeDownloadBrowser = () => {
  let blob: Blob | undefined;
  let cleanup: (() => void) | undefined;
  let revokedUrl: string | undefined;
  const anchor = { href: '', download: '', clicked: false, click() { this.clicked = true; } };
  const browser: FirmwareDownloadBrowser = {
    createObjectURL: (value) => { blob = value; return 'blob:firmware'; },
    revokeObjectURL: (url) => { revokedUrl = url; },
    createAnchor: () => anchor,
    setTimeout: (callback, delayMs) => { expect(delayMs).toBe(1000); cleanup = callback; return 1; },
  };
  return {
    browser,
    anchor,
    get blob() { return blob; },
    get revokedUrl() { return revokedUrl; },
    runCleanup: () => cleanup?.(),
  };
};

describe('firmware provisioning and download flow', () => {
  it('does not seed Production mode with an HTTP frontend API origin', () => {
    expect(getProductionApiOrigin('http://localhost:8080/api')).toBe('https://YOUR_AGROAI_HOST');
    expect(getProductionApiOrigin('https://api.agroai.example/api')).toBe('https://api.agroai.example');
  });

  it('selects the local backend origin explicitly and preserves the production CA for mode switches', () => {
    const local = selectFirmwareMode(productionConfig, 'LOCAL_DEVELOPMENT');
    expect(local).toMatchObject({
      apiMode: 'LOCAL_DEVELOPMENT',
      apiBaseUrl: 'http://192.168.0.106:8080',
      rootCaPem: productionConfig.rootCaPem,
    });

    expect(selectFirmwareMode(local, 'PRODUCTION')).toMatchObject({
      apiMode: 'PRODUCTION',
      apiBaseUrl: 'https://YOUR_AGROAI_HOST',
      rootCaPem: productionConfig.rootCaPem,
    });
  });

  it('builds a local HTTP download request and sketch without a Root CA', () => {
    const localConfig = selectFirmwareMode(productionConfig, 'LOCAL_DEVELOPMENT');
    const download = createArduinoFirmwareDownload(localConfig, provisioning);

    expect(download).toMatchObject({
      apiMode: 'LOCAL_DEVELOPMENT',
      fileName: 'device-123.ino',
      mimeType: 'text/plain;charset=utf-8',
    });
    expect(download.source).toContain('static const char API_MODE[] = "LOCAL_DEVELOPMENT";');
    expect(download.source).toContain('http://192.168.0.106:8080/api/v1/iot/telemetry');
    expect(download.source).toContain('#include <WiFiClient.h>');
    expect(download.source).toContain('LOCAL DEVELOPMENT ONLY');
    expect(download.source).not.toContain('ROOT_CA');
    expect(download.source).toContain('static const char DEVICE_ID[] = "device-123";');
    expect(download.source).toContain('static const char DEVICE_SECRET[] = "one-time-secret";');
    expect(download.source).toContain('String authorization = String("Device ") + DEVICE_ID + "." + DEVICE_SECRET;');
  });

  it('builds a Production HTTPS download request with the trusted Root CA and TLS validation', () => {
    const download = createArduinoFirmwareDownload(productionConfig, provisioning);

    expect(download.apiMode).toBe('PRODUCTION');
    expect(download.source).toContain('static const char API_MODE[] = "PRODUCTION";');
    expect(download.source).toContain('https://api.agroai.example/api/v1/iot/telemetry');
    expect(download.source).toContain('#include <WiFiClientSecure.h>');
    expect(download.source).toContain('tls.setCACert(ROOT_CA);');
    expect(download.source).toContain('AQID');
    expect(download.source).not.toContain('setInsecure');
  });

  it('completes the local sketch download using the selected mode and generated file', async () => {
    const browser = makeDownloadBrowser();
    const localConfig = selectFirmwareMode(productionConfig, 'LOCAL_DEVELOPMENT');
    const download = startArduinoFirmwareDownload(localConfig, provisioning, browser.browser);

    expect(download.apiMode).toBe('LOCAL_DEVELOPMENT');
    expect(browser.anchor).toMatchObject({ href: 'blob:firmware', download: 'device-123.ino', clicked: true });
    expect(browser.blob?.type).toBe('text/plain;charset=utf-8');
    expect(await browser.blob?.text()).toContain('static const char API_MODE[] = "LOCAL_DEVELOPMENT";');
    browser.runCleanup();
    expect(browser.revokedUrl).toBe('blob:firmware');
  });

  it('completes the Production sketch download with Root CA and rejects HTTP before creating a file', async () => {
    const browser = makeDownloadBrowser();
    const download = startArduinoFirmwareDownload(productionConfig, provisioning, browser.browser);

    expect(download.apiMode).toBe('PRODUCTION');
    expect(browser.anchor).toMatchObject({ href: 'blob:firmware', download: 'device-123.ino', clicked: true });
    expect(await browser.blob?.text()).toContain('tls.setCACert(ROOT_CA);');

    const rejectedBrowser = makeDownloadBrowser();
    expect(() => startArduinoFirmwareDownload({ ...productionConfig, apiBaseUrl: 'http://192.168.0.106:8080' }, provisioning, rejectedBrowser.browser))
      .toThrow(/Production mode requires an HTTPS/);
    expect(rejectedBrowser.blob).toBeUndefined();
    expect(rejectedBrowser.anchor.clicked).toBe(false);
  });
});
