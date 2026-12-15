import { describe, expect, it } from 'vitest';
import { generateArduinoFirmware, type ArduinoFirmwareConfig } from './arduinoFirmware';
import type { IoTProvisioning } from '../services/iotService';

const config: ArduinoFirmwareConfig = {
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
    expect(source).toContain('SAMPLE_INTERVAL_MS = 20000;');
    expect(source).toContain('GPIO 4');
    expect(source).toContain('GPIO 34');
    expect(source).toContain('DHT sensor library');
    expect(source).toContain('ArduinoJson');
  });

  it('rejects insecure origins, invalid calibration and unexpected telemetry routes', () => {
    expect(() => generateArduinoFirmware({ ...config, apiBaseUrl: 'http://api.agroai.example' }, provisioning)).toThrow(/HTTPS origin/);
    expect(() => generateArduinoFirmware({ ...config, dryAdc: 1300 }, provisioning)).toThrow(/different integers/);
    expect(() => generateArduinoFirmware(config, { ...provisioning, endpoint: '/wrong' })).toThrow(/telemetry route/);
  });

  it('requires a PEM certificate before producing a sketch', () => {
    expect(() => generateArduinoFirmware({ ...config, rootCaPem: '' }, provisioning)).toThrow(/root CA certificate/);
  });
});
