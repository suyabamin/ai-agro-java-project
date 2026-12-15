# Architecture Decision Records (ADR)

Record material technical decisions here. Do not silently change an approved decision.

## ADR template
### ADR-XXX: Title
- Status: Proposed / Accepted / Superseded
- Date:
- Context:
- Decision:
- Alternatives:
- Consequences:
- Follow-up:

## ADR-001: Use Firestore as application database
- Status: Accepted
- Context: The project selected Firebase/Firestore rather than MySQL.
- Decision: Use Cloud Firestore as the primary application document database.
- Consequences: Design around collections/documents, query patterns, indexes, and denormalization. Do not assume relational joins.

## ADR-002: Separate AI service
- Status: Accepted
- Context: Main application backend is Java/Spring Boot; ML tooling is Python-oriented.
- Decision: Keep AI processing in a Python FastAPI service and call it from Spring Boot.
- Consequences: Define service contracts, timeouts, security, and failure handling.

## ADR-003: Image storage provider
- Status: Proposed
- Context: Crop images should use an external free/low-cost image bucket.
- Decision: Provider not selected.
- Consequences: Compare free-tier limits, access control, signed URLs, retention, and terms before selection.

## ADR-004: Permanent Field Data Upload & Disease Detection History
- Status: Accepted
- Date: 2026-12-12
- Context: AgroAI farmers and owners need permanent, field-isolated history for both "Upload Agricultural Field Data" submissions (telemetry batches, monitoring readings, field photos) and leaf disease detections including full research evidence and English/Bangla advice.
- Decision:
  1. Introduce a backend-only `field_upload_history` Firestore collection indexed by `(farmId, fieldId, createdAtEpochMs)` with optional `destination` and `dataType` filters, written idempotently ONLY after underlying storage or telemetry persistence succeeds.
  2. Resolve all field references canonically via `MonitoringAuthorizationService.requireMatchingField` (`{farmId}--{localFieldId}`) and enforce farm membership or active field assignment server-side on every list, detail, and image/file content endpoint.
  3. Strip internal `storageKey` and `imageStorageKey` from serialized HTTP JSON responses while preserving them in Firestore and streaming media exclusively through authenticated backend endpoints (`/uploads/{recordId}/content` and `/disease-detections/{detectionId}/image`).
  4. Enrich `ai_analysis_results` disease records with `fieldName`, `cropType`, `originalFilename`, `uploaderRole`, and snapshot structured bilingual recommendation payloads (`englishRecommendations`, `banglaRecommendations`, `researchStatus`) without altering AI predictions on research failure.
- Consequences: No automatic TTL or deletion is applied; users access unified 3-tab histories (`Field Data`, `Disease Detection`, `Research & Advice`) from both Farmer and Owner Field Dashboards and dedicated Disease Detection Details pages.

## ADR-005: Field-bound ESP32 device authentication
- Status: Accepted
- Date: 2026-12-15
- Context: Automatic IoT Fields require an independent device credential and must not trust a device-supplied farm or field ID.
- Decision:
  1. Keep the existing field creation endpoint regular by default and use an explicit Automatic IoT Field route.
  2. Assign one active device registration to the canonical field. Use a random 256-bit secret, return it only in the create/replace response, and persist only a BCrypt hash.
  3. Authenticate `POST /api/v1/iot/telemetry` with a device authorization header independent of Firebase owner login. Resolve farm and field only from the server-side registration and verify the field is active and `AUTOMATIC_IOT`.
  4. Reuse the established soil telemetry and activity storage, validation, IDs and field-scoped readers. Device and binding documents are Admin SDK only and denied to clients by Rules.
  5. Keep registration separate from connectivity; backend last-seen time and sensor health describe received data.
  6. Do not trigger tabular AI with incomplete sensor inputs. Current inference requires eight actual measurements; v1 device readings provide three.
  7. Make field/device creation recoverable: reserve as `PENDING` (non-authenticating), create the field, then activate the device. Cancel on request failure; allow abandoned pending reservations to be reclaimed after five minutes; expose owner replacement when a crash leaves a field with an incomplete registration.
- Consequences: Revocation/replacement rotates the secret. Device ingestion never accepts body-supplied field identity. V1 hardware will not create complete tabular predictions without additional valid evidence. Registration is a recoverable saga rather than one cross-domain Firestore transaction.
