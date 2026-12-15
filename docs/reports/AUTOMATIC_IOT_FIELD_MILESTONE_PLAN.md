# Automatic IoT Field — Milestone Plan

**Status:** IN PROGRESS (authorized 2026-12-15)  
**Milestone:** New independent milestone; does not alter Milestone 6 acceptance.

## Scope

Add an optional `AUTOMATIC_IOT` field workflow alongside regular fields. Each IoT field receives one field-bound ESP32 registration, secure device authentication, component wiring/status UI, and real DHT11 temperature/humidity and FC-28 soil moisture readings every 20 seconds. Device samples enter the existing field-scoped telemetry and history system. Existing regular field creation, manual uploads, dashboards, and AI behavior remain compatible.

## Dependency boundaries

- Depends on accepted farm/field identity and authorization infrastructure from Milestones 3–5. Existing field IDs and farm membership remain authoritative.
- Reuses Milestone 6 `soil_telemetry`, field upload history, activity, telemetry validation, and field dashboard sources. It does not create a parallel telemetry store.
- Milestone 6 acceptance remains open and its criteria/status are unchanged. This milestone neither accepts nor completes Milestone 6.
- AI integration is conditional: the current tabular inference requires N, P, K, temperature, humidity, pH, rainfall, and soil moisture. V1 sensors only provide temperature, humidity, and soil moisture. Therefore IoT samples may be ingested as evidence, but no inference may be triggered with fabricated/missing-as-real inputs. Disease model remains `MODEL_UNAVAILABLE` absent a registered model.
- Firebase Rules deny client access to monitoring/device data; Spring Boot Admin SDK code must authorize all field access. Device ingestion is a separate credential path, never a Firebase owner token.

## Audited architecture and decisions

1. Field creation currently uses `POST /api/v1/farms/{farmId}/fields`, `CreateFieldRequest`, `FieldService`, and `FirestoreFieldRepository`. Preserve this contract; add an IoT-specific creation route/service or a backward-compatible optional source discriminator.
2. Monitoring ingestion currently uses authenticated owner/farmer routes in `FieldMonitoringController` and `SoilTelemetryService`. They require an interactive Firebase principal and perform field authorization. Add a device-authenticated endpoint that resolves the field from the server-side device registration, then delegates validated observations to the existing telemetry persistence path without trusting caller farm/field IDs.
3. Stored measurement vocabulary/range validation must be reused. Verify accepted types/units for temperature, humidity, and FC-28 percentage before mapping sensor payloads; retain real sensor values and quality flags.
4. Existing telemetry idempotency uses a client event ID; device samples need a unique sample ID, uniqueness enforcement, server ingestion timestamp, and safe retry behavior.
5. Device secrets are generated server-side, shown only on a one-time retrieval path, and stored only as a strong hash. Device registration status is separate from connectivity; `lastSeenAt` drives connected/stale/disconnected status. Revocation and replacement invalidate the previous credential.
6. Firmware uses HTTPS certificate verification, Wi-Fi reconnection, bounded retry, configurable 20-second interval and dry/wet FC-28 calibration. No login credentials or admin keys are included.
7. AI analysis can be reviewed after ingestion integration; V1 must not call existing tabular inference unless every required feature exists as valid real evidence under the current mapping. No generated prediction is accepted as proof of model support.

## Implementation phases

### A. Audit and contracts
- Complete source audit for Firestore transaction/repository patterns, telemetry validation/idempotency/history, authorization, AI schema, frontend field creation/dashboard and deployment configuration.
- Record request/response, credential lifecycle, status semantics, failure/retry behavior, indexes/rules, and firmware provisioning contract.

### B. Backend device domain
- Add IoT source metadata without changing regular field behavior.
- Add registration/device repository and service; enforce one active device per IoT field and unique field-specific identity.
- Add one-time provisioning retrieval, rotate/revoke operations, device-auth filter/endpoint, server-side field association, sample validation, replay protection, `lastSeenAt`, and field-isolated persistence through existing telemetry service.
- Extend Rules/indexes only as required; device secrets and records remain backend-only.

### C. Frontend workflow
- Keep Regular Field flow intact and offer Automatic IoT as an additional choice.
- Create IoT field and navigate to its dashboard/connection panel.
- Show wiring, pin labels, voltage safety, device registration/connectivity/last data, real readings, history and provisioning configuration. Hide manual agricultural upload only for IoT field, without changing regular fields.

