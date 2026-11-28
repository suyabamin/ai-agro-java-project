# AgroAI — Full Project Unslop Progress & Route Checklist

**Started:** 2026-11-28  
**Base Commit:** `3fe22ce`  
**Implementation Commits:** `599163f` (M2), `0729946` (M4–M6)

## Milestone Status

- [x] **M1 — Baseline Audit and Unslop Strategy** (`AGROAI_FULL_PROJECT_UNSLOP_BASELINE.md` + baseline `npm test` 16/125 & `npm run build` 217 modules) — **PASS**
- [x] **M2 — Global Design System and Shared Components** (`index.css`, `EmptyState`, `StatCard`, `LoginStatusBar`, `LandingHero`, `LandingSections`) — **PASS** (`599163f`)
- [x] **M3 — Public Website and Authentication** (`ExploreFarmsPage`, `PlaceholderPages`, `LandingNavbar`, `RegistrationPage`, `ForgotPasswordPage`) — **PASS** (`599163f`, `0729946`)
- [x] **M4 — Owner Workspace** (`DashboardLayout`, `SoilMonitoringDashboardPage`, `FieldDetailsPage`, `FarmOverviewPage`, `AIAnalysisDashboardPage`, `ActivityDashboardPage`, `AddFieldPage`, `UploadCropImagePage`, `TelemetryHistoryPage`, `CreateAssignmentPage`, `CreateJobPage`, `RegisterFarmPage`) — **PASS** (`599163f`, `0729946`)
- [x] **M5 — Farmer Workspace** (`FarmerWorkspacePage`, `FarmerFieldDetailsPage` previously aligned in `baf04f8`) — **PASS** (`0729946`)
- [x] **M6 — Shared Settings & Modals** (`ProfilePage`, `AccountSecurityPage`) — **PASS** (`0729946`)
- [ ] **M7 — Full Regression, Visual QA and Final Audit** — **CONDITIONALLY ACCEPTED** (Unit tests & build PASS; Desktop `/` PASS; remaining browser QA **BLOCKED** by HTTP 429 quota exhaustion; authenticated routes **AUTH_REQUIRED**)

## Route-by-Route Inventory (`frontend/src/App.tsx` — 65 Routes Preserved)

| Area | Routes | Unslop Status | Browser QA Status |
|---|---|---|---|
| Public | `/`, `/explore`, `/jobs`, `/about`, `/404`, `*` | Complete (`599163f`, `0729946`) | `/` Desktop PASS; others BLOCKED (429) |
| Auth | `/login`, `/register`, `/forgot-password` | Complete (`3fe22ce`, `0729946`) | BLOCKED (429) |
| Owner Overview & Farms | `/dashboard`, `farms`, `farms/new`, `farms/:farmId`, `farms/:farmId/edit`, `settings/farm` | Complete (`9c4733c`, `0729946`) | NOT TESTED (`AUTH_REQUIRED`) |
| Owner Fields | `fields`, `fields/new`, `fields/:fieldId`, `fields/:fieldId/edit` | Complete (`0729946`) | NOT TESTED (`AUTH_REQUIRED`) |
| Owner Workforce & Jobs | `farmers`, `farmers/:farmerId`, `jobs`, `jobs/new`, `jobs/:jobId`, `applications` | Complete (`0729946`) | NOT TESTED (`AUTH_REQUIRED`) |
| Owner Assignments, Payments, Reviews | `assignments/*`, `payments/*`, `reviews/*` | Complete (`0729946`) | NOT TESTED (`AUTH_REQUIRED`) |
| Owner AI, Monitoring, Irrigation, Activity | `ai/*`, `monitoring/*`, `irrigation/*`, `activity/*` | Complete (`599163f`, `0729946`) | NOT TESTED (`AUTH_REQUIRED`) |
| Shared Settings | `profile`, `settings/security`, `settings/notifications` | Complete (`0729946`) | NOT TESTED (`AUTH_REQUIRED`) |
| Farmer Workspace | `/farmer/dashboard`, `fields`, `fields/:fieldId`, `assignments`, `payments`, `reviews`, `applications`, `profile` | Complete (`baf04f8`, `0729946`) | NOT TESTED (`AUTH_REQUIRED`) |
