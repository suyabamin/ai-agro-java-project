#include <Arduino.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <DHT.h>
#include <time.h>
#include <cstring>

#if __has_include("secrets.h")
#include "secrets.h"
#else
#warning "Copy include/secrets.example.h to include/secrets.h and configure this device before use."
#define AGROAI_WIFI_SSID ""
#define AGROAI_WIFI_PASSWORD ""
#define AGROAI_API_BASE_URL "https://configure-agroai-host.invalid"
#define AGROAI_TELEMETRY_PATH "/api/v1/iot/telemetry"
#define AGROAI_DEVICE_ID "unprovisioned"
#define AGROAI_DEVICE_SECRET ""
static const char AGROAI_ROOT_CA[] PROGMEM = "";
#define FC28_DRY_ADC 3000
#define FC28_WET_ADC 1300
#endif

#ifndef AGROAI_SAMPLE_INTERVAL_MS
#define AGROAI_SAMPLE_INTERVAL_MS 20000UL
#endif

namespace {
constexpr uint8_t DHT_PIN = 4;
constexpr uint8_t FC28_ADC_PIN = 34; // ADC1 input; usable while Wi-Fi is active.
constexpr uint32_t SAMPLE_INTERVAL_MS = AGROAI_SAMPLE_INTERVAL_MS;
constexpr uint32_t WIFI_RETRY_MS = 10'000;
constexpr uint8_t ADC_SAMPLE_COUNT = 32;
constexpr uint16_t HTTP_TIMEOUT_MS = 8'000;

DHT dht(DHT_PIN, DHT11);
uint32_t nextSampleAt = 0;
uint32_t lastWifiAttemptAt = 0;
uint32_t sampleSequence = 0;

bool credentialsConfigured() {
  return strlen(AGROAI_WIFI_SSID) > 0 && strlen(AGROAI_DEVICE_ID) > 0 &&
         strlen(AGROAI_DEVICE_SECRET) > 0 && strlen(AGROAI_ROOT_CA) > 0 &&
         String(AGROAI_API_BASE_URL).startsWith("https://") &&
         String(AGROAI_WIFI_SSID) != "YOUR_WIFI_SSID" &&
         String(AGROAI_DEVICE_ID) != "dev_replace_with_provisioned_id" &&
         String(AGROAI_DEVICE_SECRET) != "replace_with_one_time_device_secret" &&
         String(AGROAI_API_BASE_URL) != "https://YOUR_AGROAI_HOST" &&
         strstr(AGROAI_ROOT_CA, "PASTE_THE_TRUSTED_ROOT_CA") == nullptr;
}

void connectWiFi() {
  if (WiFi.status() == WL_CONNECTED || millis() - lastWifiAttemptAt < WIFI_RETRY_MS) return;
  lastWifiAttemptAt = millis();
  Serial.printf("Wi-Fi reconnect attempt (status=%d)\n", WiFi.status());
  WiFi.disconnect();
  WiFi.begin(AGROAI_WIFI_SSID, AGROAI_WIFI_PASSWORD);
}

bool synchronizeClock() {
  configTime(0, 0, "pool.ntp.org", "time.google.com");
  struct tm timeInfo;
  for (uint8_t attempt = 0; attempt < 15; ++attempt) {
    if (getLocalTime(&timeInfo, 500) && timeInfo.tm_year >= (2024 - 1900)) return true;
  }
  Serial.println("NTP time unavailable; sample skipped to avoid an untrusted timestamp.");
  return false;
}

String observedAtUtc() {
  struct tm timeInfo;
  if (!getLocalTime(&timeInfo, 100)) return String();
  char value[25];
  strftime(value, sizeof(value), "%Y-%m-%dT%H:%M:%SZ", &timeInfo);
  return String(value);
}

uint16_t readSoilAdcAverage() {
  uint32_t sum = 0;
  for (uint8_t i = 0; i < ADC_SAMPLE_COUNT; ++i) {
    sum += analogRead(FC28_ADC_PIN);
    delay(4);
  }
  return static_cast<uint16_t>(sum / ADC_SAMPLE_COUNT);
}

float moisturePercentFromAdc(uint16_t adc) {
  const int dry = FC28_DRY_ADC;
  const int wet = FC28_WET_ADC;
  if (dry == wet) return NAN;
  float percent = 100.0f * (static_cast<float>(dry) - static_cast<float>(adc)) /
                  (static_cast<float>(dry) - static_cast<float>(wet));
  return constrain(percent, 0.0f, 100.0f);
}

String makeSampleId() {
  const uint64_t chip = ESP.getEfuseMac();
  const time_t epoch = time(nullptr);
  char value[64];
  snprintf(value, sizeof(value), "%08lx-%llx-%08lx-%lu", static_cast<unsigned long>(epoch),
           static_cast<unsigned long long>(chip & 0xFFFFFFFFFFFFULL),
           static_cast<unsigned long>(esp_random()),
           static_cast<unsigned long>(++sampleSequence));
  return String(value);
}

bool transmitSample(const String& payload, const String& sampleId) {
  WiFiClientSecure tlsClient;
  tlsClient.setCACert(AGROAI_ROOT_CA); // Certificate and host validation stay enabled.
  tlsClient.setTimeout(HTTP_TIMEOUT_MS);

  const String url = String(AGROAI_API_BASE_URL) + AGROAI_TELEMETRY_PATH;
  for (uint8_t attempt = 1; attempt <= 3; ++attempt) {
    if (WiFi.status() != WL_CONNECTED) return false;
    HTTPClient http;
    http.setTimeout(HTTP_TIMEOUT_MS);
    if (!http.begin(tlsClient, url)) {
      Serial.println("HTTPS setup failed; verify host and configured root CA.");
      return false;
    }
    http.addHeader("Content-Type", "application/json");
    const String auth = String("Device ") + AGROAI_DEVICE_ID + "." + AGROAI_DEVICE_SECRET;
    http.addHeader("Authorization", auth);
    const int code = http.POST(payload);
    http.end();
    if (code >= 200 && code < 300) {
      Serial.printf("Sample %s accepted (%d).\n", sampleId.c_str(), code);
      return true;
    }
    Serial.printf("Sample %s transmit attempt %u returned %d.\n", sampleId.c_str(), attempt, code);
    if (code >= 400 && code < 500) return false; // Invalid/revoked provisioning needs owner action.
    if (attempt < 3) delay(400U * attempt);       // Keep the same sampleId across safe retries.
  }
  return false;
}

void sampleAndSend() {
  if (!credentialsConfigured()) {
    Serial.println("Device is not provisioned. Configure local secrets.h; no credentials are printed.");
    return;
  }
  connectWiFi();
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("Wi-Fi unavailable; readings not sent.");
    return;
  }

