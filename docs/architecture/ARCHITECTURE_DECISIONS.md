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
