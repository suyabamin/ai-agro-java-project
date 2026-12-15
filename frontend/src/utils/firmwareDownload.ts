import type { IoTProvisioning } from '../services/iotService';
import { generateArduinoFirmware, type ArduinoFirmwareConfig } from './arduinoFirmware';

export type FirmwareApiMode = ArduinoFirmwareConfig['apiMode'];

export interface ArduinoFirmwareDownload {
  apiMode: FirmwareApiMode;
  fileName: string;
  mimeType: string;
  source: string;
}

export interface FirmwareDownloadBrowser {
  createObjectURL: (blob: Blob) => string;
  revokeObjectURL: (url: string) => void;
  createAnchor: () => { href: string; download: string; click: () => void };
  setTimeout: (callback: () => void, delayMs: number) => unknown;
}

export const getProductionApiOrigin = (configuredApiBaseUrl?: string): string => {
  try {
    const api = new URL(configuredApiBaseUrl || '');
    if (api.protocol === 'https:') return api.origin;
  } catch {
    // Keep the production placeholder when the configured URL is absent or malformed.
  }
  return 'https://YOUR_AGROAI_HOST';
};

export const selectFirmwareMode = (
  current: ArduinoFirmwareConfig,
  apiMode: FirmwareApiMode,
): ArduinoFirmwareConfig => ({
  ...current,
  apiMode,
  apiBaseUrl: apiMode === 'LOCAL_DEVELOPMENT'
    ? 'http://192.168.0.106:8080'
    : 'https://YOUR_AGROAI_HOST',
});

export const createArduinoFirmwareDownload = (
  config: ArduinoFirmwareConfig,
  provisioning: IoTProvisioning,
): ArduinoFirmwareDownload => ({
  apiMode: config.apiMode,
  fileName: `${provisioning.deviceId}.ino`,
  mimeType: 'text/plain;charset=utf-8',
  source: generateArduinoFirmware(config, provisioning),
});

export const startArduinoFirmwareDownload = (
  config: ArduinoFirmwareConfig,
  provisioning: IoTProvisioning,
  browser: FirmwareDownloadBrowser = {
    createObjectURL: (blob) => URL.createObjectURL(blob),
    revokeObjectURL: (url) => URL.revokeObjectURL(url),
    createAnchor: () => document.createElement('a'),
    setTimeout: (callback, delayMs) => window.setTimeout(callback, delayMs),
  },
): ArduinoFirmwareDownload => {
  const download = createArduinoFirmwareDownload(config, provisioning);
  const objectUrl = browser.createObjectURL(new Blob([download.source], { type: download.mimeType }));
  const anchor = browser.createAnchor();
  anchor.href = objectUrl;
  anchor.download = download.fileName;
  anchor.click();
  browser.setTimeout(() => browser.revokeObjectURL(objectUrl), 1000);
  return download;
};
