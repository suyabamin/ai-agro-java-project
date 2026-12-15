# API Documentation — Initial Contract

Base path: `/api/v1` for Spring Boot. JSON unless stated otherwise.

## Health endpoints
### GET /api/v1/health
Returns application health/version without exposing infrastructure secrets.

### GET /api/v1/health/firebase
Performs a safe diagnostic. Distinguish configuration present, SDK initialization, and actual Firestore operation. Do not expose credential contents.

### GET /api/v1/health/ai
Calls the configured AI service health endpoint with a timeout and returns dependency status.

## AI service
- `GET /health`
- `GET /api/v1/health`

## Response conventions
Success and error bodies should be consistent. Suggested success shape:
```json
{
  "success": true,
  "data": {},
  "message": "Request completed",
  "requestId": "correlation-id"
}
```

Suggested error shape:
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request could not be validated"
  },
  "requestId": "correlation-id"
}
```

Do not expose stack traces, secrets, internal paths, or sensitive data.

## Authentication
Protected endpoints require a Firebase ID token in the Authorization Bearer header. The backend verifies it and derives the UID. Never accept a caller-supplied UID as authentication proof.

## Future endpoint groups
- `/auth` and `/users`
- `/farms` and `/fields`
- `/jobs` and `/applications`
- `/assignments`
- `/conversations` and `/messages`
- `/telemetry`
- `/field-images` and `/analysis`
- `/irrigation-plans`
- `/payments` and `/reviews`

Detailed request schemas must be written alongside implementation and tests.
# Milestone 6: field monitoring API

All endpoints below are under `/api/v1/farms/{farmId}/fields/{fieldId}/monitoring` and require a Firebase bearer token. Reads require active account plus active farm membership or active field assignment. Writes require active owner/manager membership or an active assigned farmer with existing telemetry permission. Field/farm must be ACTIVE. Mutations also require a token revocation check. IDs in the body are never used as proof of authorization.

| Method and path | Request | Behavior |
|---|---|---|
| `POST /images` | multipart `file`, optional category (`CROP`, `LEAF`, `FRUIT`, `STEM`, `OTHER`) | Validates/decodes PNG or JPEG, re-encodes bytes, stores privately and returns metadata. Max 8 MiB, 64–10,000 px per side, 16 MP. |
| `GET /images?cursor=&size=` | cursor pagination, size 1–100 (default 25) | Field-scoped metadata page. |
| `GET /images/{imageId}` | — | Metadata only. |
| `GET /images/{imageId}/content` | — | Authorized bytes, attachment disposition and `nosniff`. |
| `DELETE /images/{imageId}` | — | Owner/manager only; tombstones metadata and removes stored bytes. |
| `POST /telemetry` | measurementType, value, unit, observedAt, source; optional sensorId/clientEventId | Validates units/time/ranges; preserves out-of-range value with warning; idempotent with event ID. |
| `GET /telemetry/latest` | — | Latest stored measurement per type. |
| `GET /telemetry?cursor=&size=&measurementType=&fromEpochMs=&toEpochMs=` | query filters | Newest-first bounded page. |
| `GET /disease-availability` | — | Authenticated backend proxy reports `MODEL_UNAVAILABLE`, service unavailable, or registered model name/version. |
| `POST /disease-analyses?imageId=` | optional `Idempotency-Key` header | Runs backend-only AI call; stores `MODEL_UNAVAILABLE`, `COMPLETED`, or `FAILED`. No fake result. |
| `GET /disease-analyses[/{analysisId}]` | — | Retrieves analysis records. |
| `POST /agricultural-analyses` | — | Persists evidence summary; no disease diagnosis. |
| `POST /irrigation-plans` | — | Creates sourced threshold comparison or `INSUFFICIENT_DATA`; no water volume without sufficient inputs. |
| `GET /irrigation-plans[/{planId}]` | — | Retrieves plans. |
| `PATCH /irrigation-plans/{planId}/status` | status and optional note | Owner/manager lifecycle transition. |
| `GET /history?cursor=&size=&eventType=&fromEpochMs=&toEpochMs=` / `GET /history/{activityId}` | — | Field-scoped filtered activity pages and detail. |

Responses are wrapped in the existing `ApiResponse`; pages include `items`, `nextCursor`, `hasNext`, and `pageSize`. Validation errors return 400, authorization errors 403, unknown resources 404, persistence/storage failures 5xx. The API has no independent rate limiter. Disease service errors do not produce predictions; missing model is a persisted explicit unavailable status. `ai model/README.md` defines model upload/registration and input contract.

# Permanent Field History & Disease Detection Endpoints

Base path: `/api/v1/farms/{farmId}/fields/{fieldId}` (same Firebase Bearer authentication and server-side farm membership / active field assignment checks; `(farmId, fieldId)` and `(farmId, fieldId, recordId)` ownership verified on every call; internal `storageKey` / `imageStorageKey` stripped from JSON payloads):

| Method and path | Request / Query | Behavior |
|---|---|---|
| `GET /uploads` | `cursor`, `size`, `destination`, `dataType`, `fromEpochMs`, `toEpochMs` | Returns newest-first paginated permanent upload history records for this field. |
| `GET /uploads/{recordId}` | — | Returns full upload history record details and linked metadata for this field. |
| `GET /uploads/{recordId}/content` | — | Streams original uploaded file bytes from private storage when the upload record has a file (`hasFile=true`). |
| `GET /disease-detections` | `cursor`, `size`, `fromEpochMs`, `toEpochMs` | Returns newest-first paginated disease detection history records for this field (alias/extension of `monitoring/disease-analyses` with date filtering and sanitized fields). |
| `GET /disease-detections/{detectionId}` | — | Returns complete historical detection details including AI output, linked research info, and English + Bangla recommendations without regenerating history. |
| `GET /disease-detections/{detectionId}/image` | — | Streams the permanent uploaded crop leaf image from private storage using the saved `imageStorageKey`. |

Existing `POST /monitoring/telemetry/batch` and `POST /monitoring/images` accept optional `Idempotency-Key` header and `destination` query parameter so retries never duplicate `field_upload_history` records and failed submissions never create `COMPLETED` records.

## Milestone 9 Automatic IoT Field APIs

All field management routes below require a Firebase user token and server-side farm authorization. Device telemetry uses a separate credential path.

| Method and path | Request / behavior |
|---|---|
| `POST /api/v1/farms/{farmId}/fields/automatic-iot` | Same validated `CreateFieldRequest` as regular creation. Reserves a non-authenticating `PENDING` device, creates `source: AUTOMATIC_IOT`, then activates the registration. Returns `{field, provisioning}` with device ID, 256-bit secret, endpoint and 20-second interval. Failed requests cancel the pending reservation; abandoned pending reservations may be reclaimed after five minutes. |
| `GET /api/v1/farms/{farmId}/fields/{fieldId}/iot-device` | Active farm member reads sanitized registration, connection (`REGISTERED`, `CONNECTED`, `STALE`, `DISCONNECTED`) and recovery (`RECOVERY_REQUIRED`) status, last seen and sensor health. No secret/hash is returned. |
| `POST /api/v1/farms/{farmId}/fields/{fieldId}/iot-device/replace` | Farm owner replaces/re-provisions the device, including recovery from incomplete registration. Previous credential is revoked; the new secret appears once in the response. |
| `DELETE /api/v1/farms/{farmId}/fields/{fieldId}/iot-device` | Farm owner revokes the bound device. |
| `POST /api/v1/iot/telemetry` | Device credential in `Authorization: Device <deviceId>.<secret>`. JSON has `sampleId`, `observedAt`, `temperatureCelsius`, `relativeHumidityPercent`, `soilMoisturePercent`, `dht11Healthy`, and `soilSensorHealthy`. No farm or field IDs are accepted. Backend resolves binding and persists three readings through the existing `SoilTelemetryService`. Sensor fault flags cause readings to be rejected while sensor health/last-seen is updated. |

The endpoint is permit-listed at the HTTP security layer only so the device header can reach its dedicated verifier; it does not accept anonymous telemetry. Unrecognized, pending, revoked, mismatched, invalid, out-of-range, future-dated, or inactive-field samples are rejected. Each measurement event ID incorporates the registered device and sample ID. Status is `CONNECTED` at <=90 seconds, `STALE` at <=5 minutes, otherwise `DISCONNECTED`; a registered device with no received sample is `REGISTERED`.

### IoT sample request
```json
{
  "sampleId": "chip-epoch-random-sequence",
  "observedAt": "2026-12-15T12:00:00Z",
  "temperatureCelsius": 25.2,
  "relativeHumidityPercent": 71.0,
  "soilMoisturePercent": 42.5,
  "dht11Healthy": true,
  "soilSensorHealthy": true
}
```

V1's three readings do not satisfy current tabular AI's eight-input contract. Ingestion does not fabricate missing N/P/K, pH or rainfall values and does not claim an automatic AI prediction from an incomplete sample.
