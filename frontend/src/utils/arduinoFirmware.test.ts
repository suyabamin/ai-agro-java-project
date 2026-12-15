import { describe, expect, it } from 'vitest';
import { generateArduinoFirmware, type ArduinoFirmwareConfig } from './arduinoFirmware';
import type { IoTProvisioning } from '../services/iotService';

const config: ArduinoFirmwareConfig = {
  apiMode: 'PRODUCTION',
  wifiSsid: 'FarmNet', wifiPassword: 'secret"\\line',
  apiBaseUrl: 'https://api.agroai.example',
  rootCaPem: '-----BEGIN CERTIFICATE-----\nAQID\n-----END CERTIFICATE-----',
  dryAdc: 3000, wetAdc: 1300,
};
const provisioning: IoTProvisioning = {
  deviceId: 'device-123', deviceSecret: 'one-time-secret',
  authorizationHeader: 'Device device-123.one-time-secret',
  endpoint: '/api/v1/iot/telemetry', samplingIntervalSeconds: 20,
};

describe('generateArduinoFirmware', () => {
  it('generates owner-specific Arduino source for the existing HTTPS telemetry contract', () => {
    const source = generateArduinoFirmware(config, provisioning);
    expect(source).toContain('static const char DEVICE_ID[] = "device-123";');
    expect(source).toContain('static const char DEVICE_SECRET[] = "one-time-secret";');
    expect(source).toContain('static const char WIFI_PASSWORD[] = "secret\\"\\\\line";');
    expect(source).toContain('https://api.agroai.example/api/v1/iot/telemetry');
    expect(source).toContain('http.addHeader("Authorization", authorization);');
    expect(source).toContain('payload["temperatureCelsius"] = temperature;');
    expect(source).toContain('payload["relativeHumidityPercent"] = humidity;');
    expect(source).toContain('payload["soilMoisturePercent"] = moisture;');
    expect(source).toContain('response["data"]["acceptedReadings"].as<int>() == 3');
    expect(source).toContain('tls.setCACert(ROOT_CA);');
    expect(source).toContain('#include <WiFiClientSecure.h>');
    expect(source).toContain('static const char ROOT_CA[]');
    expect(source).toContain('AQID');
    expect(source).not.toContain('setInsecure');
    expect(source).toContain('SAMPLE_INTERVAL_MS = 20000;');
    expect(source).toContain('GPIO 4');
    expect(source).toContain('GPIO 34');
    expect(source).toContain('DHT sensor library');
    expect(source).toContain('ArduinoJson');
  });

  it('rejects HTTP in production, invalid calibration and unexpected telemetry routes', () => {
    expect(() => generateArduinoFirmware({ ...config, apiBaseUrl: 'http://api.agroai.example' }, provisioning)).toThrow(/Production mode requires an HTTPS/);
    expect(() => generateArduinoFirmware({ ...config, dryAdc: 1300 }, provisioning)).toThrow(/different integers/);
    expect(() => generateArduinoFirmware(config, { ...provisioning, endpoint: '/wrong' })).toThrow(/telemetry route/);
  });

  it('requires a PEM certificate before producing a sketch', () => {
    expect(() => generateArduinoFirmware({ ...config, rootCaPem: '' }, provisioning)).toThrow(/root CA certificate/);
  });

  it('generates local HTTP firmware without a root CA and with an explicit warning', () => {
    const localConfig = {
      ...config,
      apiMode: 'LOCAL_DEVELOPMENT' as const,
      apiBaseUrl: 'http://192.168.0.106:8080',
      rootCaPem: '',
    };
    const source = generateArduinoFirmware(localConfig, provisioning);
    expect(source).toContain('http://192.168.0.106:8080/api/v1/iot/telemetry');
    expect(source).toContain('#include <WiFiClient.h>');
    expect(source).toContain('WiFiClient client;');
    expect(source).toContain('http.begin(client, API_URL)');
    expect(source).toContain('LOCAL DEVELOPMENT ONLY');
    expect(source).toContain('plaintext');
    expect(source).not.toContain('WiFiClientSecure');
    expect(source).not.toContain('ROOT_CA');
    expect(source).not.toContain('setInsecure');
    expect(source).toContain('http.addHeader("Authorization", authorization);');
    expect(source).toContain('payload["sampleId"] = pendingSampleId;');
  });

  it('limits local HTTP to RFC1918 private IPv4 hosts on port 8080', () => {
    const localConfig = { ...config, apiMode: 'LOCAL_DEVELOPMENT' as const, rootCaPem: '' };
    for (const apiBaseUrl of [
      'http://localhost:8080',
      'http://127.0.0.1:8080',
      'http://api.example.com:8080',
      'http://8.8.8.8:8080',
      'http://192.168.0.106:8081',
      'https://192.168.0.106:8080',
    ]) {
      expect(() => generateArduinoFirmware({ ...localConfig, apiBaseUrl }, provisioning)).toThrow(/Local Development HTTP is limited/);
    }
    expect(() => generateArduinoFirmware({ ...localConfig, apiBaseUrl: 'http://192.168.0.106:8080/api/v1' }, provisioning)).toThrow(/API origin only/);
    expect(() => generateArduinoFirmware({ ...localConfig, apiBaseUrl: 'http://192.168.0.106:8080' }, provisioning)).not.toThrow();
  });
});