### D. Firmware
- Create `iot/esp32-agroai-v1/` PlatformIO project for ESP32 DevKit, DHT11 GPIO4 and FC-28 analog GPIO34.
- Implement validation, averaged ADC, calibration, sample IDs, verified HTTPS, 20-second configurable upload, reconnect/retry, and serial diagnostics.
- Document actual board/module label differences and ADC safety. Hardware results remain NOT TESTED unless hardware is available.

### E. Verification and closeout
- Add backend tests for credential lifecycle, auth, malformed/range-invalid data, replay, field association/isolation and legacy telemetry compatibility.
- Add frontend tests for both creation paths, source-specific upload behavior, status display and field isolation.
- Build firmware if PlatformIO toolchain/dependencies are locally available; report hardware checks separately.
- Run relevant regression suites; update API/schema/Rules/deployment docs, this plan, TASKS.md and MEMORY.md with evidence.

## Risks and assumptions

- No physical ESP32/sensor hardware has been confirmed available; hardware behavior cannot be claimed from compilation.
- FC-28 analog module output varies. Users must verify actual AO voltage and keep it within ESP32 ADC limits; use a suitable divider/conditioning where needed.
- PlatformIO and dependency availability must be checked before firmware build.
- Firestore emulator availability determines whether transaction/index/rules integration can be exercised locally.
- Existing AI's eight-feature contract prevents complete V1 inference from the three listed sensor types. This is an explicit integration limit, not a reason to fabricate inputs.
- Existing working-tree edits/untracked files/deletions are user-owned and must remain untouched. Commits may include only exact, inspected milestone files.

## Acceptance criteria

1. Add Field offers separate Regular Field and Automatic IoT Field choices; regular workflow behavior and contract remain intact.
2. IoT fields are explicitly source-typed; standard fields retain their current behavior.
3. Each IoT field has at most one active, unique device registration; one owner can manage multiple fields/devices.
4. Secret retrieval is one-time, hash-only at rest, field-authorized, and revoke/replace works.
5. Device ingestion authenticates independently, derives field/farm from server state, validates values, rejects revoked/unknown credentials and duplicate samples, and cannot cross-write fields.
6. Valid real readings are stored through existing field-scoped telemetry/history with source, sample/observed/ingested times and device/sensor health metadata.
7. IoT dashboards display registration separately from live/stale/disconnected status, latest real readings, history and wiring; manual upload is hidden only for IoT fields.
8. Firmware implements safe HTTPS, 20-second configurable sampling/transmission, DHT validation, FC-28 calibration, reconnect/retry and diagnostics.
9. AI is invoked only where actual model/schema requirements are satisfied. Otherwise existing insufficient-data/unavailable behavior is retained and explained.
10. Security, isolation, regression and firmware build results are reported accurately; hardware tests are explicitly marked unverified unless performed.

## Completion record

### 2026-12-15 implementation update (milestone remains IN PROGRESS)

- Added source-aware Automatic IoT field creation while retaining the existing Regular Field route and default behavior.
- Added unique field-bound device credentials, BCrypt hash-only persistence, one-time provisioning, authenticated device ingestion, status, replacement and revocation. Ingestion resolves farm/field from the device binding and reuses the existing telemetry persistence/activity path with stable event IDs.
- Added owner provisioning controls, farmer connection/readings status, DHT11/FC-28 wiring guidance, and IoT-specific hiding of manual agricultural telemetry entry.
- Added ESP32 firmware source with verified TLS, health flags, ADC calibration, retry/reconnect, and configurable 20-second cadence.
- AI schema audit confirmed the existing tabular model contract requires N, P, K, temperature, humidity, pH, rainfall and soil moisture. Since the V1 hardware provides only temperature, humidity and moisture, it does not trigger an AI prediction.
- Tests: focused backend IoT/field suite passed; full frontend Vitest passed (182/182); frontend production build passed. Full backend suite was still running at this update and must be recorded after completion.
- BLOCKED: PlatformIO build could not complete because toolchain installation reported `[Errno 28] No space left on device`. Physical ESP32/sensor verification and Firestore Rules emulator tests were not run.
- Residual risk: device registration and IoT field creation compensate on application exceptions but are not one Firestore atomic operation; a process crash between them can leave an orphan registration. Telemetry retry uses stable event IDs to avoid duplicate measurement records.
- This milestone remains IN PROGRESS until full backend regression results and firmware build are available. Milestone 6 remains OPEN, with acceptance criteria untouched.

Commit hashes for the implementation are in local Git history; no push or deployment was performed.
