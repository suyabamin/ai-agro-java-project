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

Static route, request, response, authorization, query, and render-path inspection did not identify a defect. No runtime trace, failed request, console error, affected account/role, or reproducible scenario was supplied, and no live authenticated browser session is available in this audit. Therefore the issue is **not reproduced**, and no upload-history code change is justified yet. Backend/controller and authenticated-browser verification will be recorded separately when executable. A specific failing route/request or an authenticated reproduction is needed to attribute a runtime root cause accurately.

## Implementation boundary

The demo stream is an isolated dashboard presentation feature only. It does not revise the PRD, architecture, or milestone plan and does not convert simulated values into agricultural evidence. Existing soil telemetry, DHT11 state, upload history records, authorization, and secure file delivery remain unchanged.
