# Automatic Field Intelligence Workflow Audit and Implementation Plan

**Date:** 2026-12-16  
**Scope:** Audit and repair the existing field agricultural analysis workflow so eligible real field data is evaluated automatically, with honest insufficient-data handling. The M6 acceptance gate remains open; this report does not alter M6 criteria or begin a later milestone.

## Repository safety audit

- Branch: `main`.
- The worktree already contains unrelated edits, deletions, and untracked files. They were inspected before work and are outside this task. No target implementation files were modified at audit time.
- Existing relevant diffs for `AgriculturalAnalysisService`, `SoilTelemetryService`, `FieldMonitoringController`, `FarmerFieldDetailsPage`, and `DashboardPage`: none.
- No staging, reset, clean, rebase, amend, or push was performed.

## Existing workflow and verified root causes

1. `IoTTelemetryController` authenticates the registered device and calls `SoilTelemetryService.submitFromIoTDevice`. That service verifies the bound field, validates the FC-28 percentage/timestamp, derives the sensor ID, and persists through the existing `soil_telemetry` repository with `source=SENSOR` and `deviceId:FC-28` identity.
2. The device ingestion path has no call or event to `AgriculturalAnalysisService`. Search found no agricultural-analysis scheduler, event listener, queue, or automatic job. The only scheduled worker found is unrelated notification outbox processing.
3. `AgriculturalAnalysisService.create` is invoked by the authenticated manual analysis API. The farmer field page invokes it after its manual eight-measurement form; the explicit “Run Field AI Analysis” action also invokes it. Dashboard code loads latest analyses and polls only while a record is already `PENDING`/`PROCESSING`. Thus dashboards do not cause evaluations and IoT-only fields never initiate one.
4. Evaluation records have random IDs and there is no evaluation idempotency/source signature. Calling the manual API repeatedly can produce repeated evaluations of the same telemetry.
5. The evaluation lifecycle currently sets overall `status=COMPLETED` whenever *any* telemetry record exists, even if tabular inference lacks the eight required features. It does avoid calling tabular inference unless all eight values are present, but it does not filter out `OUT_OF_RANGE` or stale readings before selecting features. This can make the overall completed state misleading and can admit invalid/stale stored observations.
6. Demo telemetry is generated through a separate demo snapshot service and is not persisted in `soil_telemetry`; DHT11 is disabled. The existing tabular inference contract is eight features (N/P/K, temperature, humidity, pH, rainfall, soil moisture). Current IoT hardware supplies only real FC-28 soil moisture, so its samples must never be enough to initiate inference or produce unsupported predictions.
7. Existing backend analysis list/get and dashboard farm-batch queries are field scoped and authorization checked. The farmer UI loads latest state for its assigned field, while owner dashboard loads each farm field and polls nonterminal records. These paths can expose automatic results without a new frontend-triggered evaluation API.

## Implementation plan

- Keep IoT authentication, field binding, FC-28 telemetry schema/source/timestamps, and existing `soil_telemetry` persistence unchanged.
- After a *newly persisted* real telemetry record (never an idempotent replay), invoke a bounded automatic-evaluation coordinator using the resolved farm/field from the authenticated device or already-authorized user service. Telemetry persistence must succeed independently of evaluation outcome; evaluator exceptions are contained and recorded/logged without turning an accepted sensor sample into a failed request.
- Build evaluation inputs only from fresh, `VALID` real records in the existing field collection. Require all eight distinct model features before calling `AiInferenceClient`; demo snapshots and DHT11 remain absent from that store and are never consulted.
- If required features are missing, retain an honest `INSUFFICIENT_DATA` field state with the exact missing measurements and source evidence; do not call AI and do not create an unbounded record every 20-second FC-28 sample. Deduplicate evaluation work by field plus telemetry source signature, prevent same-process concurrent duplicate work, and use deterministic persisted identity so retries/restarts cannot duplicate completed work.
- Preserve existing async lifecycle and field authorization. Add controlled recovery only if supported safely by existing repository semantics; do not introduce a scheduler/queue absent demonstrated need.
- Make Owner and Farmer field views load the latest status automatically on mount/field change, refresh nonterminal states with one bounded timer, reject stale responses across field switches, and show explicit `INSUFFICIENT_DATA` plus missing real inputs. Keep manual refresh/retry as optional.
- Add focused backend tests for persisted vs replayed telemetry triggers, idempotency, concurrency, full real feature gating, invalid/stale/demo exclusion, AI failure, field scoping, and authorization. Add frontend tests for status load/polling, field-switch isolation and timer cleanup. Run targeted and full relevant suites/builds.

## Boundaries and risks

- Do not alter PRD, architecture, M6 acceptance criteria, or milestone plan. M6 remains technically NOT READY and owner acceptance PENDING; actual trained/evaluated-model acceptance remains open.
- No live authenticated E2E credentials or test field IDs are present in the current execution environment; live Firebase/browser verification will be marked NOT TESTED unless available without exposing credentials.
- M9 physical sensor verification remains independent and is not changed by this task.

## Implementation and verification results

- `SoilTelemetryService` now calls the evaluator only after a new authorized real telemetry record is persisted. Idempotent replays do not trigger another run. Existing registered-device farm/field binding and the FC-28 `SENSOR` identity are unchanged. Evaluator failures do not fail the already-persisted telemetry request.
- `AgriculturalAnalysisService` writes one deduplicated `INSUFFICIENT_DATA` snapshot when fresh real evidence is incomplete, and queues inference only after it sees all eight required measurements from the same authorized field. It accepts only fresh (24-hour window), `VALID` records with the existing real telemetry sources (`MANUAL`, `SENSOR`, `IMPORT`); `DEMO`/`SIMULATED` and DHT11 sensor IDs are excluded. The AI receives no request for moisture-only/incomplete data.
- Analysis is idempotent by deterministic field/source-record identity, guarded against concurrent same-field runs in the process, and rate-limited to one automatic run per field per five minutes. Stale/failed automatic records have a bounded retry count of three. No new scheduler or queue was added.
- Persisted summaries now distinguish insufficient evidence, list missing model features, and do not count any nonempty telemetry as completed evidence. Frontend Owner and Farmer views refresh field-scoped evaluations every 20 seconds, avoid overlapping requests, cancel on field change/unmount, and reject stale field responses. Simulated values are not used to derive status. Predictions are rendered only when an actual tabular result exists; model unavailability and insufficient data are surfaced separately.
- DHT11/FC-28 device firmware, telemetry identity, real telemetry history, irrigation plans, and other production decision pipelines were not changed. The demo snapshot source remains separate from persisted telemetry.

### Verification

- Backend: `backend/.\\mvnw.cmd test` — 423 tests, 0 failures, 0 errors, 1 skipped; BUILD SUCCESS. Targeted `AgriculturalAnalysisServiceTest,IoTTelemetryServiceTest` also passed.
- Frontend: `pnpm.cmd exec vitest run --exclude '**/rules/**' --exclude '**/live-test/**' --exclude '**/e2e/**' --maxWorkers=2` — 35 files, 200 tests passed.
- Frontend production build: `pnpm.cmd run build` — TypeScript and Vite build passed.
- Initial concurrent backend/frontend verification exhausted memory; reruns were performed sequentially and passed.
- Authenticated browser/Firebase/ESP32/FastAPI end-to-end verification: **NOT TESTED**. No `E2E_*` environment variable names were present, no credentials or field IDs were supplied to this runtime, and no browser evidence or AI response is claimed.
- Actual AI model inference output remains unverified live. M6 stays technically NOT READY with owner acceptance PENDING; this work does not complete or accept M6 or start M7.


