# AgroAI System Architecture

## 1. Architectural style
A modular monorepo with three independently runnable applications:
- React frontend
- Spring Boot business backend
- FastAPI AI service

Firebase provides identity and document storage. Crop image bytes use a provider-neutral `ImageStorage` port; a private local adapter is available only in dev/test. Production image storage remains unconfigured until a provider is selected.

## 2. Request flow
1. User interacts with React.
2. React sends HTTPS requests to Spring Boot.
3. For authenticated requests, the client supplies a Firebase ID token.
4. Spring Boot verifies the token and derives the authenticated UID.
5. Backend authorization checks farm membership, field assignment, and resource scope.
6. Backend services read/write Firestore using trusted server credentials.
7. For AI processing, backend calls FastAPI using configured service-to-service communication.
8. AI result is returned to backend, validated, and persisted with source references. Until a user-supplied, evaluated model is registered, the service returns `MODEL_UNAVAILABLE` with no class or confidence.

## 2.1 Automatic IoT Field request flow (Milestone 9)
1. An authenticated farm manager creates an IoT field through the separate automatic-IoT field route. Existing field creation remains the regular-field path by default.
2. Spring Boot reserves a `PENDING` device registration, creates the field, then transactionally activates the binding. The credential cannot authenticate before activation. A failed request cancels the reservation; a process crash leaves a non-authenticating pending state that can be reclaimed after five minutes or replaced from the field recovery UI. Firestore stores only the BCrypt hash and backend-only field binding.
3. ESP32 posts a sample using `Authorization: Device <deviceId>.<secret>` over HTTPS with Root CA validation in production. An explicitly selected local-development mode may use HTTP only for RFC1918 IPv4 origins on port 8080; it prints a plaintext security warning and does not require a Root CA. Public HTTP origins are rejected. The request body contains sensor data and a sample ID, never farm/field identity.
4. Spring Boot authenticates the device, resolves its binding, verifies the exact active IoT field through the existing monitoring authorization and field security services, validates the sample and passes its FC-28 soil-moisture reading through the existing `SoilTelemetryService` into `soil_telemetry` and `field_activity`.
5. Existing owner/farmer field-scoped telemetry queries and history display the readings. `lastSeenAt` and sensor health are attached to the device record; registration does not imply connectivity.
6. The current firmware sends only a real FC-28 soil-moisture reading; DHT11 is disabled. Tabular inference requires eight actual features, so this ingestion path does not fabricate missing values or trigger an incomplete inference.

## 3. Service responsibilities
### Frontend
Presentation, navigation, client-side validation for usability, API calls, and state management. Client-side checks are not security controls.

### Spring Boot
Authentication token verification, authorization, business rules, validation, orchestration, Firestore access, audit records, and API contract.

### FastAPI
Image preprocessing and model inference. It does not decide whether a user owns a farm or may access a field.

### Firebase
Authentication identity and Firestore document storage.

### Image storage
The `ImageStorage` interface stores/retrieves/deletes image bytes. Firestore stores opaque keys, metadata, checksums, and field relationships. Production provider selection is pending.

## 4. Security boundaries
- Admin SDK credentials remain server-side.
- Frontend never receives privileged credentials.
- Backend verifies tokens and authorizes every resource operation.
- AI service should not be publicly exposed without appropriate protection.
- Upload URLs and object access must follow a deliberate access policy.

## 5. Resilience
Use timeouts, bounded retries where safe, clear failure states, and idempotency for asynchronous submission workflows.

## 6. Open decisions
Production image storage provider, deployment platform, notification provider, and production observability stack remain undecided. AI service calls use a configured shared service key; model training/evaluation is user-owned future work.

Milestone 9 does not change the open Milestone 6 acceptance gate. IoT ingestion reuses Milestone 6 telemetry and history; complete prediction automation remains conditional on valid evidence satisfying the current model schema.
