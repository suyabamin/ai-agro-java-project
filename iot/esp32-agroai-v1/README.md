# AgroAI ESP32 V1

PlatformIO firmware for an ESP32 DevKit and FC-28 analog soil probe. DHT11 is disabled and is not needed.

## Wiring

| Part | ESP32 | Notes |
|---|---|---|
| FC-28 AO | GPIO 34 | ADC1 input; keep the pin at or below 3.3V. |
| FC-28 VCC | 3.3V if supported by the exact board | Some modules are designed for another supply. Verify AO voltage before connecting. |
| FC-28 GND | GND | Common ground. |

Module layouts vary. Use the labels printed on the actual board, not connector position alone. Never connect an analog output that can exceed the ESP32's safe input; add a suitable divider/conditioning circuit if required. Do not connect FC-28 DO for this firmware.

## Provisioning

1. Create an Automatic IoT Field in AgroAI and save its one-time device secret.
2. Copy `include/secrets.example.h` to `include/secrets.h` locally. The actual `secrets.h` is ignored by Git.
3. Fill Wi-Fi SSID/password, API host, device ID and device secret from provisioning.
4. Keep `AGROAI_API_MODE` at `AGROAI_MODE_PRODUCTION` for normal use. Set the HTTPS API origin and obtain the trusted Root CA certificate for that host; a missing/placeholder CA fails closed. TLS certificate and host validation are always enabled in production. Never use `setInsecure()`.
5. For local hardware testing only, explicitly select `AGROAI_MODE_LOCAL_DEVELOPMENT` and use a private IPv4 origin on port 8080, such as `http://192.168.0.106:8080`. This mode rejects public hosts, other ports, hostnames, and URL paths. It uses plaintext HTTP, so the device secret and telemetry are visible to other devices on that LAN; use a trusted network and switch back to production HTTPS afterward. Local mode does not require or compile a Root CA.
6. Calibrate `FC28_DRY_ADC` and `FC28_WET_ADC` from repeated readings for this exact sensor, soil and supply. The example values are not universal calibration.
7. Build/upload through PlatformIO and inspect serial diagnostics at 115200 baud. `pio run -e esp32dev` builds the production HTTPS configuration; `pio run -e esp32dev-local` compiles the local-development HTTP transport.

Do not place a Firebase Admin key, owner login/password, service account, or shared device secret in source control. Device registration secrets are unique per IoT field and stored as BCrypt hashes by the backend.

## Sampling and API contract

- Sampling/transmission target: 20 seconds (`SAMPLE_INTERVAL_MS`).
- Only the FC-28 analog input is sampled; its 32 ADC reads are averaged and mapped using local dry/wet calibration.
- The request contains exactly `sampleId`, `observedAt`, and `soilMoisturePercent`; invalid ADC/calibration values are skipped.
- Time is synchronized with NTP; no sample is sent if a trustworthy observation time is unavailable.
- Sample IDs include device chip identity, epoch, random bits and sequence. A retry reuses the same ID.
- The firmware posts to `/api/v1/iot/telemetry` using `Authorization: Device <deviceId>.<secret>`. Production uses validated HTTPS; the explicitly selected local mode uses HTTP only to private IPv4 origins on port 8080 and prints a security warning.
- Wi-Fi reconnects automatically. HTTP requests retry up to three times for transport/server failures; 4xx provisioning errors stop retries.
- The backend accepts one `SOIL_MOISTURE` record per sample and marks DHT11 as `DISABLED`; no temperature or humidity values are sent or inferred.

The backend stores accepted measurements in the existing field-scoped `soil_telemetry` collection and activity/history flow. The field dashboard reads that persisted telemetry through its existing latest-read query and refreshes it every 20 seconds. IoT samples do not currently trigger tabular inference: the AI contract requires eight real measurements, while this device sends only soil moisture.

## Build

```powershell
pio run
pio run --target upload
pio device monitor --baud 115200
```

Verified locally with PlatformIO for `esp32dev` and `esp32dev-local` (ESP32 Dev Module): both compile and link. Windows PnP found no ESP32/USB-serial device; upload, physical wiring voltage, calibration, Wi-Fi/HTTP(S) and live telemetry behavior remain unverified.
