import type { IoTProvisioning } from '../services/iotService';

export interface ArduinoFirmwareConfig {
  apiMode: 'LOCAL_DEVELOPMENT' | 'PRODUCTION';
  wifiSsid: string;
  wifiPassword: string;
  apiBaseUrl: string;
  rootCaPem: string;
  dryAdc: number;
  wetAdc: number;
}

const TELEMETRY_PATH = '/api/v1/iot/telemetry';

const isLocalPrivateHost = (hostname: string): boolean => {
  if (hostname === 'localhost' || hostname === '127.0.0.1') return true;
  if (!/^(?:\d{1,3}\.){3}\d{1,3}$/.test(hostname)) return false;
  const octets = hostname.split('.').map(Number);
  if (octets.some((part) => part < 0 || part > 255)) return false;
  return octets[0] === 10
    || (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31)
    || (octets[0] === 192 && octets[1] === 168);
};

const cppString = (value: string): string => `"${value
  .replaceAll('\\', '\\\\')
  .replaceAll('"', '\\"')
  .replaceAll('\r', '\\r')
  .replaceAll('\n', '\\n')
  .replaceAll('\t', '\\t')}"`;

const validate = (config: ArduinoFirmwareConfig, provisioning: IoTProvisioning): { telemetryUrl: string; rootCa: string } => {
  if (!config.wifiSsid.trim()) throw new Error('Enter the Wi-Fi network name.');
  if (!config.wifiPassword) throw new Error('Enter the Wi-Fi password.');
  let api: URL;
  try { api = new URL(config.apiBaseUrl.trim()); }
  catch { throw new Error('Enter a valid API origin for the selected connection mode.'); }
  if (api.username || api.password || (api.pathname !== '/' && api.pathname !== '') || api.search || api.hash) {
    throw new Error('Enter an API origin only, without a path, query, or credentials.');
  }

  let rootCa = '';
  if (config.apiMode === 'LOCAL_DEVELOPMENT') {
    if (api.protocol !== 'http:' || !isLocalPrivateHost(api.hostname) || api.port !== '8080') {
      throw new Error('Local Development HTTP is limited to localhost or a private IPv4 address on port 8080. Public HTTP origins are blocked.');
    }
  } else {
    if (api.protocol !== 'https:') {
      throw new Error('Production mode requires an HTTPS API origin.');
    }
    if (!/^-----BEGIN CERTIFICATE-----[\s\S]+-----END CERTIFICATE-----\s*$/.test(config.rootCaPem.trim())) {
      throw new Error('Paste the trusted HTTPS root CA certificate in PEM format.');
    }
    rootCa = config.rootCaPem.trim().replaceAll('\\', '\\\\').replaceAll('"', '\\"').replaceAll('\r', '').replaceAll('\n', '\\n"\n  "');
  }
  if (!Number.isInteger(config.dryAdc) || config.dryAdc < 0 || config.dryAdc > 4095
      || !Number.isInteger(config.wetAdc) || config.wetAdc < 0 || config.wetAdc > 4095
      || config.dryAdc === config.wetAdc) {
    throw new Error('Dry and wet ADC calibration values must be different integers from 0 to 4095.');
  }
  if (!/^[A-Za-z0-9._:-]{1,100}$/.test(provisioning.deviceId) || !provisioning.deviceSecret.trim()) {
    throw new Error('The one-time device provisioning details are invalid.');
  }
  if (provisioning.endpoint !== TELEMETRY_PATH) {
    throw new Error(`The registered device endpoint is not the supported telemetry route (${TELEMETRY_PATH}).`);
  }
  return { telemetryUrl: `${api.origin}${TELEMETRY_PATH}`, rootCa };
};

