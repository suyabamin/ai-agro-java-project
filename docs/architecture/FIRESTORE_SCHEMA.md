# Firestore Schema Proposal

This is a conceptual proposal, not a finalized deployed schema.

## users/{uid}
Profile display data, contact preferences, account status, created/updated timestamps. Do not store passwords.

## farms/{farmId}
Farm name, description, location at an appropriate precision, owner/member references or summary fields, visibility (`PUBLIC`/`PRIVATE`), status, timestamps.

## farm_members/{membershipId}
`farmId`, `userId`, contextual permissions, status, invited/created timestamps. Enforce uniqueness logically or through deterministic IDs.

## fields/{fieldId}
`farmId`, name, area and unit, crop metadata, status, timestamps.

## field_assignments/{assignmentId}
`farmId`, `fieldId`, `farmerId`, status, start/end dates, assignedBy, release reason. Preserve historical records; do not overwrite old assignment history.

## job_posts/{jobId}
`farmId`, owner UID, title, description, requirements, status, publication window.

## job_applications/{applicationId}
`jobId`, `farmId`, applicant UID, status, submittedAt, decision metadata.

## field_images/{submissionId}
`farmId`, `fieldId`, `submittedBy`, object key or controlled URL, content type, size, checksum if available, status, timestamps.

## ai_analysis_results/{resultId}
`submissionId`, `farmId`, `fieldId`, model name/version, predicted class, confidence data, evaluation/limitations metadata, createdAt.

## soil_telemetry/{readingId}
`farmId`, `fieldId`, submittedBy, metric, value, unit, observedAt, source, validation metadata.

## irrigation_plans/{planId}
`farmId`, `fieldId`, input references, recommendation, assumptions, status, model/rule version, createdAt.

## conversations/{conversationId} and messages
Conversation scope (application/farm/assignment), participants, status, timestamps. Messages reference conversation and sender. Enforce participant access server-side.

## payments/{paymentId}
Assignment/farm references, amount, currency, recorded status, recordedBy, recordedAt, note. A record is not proof of a transfer.

## farmer_reviews/{reviewId}
Assignment, reviewer, reviewed user, rating, text, timestamps, moderation status.

## activity_logs/{logId}
Actor, action, resource type/id, timestamp, safe metadata. Avoid secrets and message contents.

## Security warning
Firestore rules and backend authorization must be designed together. Admin SDK operations bypass Firestore Security Rules, so Spring Boot must enforce permissions itself.

## Automatic IoT Field additions (Milestone 9)

### fields/{canonicalFieldId}
Existing field data plus `source` (`REGULAR` or `AUTOMATIC_IOT`). Missing source on legacy documents maps to `REGULAR`.

### iot_devices/{deviceId} (backend-only)
`deviceId`, `farmId`, canonical `fieldId`, `secretHash` (BCrypt only), `status` (`PENDING`/`ACTIVE`/`REVOKED`/`FAILED`/`ABANDONED`), `registeredAt`, nullable `activatedAt`, `lastSeenAt`, `revokedAt`, and `sensorHealth` by component. Only `ACTIVE` credentials authenticate. Preparation and activation/cancellation are separate recoverable steps around field creation; pending reservations can be reclaimed after five minutes, and failed activation can be repaired by owner replacement. Never return `secretHash` in API responses. The one-time raw secret is returned only by authenticated field creation/replacement.

### iot_device_bindings/{bindingId} (backend-only)
Deterministic opaque ID from the farm and canonical field pair, with `farmId`, `fieldId`, `deviceId`, and `active`. This binding enforces one active device per field and lets ingestion resolve ownership without trusting request fields. Rules deny client reads and writes for both device collections; no collection query/index is required for the point document lookups.

### soil_telemetry/{readingId} (existing collection extension)
IoT readings reuse the established record shape (`farmId`, canonical `fieldId`, `submittedByUid` as `device:{deviceId}`, sensor ID, measurement/value/unit, observed and server ingestion times, `source: SENSOR`, validation status and sample-derived `clientEventId`). Each sample creates the existing field activity event. IDs are deterministic per field/device/sample/measurement so safe retries do not duplicate records.
# Milestone 6 monitoring collections

`field_images`, `soil_telemetry`, `ai_analysis_results`, `irrigation_plans`, and `field_activity` are backend-only collections. Firebase Rules explicitly deny client reads and writes. Each record carries `farmId`, `fieldId`, actor/reference identifiers, and epoch milliseconds for bounded newest-first cursor queries. Image bytes are not stored in Firestore. `firestore.indexes.json` defines required farm/field/time composites and the measurement-type telemetry query.

Image deletion tombstones the metadata before attempting private byte cleanup; cleanup failure is surfaced and may require storage reconciliation. Analysis history is append/create plus status updates; field activity records each transition. Retention and production storage lifecycle remain undecided. See `docs/reports/MILESTONE_6_DATA_MODEL_REPORT.md`.

# Permanent Field Upload & Disease History Additions

## field_upload_history/{recordId} (Backend-Only)
`recordId`, `farmId`, `fieldId` (canonical `{farmId}--{localFieldId}`), `fieldName`, `uploadedByUid`, `uploaderRole` (`OWNER`/`MANAGER`/`FARMER`), `sourceType` (`IMAGE`/`TELEMETRY_BATCH`/`TELEMETRY_SINGLE`), `dataType` (`Field Photo`/`Crop Health Data`/`Soil Telemetry Reading`), `originalFilename` (nullable), `contentType`, `fileSizeBytes` (nullable), `destination` (`Disease Detection`/`Monitoring`/`AI Analysis`/`Soil Telemetry`), `storageKey` (internal only, stripped from HTTP API responses), `imageId` (nullable), `hasFile`, `status` (`COMPLETED`/`PROCESSING`/`FAILED`), `metadata`, `uploadedAt`, `uploadedAtEpochMs`, `createdAt`, `createdAtEpochMs`.
Firestore Rules deny all direct client reads and writes. `firestore.indexes.json` defines newest-first composites on `(farmId, fieldId, createdAtEpochMs)` plus `destination` and `dataType` filter composites.

## ai_analysis_results/{analysisId} (Disease Detection Enrichments)
Existing fields plus `fieldName`, `cropType`, `originalFilename`, `uploaderRole`, `researchStatus` (`PENDING`/`PROCESSING`/`COMPLETED`/`PARTIALLY_COMPLETED`/`SKIPPED_HEALTHY`/`BLOCKED`/`FAILED`), and snapshot `researchReport` carrying `bengaliReport`, `advisory`, `sources`, `researchPapers`, `englishRecommendations`, and `banglaRecommendations`. Internal `imageStorageKey` stays in Firestore only and is stripped at the HTTP response boundary.