  const float temperature = dht.readTemperature();
  const float humidity = dht.readHumidity();
  const bool dhtHealthy = isfinite(temperature) && isfinite(humidity) &&
                          temperature >= -20.0f && temperature <= 60.0f &&
                          humidity >= 0.0f && humidity <= 100.0f;
  const uint16_t adc = readSoilAdcAverage();
  const float moisture = moisturePercentFromAdc(adc);
  const bool soilHealthy = isfinite(moisture) && adc <= 4095;
  const String timestamp = observedAtUtc();
  if (timestamp.isEmpty() && !synchronizeClock()) return;
  const String observedAt = observedAtUtc();
  const String sampleId = makeSampleId();

  JsonDocument document;
  document["sampleId"] = sampleId;
  document["observedAt"] = observedAt;
  if (dhtHealthy) {
    document["temperatureCelsius"] = temperature;
    document["relativeHumidityPercent"] = humidity;
  } else {
    document["temperatureCelsius"] = nullptr;
    document["relativeHumidityPercent"] = nullptr;
  }
  if (soilHealthy) document["soilMoisturePercent"] = moisture;
  else document["soilMoisturePercent"] = nullptr;
  document["dht11Healthy"] = dhtHealthy;
  document["soilSensorHealthy"] = soilHealthy;

  String payload;
  serializeJson(document, payload);
  Serial.printf("Sample %s: DHT=%s, FC28=%s, ADC=%u\n", sampleId.c_str(),
                dhtHealthy ? "healthy" : "error", soilHealthy ? "healthy" : "error", adc);
  if (!dhtHealthy || !soilHealthy) Serial.println("Sensor validation failed; backend will record health and reject readings.");
  const bool sent = transmitSample(payload, sampleId);
  if (!sent) Serial.println("Sample was not accepted; it will not be assigned a fabricated value.");
}
} // namespace

void setup() {
  Serial.begin(115200);
  delay(100);
  dht.begin();
  analogReadResolution(12);
  analogSetPinAttenuation(FC28_ADC_PIN, ADC_11db);
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  Serial.println("AgroAI ESP32 V1 starting. Keep AO within 3.3V; sensor calibration is site-specific.");
  if (credentialsConfigured()) {
    WiFi.begin(AGROAI_WIFI_SSID, AGROAI_WIFI_PASSWORD);
    synchronizeClock();
  }
  nextSampleAt = millis();
}

void loop() {
  connectWiFi();
  if (static_cast<int32_t>(millis() - nextSampleAt) >= 0) {
    nextSampleAt = millis() + SAMPLE_INTERVAL_MS;
    sampleAndSend();
  }
  delay(50);
}