export const generateArduinoFirmware = (config: ArduinoFirmwareConfig, provisioning: IoTProvisioning): string => {
  const { telemetryUrl, rootCa } = validate(config, provisioning);
  const isLocalDevelopment = config.apiMode === 'LOCAL_DEVELOPMENT';
  const clientInclude = isLocalDevelopment ? '#include <WiFiClient.h>' : '#include <WiFiClientSecure.h>';
  const rootCaDefinition = isLocalDevelopment ? '' : `static const char ROOT_CA[] =\n  "${rootCa}";`;
  const localWarning = isLocalDevelopment
    ? ' * SECURITY WARNING: LOCAL DEVELOPMENT ONLY. HTTP exposes device credentials and telemetry in plaintext; use only on a trusted private LAN.\n'
    : '';
  const httpClientSetup = isLocalDevelopment
    ? '    WiFiClient client;\n    if (!http.begin(client, API_URL)) {'
    : '    WiFiClientSecure tls;\n    tls.setCACert(ROOT_CA);\n    if (!http.begin(tls, API_URL)) {';
  return `/*
 * AgroAI Automatic IoT Field firmware for ESP32 DevKit.
 *
 * Sensitive file: contains Wi-Fi credentials and the device secret. Keep it private.
 * If this file is exposed, revoke/replace the device in AgroAI immediately.
${localWarning} *
 *
 * Wiring: DHT11 DATA -> GPIO 4; FC-28 AO -> GPIO 34; connect common GND.
 * Check the FC-28 output voltage: ESP32 GPIO34 must never receive more than 3.3V.
 *
 * Arduino IDE setup:
 * 1. Install "esp32 by Espressif Systems" in Boards Manager; select "ESP32 Dev Module".
 * 2. Install "DHT sensor library" by Adafruit and "Adafruit Unified Sensor" in Library Manager.
 * 3. Install "ArduinoJson" (major version 7) in Library Manager.
 * 4. Save this file as AgroAI_ESP32.ino, select the ESP32 board and serial port, then Upload.
 * 5. Open Serial Monitor at 115200 baud. Calibrate dry/wet ADC values for your own probe.
 *
 * Telemetry contract: POST /api/v1/iot/telemetry, Authorization: Device <id>.<secret>,
 * JSON sampleId, observedAt, temperatureCelsius, relativeHumidityPercent,
 * soilMoisturePercent, dht11Healthy, soilSensorHealthy. Accepted response must report
 * success=true and acceptedReadings=3. No values are fabricated or sent for invalid sensors.
 */
#include <Arduino.h>
#include <WiFi.h>
${clientInclude}
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <DHT.h>
#include <time.h>

static const char WIFI_SSID[] = ${cppString(config.wifiSsid)};
static const char WIFI_PASSWORD[] = ${cppString(config.wifiPassword)};
static const char API_URL[] = ${cppString(telemetryUrl)};
static const char DEVICE_ID[] = ${cppString(provisioning.deviceId)};
static const char DEVICE_SECRET[] = ${cppString(provisioning.deviceSecret)};
${rootCaDefinition}

static constexpr uint8_t DHT_PIN = 4;
static constexpr uint8_t SOIL_PIN = 34;
static constexpr uint32_t SAMPLE_INTERVAL_MS = 20000;
static constexpr uint32_t WIFI_RETRY_MS = 10000;
static constexpr uint8_t MAX_HTTP_ATTEMPTS = 3;
static constexpr int FC28_DRY_ADC = ${config.dryAdc};
static constexpr int FC28_WET_ADC = ${config.wetAdc};
DHT dht(DHT_PIN, DHT11);
uint32_t lastSampleAt = 0;
uint32_t sampleSequence = 0;
uint32_t lastWifiAttempt = 0;
String pendingSampleId;
String pendingPayload;

void connectWiFi() {
  if (WiFi.status() == WL_CONNECTED) return;
  const uint32_t now = millis();
  if (lastWifiAttempt != 0 && now - lastWifiAttempt < WIFI_RETRY_MS) return;
  lastWifiAttempt = now;
  Serial.println("Connecting to Wi-Fi...");
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
}

String newSampleId() {
  const uint64_t chip = ESP.getEfuseMac();
  char id[64];
  snprintf(id, sizeof(id), "%08lx-%08lx-%08lx-%lu",
           (unsigned long)(chip >> 32), (unsigned long)chip,
           (unsigned long)esp_random(), (unsigned long)++sampleSequence);
  return String(id);
}

bool submitPendingSample() {
  if (pendingSampleId.isEmpty() || pendingPayload.isEmpty()) return true;
  for (uint8_t attempt = 1; attempt <= MAX_HTTP_ATTEMPTS; ++attempt) {
    if (WiFi.status() != WL_CONNECTED) {
      connectWiFi();
      delay(250);
      continue;
    }
    HTTPClient http;
${httpClientSetup}
      Serial.println("HTTP request setup failed");
      delay(500 * attempt);
      continue;
    }
    http.setTimeout(10000);
    http.addHeader("Content-Type", "application/json");
    String authorization = String("Device ") + DEVICE_ID + "." + DEVICE_SECRET;
    http.addHeader("Authorization", authorization);
    const int status = http.POST(pendingPayload);
    String responseBody = status > 0 ? http.getString() : String();
    http.end();

    JsonDocument response;
    const DeserializationError parseError = deserializeJson(response, responseBody);
    const bool accepted = status == 200 && !parseError
      && response["success"].as<bool>()
      && response["data"]["sampleId"].as<String>() == pendingSampleId
      && response["data"]["acceptedReadings"].as<int>() == 3;
    if (accepted) {
      Serial.printf("Telemetry accepted: %s\\n", pendingSampleId.c_str());
      pendingSampleId = "";
      pendingPayload = "";
      return true;
    }
    Serial.printf("Telemetry attempt %u failed (HTTP %d); retrying same sample ID\\n", attempt, status);
    delay(500 * attempt);
  }
  Serial.printf("Sample not confirmed; retaining sample for retry: %s\\n", pendingSampleId.c_str());
  return false;
}

void takeSample() {
  const float temperature = dht.readTemperature();
  const float humidity = dht.readHumidity();
  if (!isfinite(temperature) || !isfinite(humidity)
      || temperature < -20.0f || temperature > 60.0f
      || humidity < 0.0f || humidity > 100.0f) {
    Serial.println("DHT11 returned an invalid reading; telemetry skipped");
    return;
  }
  uint32_t adcSum = 0;
  for (uint8_t i = 0; i < 32; ++i) {
    adcSum += analogRead(SOIL_PIN);
    delay(5);
  }
  const int raw = (int)(adcSum / 32);
  if (raw < 0 || raw > 4095 || FC28_DRY_ADC == FC28_WET_ADC) {
    Serial.println("FC-28 ADC/calibration invalid; telemetry skipped");
    return;
  }
  const float moisture = constrain(
    100.0f * ((float)FC28_DRY_ADC - raw) / ((float)FC28_DRY_ADC - FC28_WET_ADC),
    0.0f, 100.0f);
  Serial.printf("DHT11 %.1f C, %.1f%% RH; FC-28 raw %d -> %.1f%%\\n",
                temperature, humidity, raw, moisture);
  const time_t now = time(nullptr);
  if (now < 1700000000) {
    Serial.println("Clock is not synchronized; telemetry skipped");
    return;
  }
  struct tm utc;
  gmtime_r(&now, &utc);
  char observedAt[25];
  strftime(observedAt, sizeof(observedAt), "%Y-%m-%dT%H:%M:%SZ", &utc);
  JsonDocument payload;
  pendingSampleId = newSampleId();
  payload["sampleId"] = pendingSampleId;
  payload["observedAt"] = observedAt;
  payload["temperatureCelsius"] = temperature;
  payload["relativeHumidityPercent"] = humidity;
  payload["soilMoisturePercent"] = moisture;
  payload["dht11Healthy"] = true;
  payload["soilSensorHealthy"] = true;
  serializeJson(payload, pendingPayload);
  submitPendingSample();
}

void setup() {
  Serial.begin(115200);
  delay(100);
  dht.begin();
  analogReadResolution(12);
  analogSetPinAttenuation(SOIL_PIN, ADC_11db);
  WiFi.setAutoReconnect(true);
  connectWiFi();
  configTime(0, 0, "pool.ntp.org", "time.google.com");
  Serial.println("AgroAI ESP32 firmware started; 20-second sampling enabled");
}

void loop() {
  connectWiFi();
  const uint32_t now = millis();
  if (lastSampleAt == 0 || now - lastSampleAt >= SAMPLE_INTERVAL_MS) {
    lastSampleAt = now;
    if (pendingSampleId.length() > 0) submitPendingSample();
    else takeSample();
  }
  delay(100);
}
`;
};
