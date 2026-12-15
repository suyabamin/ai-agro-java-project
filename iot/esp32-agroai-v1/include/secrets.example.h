#pragma once

// Copy to secrets.h, fill locally, and never commit secrets.h.
#define AGROAI_WIFI_SSID "YOUR_WIFI_SSID"
#define AGROAI_WIFI_PASSWORD "YOUR_WIFI_PASSWORD"
#define AGROAI_API_BASE_URL "https://YOUR_AGROAI_HOST"
#define AGROAI_TELEMETRY_PATH "/api/v1/iot/telemetry"
#define AGROAI_DEVICE_ID "dev_replace_with_provisioned_id"
#define AGROAI_DEVICE_SECRET "replace_with_one_time_device_secret"
#define AGROAI_SAMPLE_INTERVAL_MS 20000UL

// Use the PEM CA certificate that validates the HTTPS certificate chain for your AgroAI host.
// Never replace TLS validation with setInsecure().
static const char AGROAI_ROOT_CA[] PROGMEM = R"AGROAI_CA(
-----BEGIN CERTIFICATE-----
PASTE_THE_TRUSTED_ROOT_CA_CERTIFICATE_HERE
-----END CERTIFICATE-----
)AGROAI_CA";

// Calibrate against the actual module/soil. These are example ADC values only.
#define FC28_DRY_ADC 3000
#define FC28_WET_ADC 1300
