#pragma once

// Copy to secrets.h, fill locally, and never commit secrets.h.
#define AGROAI_WIFI_SSID "YOUR_WIFI_SSID"
#define AGROAI_WIFI_PASSWORD "YOUR_WIFI_PASSWORD"
#define AGROAI_API_BASE_URL "https://YOUR_AGROAI_HOST"
#ifndef AGROAI_API_MODE
#define AGROAI_API_MODE AGROAI_MODE_PRODUCTION
#endif
#define AGROAI_TELEMETRY_PATH "/api/v1/iot/telemetry"
#define AGROAI_DEVICE_ID "dev_replace_with_provisioned_id"
#define AGROAI_DEVICE_SECRET "replace_with_one_time_device_secret"
#define AGROAI_SAMPLE_INTERVAL_MS 20000UL

// Production is the default. HTTPS requires the trusted Root CA below and never disables TLS validation.
#if AGROAI_API_MODE == AGROAI_MODE_PRODUCTION
static const char AGROAI_ROOT_CA[] PROGMEM = R"AGROAI_CA(
-----BEGIN CERTIFICATE-----
PASTE_THE_TRUSTED_ROOT_CA_CERTIFICATE_HERE
-----END CERTIFICATE-----
)AGROAI_CA";
#endif

// For LOCAL DEVELOPMENT only, change the API mode above to AGROAI_MODE_LOCAL_DEVELOPMENT and set an RFC1918 IPv4 API origin,
// for example "http://192.168.0.106:8080". Local HTTP is plaintext and is restricted in firmware to private IPv4:8080.
// No Root CA is needed or compiled into a local-development build. Never use this mode outside your trusted LAN.

// Calibrate against the actual module/soil. These are example ADC values only.
#define FC28_DRY_ADC 3000
#define FC28_WET_ADC 1300
