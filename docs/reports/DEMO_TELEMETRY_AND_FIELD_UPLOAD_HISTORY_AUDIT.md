# Demo Telemetry Stream and Field Upload History Investigation

**Date:** 2026-12-16  
**Scope:** Isolated dashboard demo readings and investigation of “Upload History for This Field”.  
**Status:** Design recorded; upload-history runtime root cause not reproduced in repository inspection.

## Isolated demo-stream design

- A read-only, authenticated backend endpoint will generate field-specific demonstration values for temperature, humidity, nitrogen, phosphorus, potassium, pH and rainfall.
- The endpoint will call the existing field read-authorization check. Values will be generated smoothly and deterministically from the field identity and current time window, with an explicit `SIMULATED` source and generation timestamp.
- Demo values will not be written to Firestore, `soil_telemetry`, `field_upload_history`, or any other persisted real-data collection. No scheduler or recurring backend job is required; each authorized dashboard refresh requests one snapshot.
- The dashboard will request snapshots on mount and every 20 seconds, with one managed timer per mounted panel and cleanup on unmount/field change. Failures and stale snapshots will be shown as unavailable/stale, not as current readings.
- The panel will label every displayed demo value `DEMO / SIMULATED`. Real FC-28 soil moisture remains independently loaded from existing telemetry APIs and is not included in the demo response. The current DHT11 firmware integration remains disabled and sends no temperature/humidity readings.
- The demo endpoint and UI will not be connected to agricultural inference, disease analysis, irrigation planning, recommendations, evaluations, telemetry history, or any decision-making path.

## Upload-history trace

- Navigation: `FieldMonitoringActionsBar` links to `/dashboard/fields/{fieldId}/overview` or `/farmer/fields/{fieldId}/overview`; both routes are registered in `App.tsx`.
- Field selection: `FieldDashboardOverviewPage` uses `useScopedFieldSelection('overview')`; it requires the exact requested field ID and passes the selected field's `farmId` and `fieldId` to `FieldHistoryDashboard`. The dashboard is keyed by field ID and clears prior field state on a field change.
- Request/response: `FieldHistoryDashboard` requests `GET /api/v1/farms/{farmId}/fields/{fieldId}/uploads` through `monitoringService.fieldUploads`. The backend route matches. The response envelope is unwrapped consistently with existing API client usage.
- Authorization/isolation: `FieldUploadHistoryService.list` calls the existing field read-authorization service and queries/filter records by both `farmId` and canonical `fieldId`. The repository also requires both scope values for history queries.
- File privacy: history responses pass through `MonitoringResponseSanitizer`, which removes storage keys. File content is streamed only from the authorized `/uploads/{recordId}/content` endpoint.
- UI states: upload loading, empty and error states exist, along with populated rows and pagination.

### Root-cause finding

The field’s default details route (`/dashboard/fields/{fieldId}` or `/farmer/fields/{fieldId}`) intentionally does not render or fetch the detailed history dashboard. The history section is rendered at the separate `/overview` route, reached through the field action bar's **View Field Dashboard** link. The existing `separated-monitoring-live.spec.ts` explicitly verifies that the section is absent on the default route and appears after following that link. This route split is the verified explanation when the section is expected on the default details page.

No evidence currently shows a failure after reaching `/overview`: the route, selected field scope, API contract, backend authorization/query, secure file stream, and loading/empty/error UI all align in code. The authenticated live browser E2E could not be run here because the required services and role credentials are not available. If the reported failure occurs on `/overview`, its runtime root cause remains **not reproduced**; no history API, authorization, or rendering changes are justified without a failing request or browser trace.

### Verification evidence

- Full backend regression suite: 413 tests run, 0 failures, 0 errors, 1 skipped. This includes `DemoTelemetryServiceTest`, `FieldHistoryControllerIntegrationTest`, and `CrossFieldHistoryIsolationIntegrationTest`; the focused set had 6 passing tests after fixing Spring constructor selection in the new demo service.
- Frontend focused field-history, separated-page, isolation, demo-panel, polling, and monitoring-service suites: 38 tests passed.
- Full frontend unit suite: 198 tests passed. Frontend production build (`tsc -b && vite build`) passed.
- Live Firebase authenticated browser verification of owner/farmer upload history was not run; local services and role credentials were unavailable. Therefore runtime behavior on `/overview` remains unverified in this environment.

## Implementation boundary

The demo stream is an isolated dashboard presentation feature only. It does not revise the PRD, architecture, or milestone plan and does not convert simulated values into agricultural evidence. Existing soil telemetry, DHT11 state, upload history records, authorization, and secure file delivery remain unchanged.

## Field Telemetry Matrix visibility follow-up (2026-12-16)

- `FieldDetailsPage` (`/dashboard/fields/{fieldId}`) renders the Field Telemetry Matrix. Its values come from `monitoringService.telemetry(activeFarm.farmId, fieldId)` and `extractTelemetry8Parameters(telemetryReadings)`, which only receive persisted telemetry. The Matrix intentionally remains real-evidence-only; demo data must not replace its `NO_DATA` statuses.
- Before this follow-up, `FieldDemoTelemetryPanel` was mounted only by `FieldDashboardOverviewPage` (`/dashboard/fields/{fieldId}/overview`). Thus a user viewing the Matrix on the default field-details route could not see the separate demo measurements there.
- Mounted the separate, explicitly labeled demo panel immediately before the real-only Matrix on `FieldDetailsPage`. The `/overview` panel remains available. No demo values were added to `telemetryReadings` or the Matrix mapper.
- Frontend regression suite: 198 tests passed. Focused route/panel/API tests: 29 passed, then the updated route-source regression test: 5 passed. TypeScript/Vite production build passed.
- **Authorized runtime verification NOT TESTED:** this shell has no `E2E_OWNER_EMAIL`, `E2E_OWNER_PASSWORD`, `E2E_FARM_ID`, or `E2E_PRIMARY_FIELD_ID` in process, user, or machine environment. Therefore no authenticated demo API response, selected-field response body, owner browser screenshot, console/network trace, or runtime interval observation is claimed. The local API remains protected; unauthenticated data is not substituted for the required authorized response.
