# AgroAI — Full Project Unslop Progress & Route Checklist

**Started:** 2026-11-28  
**Base Commit:** `3fe22ce`

## Milestone Status

- [x] **M1 — Baseline Audit and Unslop Strategy** (`AGROAI_FULL_PROJECT_UNSLOP_BASELINE.md` + baseline `npm test` 16/125 & `npm run build` 217 modules)
- [ ] **M2 — Global Design System and Shared Components** (`index.css`, `EmptyState`, `LoadingSkeleton`, `StatusBadge`, `StatCard`, `PublicLayout`, `DashboardLayout`)
- [ ] **M3 — Public Website and Authentication** (`LandingPage`, `LoginPage`, `RegistrationPage`, `ForgotPasswordPage`, `ExploreFarmsPage`, `JobsPage`, `PlaceholderPages`)
- [ ] **M4 — Owner Workspace** (Farms, Fields, Farmers, Jobs, Applications, Assignments, Payments, Reviews, AI, Monitoring, Irrigation, Activity, Settings)
- [ ] **M5 — Farmer Workspace** (`FarmerDashboardPage`, `FarmerWorkspacePage`, `FarmerFieldsPage`, `FarmerFieldDetailsPage`, `FarmerAssignmentsPage`, `FarmerPaymentsPage`, `FarmerReviewsPage`, `MyApplicationsPage`)
- [ ] **M6 — Remaining Pages, Modals & Workflow Consistency**
- [ ] **M7 — Full Regression, Visual QA and Final Audit**

## Route-by-Route Inventory (`frontend/src/pages/`)

| Page | Area | Status |
|---|---|---|
| `LandingPage.tsx` | Public | Audited (recently redesigned `ea13666`) |
| `ExploreFarmsPage.tsx` | Public | Pending M3 |
| `JobsPage.tsx` | Public | Pending M3 |
| `PlaceholderPages.tsx` (`AboutPage`, `NotFoundPage`) | Public | Pending M3 |
| `LoginPage.tsx` | Auth | Audited (recently aligned `3fe22ce`) |
| `RegistrationPage.tsx` | Auth | Pending M3 |
| `ForgotPasswordPage.tsx` | Auth | Pending M3 |
| `DashboardPage.tsx` | Owner | Audited (`9c4733c`) |
| `MyFarmsPage.tsx`, `RegisterFarmPage.tsx`, `FarmOverviewPage.tsx`, `EditFarmPage.tsx`, `FarmSettingsPage.tsx` | Owner Farms | Pending M4 |
| `FieldManagementPage.tsx`, `AddFieldPage.tsx`, `FieldDetailsPage.tsx`, `EditFieldPage.tsx` | Owner Fields | Pending M4 |
| `FarmerDirectoryPage.tsx`, `FarmerProfilePage.tsx` | Owner Workforce | Pending M4 |
| `JobListPage.tsx`, `CreateJobPage.tsx`, `JobDetailsPage.tsx`, `ApplicationManagementPage.tsx` | Owner Jobs | Pending M4 |
| `AssignmentManagementPage.tsx`, `CreateAssignmentPage.tsx`, `AssignmentDetailsPage.tsx`, `AssignmentHistoryPage.tsx` | Owner Assignments | Pending M4 |
| `PaymentDashboardPage.tsx`, `PaymentLedgerPage.tsx`, `RecordPaymentPage.tsx`, `PaymentDetailsPage.tsx`, `ReversePaymentPage.tsx` | Owner Payments | Pending M4 |
| `ReviewManagementPage.tsx`, `CreateReviewPage.tsx`, `ReviewDetailsPage.tsx` | Owner Reviews | Pending M4 |
| `AIAnalysisDashboardPage.tsx`, `UploadCropImagePage.tsx`, `AnalysisProcessingPage.tsx`, `AnalysisResultPage.tsx`, `AnalysisHistoryPage.tsx` | Owner AI | Pending M4 |
| `SoilMonitoringDashboardPage.tsx`, `TelemetryHistoryPage.tsx`, `TelemetryDetailsPage.tsx` | Owner Monitoring | Pending M4 |
| `IrrigationDashboardPage.tsx`, `CreateIrrigationPlanPage.tsx`, `IrrigationPlanDetailsPage.tsx`, `IrrigationHistoryPage.tsx` | Owner Irrigation | Pending M4 |
| `ActivityDashboardPage.tsx`, `FullHistoryPage.tsx`, `ActivityDetailsPage.tsx` | Owner Activity | Pending M4 |
| `ProfilePage.tsx`, `AccountSecurityPage.tsx`, `NotificationSettingsPage.tsx` | Shared Settings | Pending M6 |
| `FarmerDashboardPage.tsx`, `FarmerWorkspacePage.tsx`, `FarmerFieldsPage.tsx`, `FarmerFieldDetailsPage.tsx`, `FarmerAssignmentsPage.tsx`, `FarmerPaymentsPage.tsx`, `FarmerReviewsPage.tsx`, `MyApplicationsPage.tsx` | Farmer | Pending M5 |
