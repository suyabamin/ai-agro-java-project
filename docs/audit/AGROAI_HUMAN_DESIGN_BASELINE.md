# AgroAI — Human-Designed UI Baseline Audit

**Date:** 2026-11-28  
**Methodology:** Installed `unslop` skill (`skills/unslop/SKILL.md`, `references/signs.md`, `references/tokens.md` by Damir Sokolovsky `@heydamir`, CC BY 4.0)  
**Repository:** `D:\agro-ai-java-project`  
**Current HEAD:** `0729946` (preserving `599163f` and `0729946` from prior unslop passes)

---

## 1. Product Direction (Derived from `skills/unslop/SKILL.md`)

- **Product:** AgroAI is a multi-farm agricultural operations, soil telemetry, crop disease screening, and research-backed advisory platform for farm owners and field farmers.
- **Character:** Grounded, exact, calm, trustworthy.
- **World:** Field notebooks, soil probes, leaf inspection benches, and sunlit crop rows — warm neutral off-white (`#F7F6F2`) surfaces paired with deep forest-green (`#1B4D32`) primary accent.
- **Moments:**
  1. Crop Leaf Disease Intelligence view with bilingual (`EN` / `বাংলা`) evidence-backed research output and citations.
  2. Field Telemetry & Agronomic Decision matrix for real-time field operations.
- **Signature:** Live status dot on streaming telemetry/processing states + `tabular-nums` monospaced figures + bilingual (`EN`/`বাংলা`) clarity.

---

## 2. Route-to-Component Inventory (`frontend/src/App.tsx` — 65 Routes)

| Group | Routes | Page Components |
|---|---|---|
| **Public (4)** | `/`, `/explore`, `/jobs`, `/about` | `LandingPage`, `ExploreFarmsPage`, `JobsPage`, `AboutPage` (`PlaceholderPages.tsx`) |
| **Auth (3)** | `/login`, `/register`, `/forgot-password` | `LoginPage`, `RegistrationPage`, `ForgotPasswordPage` |
| **Owner Overview & Farms (6)** | `/dashboard`, `farms`, `farms/new`, `farms/:farmId`, `farms/:farmId/edit`, `settings/farm` | `DashboardPage`, `MyFarmsPage`, `RegisterFarmPage`, `FarmOverviewPage`, `EditFarmPage`, `FarmSettingsPage` |
| **Owner Fields (4)** | `fields`, `fields/new`, `fields/:fieldId`, `fields/:fieldId/edit` | `FieldManagementPage`, `AddFieldPage`, `FieldDetailsPage`, `EditFieldPage` |
| **Owner Workforce & Jobs (6)** | `farmers`, `farmers/:farmerId`, `jobs`, `jobs/new`, `jobs/:jobId`, `applications` | `FarmerDirectoryPage`, `FarmerProfilePage`, `JobListPage`, `CreateJobPage`, `JobDetailsPage`, `ApplicationManagementPage` |
| **Owner Assignments (4)** | `assignments`, `assignments/new`, `assignments/history`, `assignments/:assignmentId` | `AssignmentManagementPage`, `CreateAssignmentPage`, `AssignmentHistoryPage`, `AssignmentDetailsPage` |
| **Owner Payments & Reviews (8)** | `payments`, `payments/ledger`, `payments/new`, `payments/:paymentId`, `payments/:paymentId/reverse`, `reviews`, `reviews/new`, `reviews/:reviewId` | `PaymentDashboardPage`, `PaymentLedgerPage`, `RecordPaymentPage`, `PaymentDetailsPage`, `ReversePaymentPage`, `ReviewManagementPage`, `CreateReviewPage`, `ReviewDetailsPage` |
| **Owner AI, Monitoring, Irrigation, Activity (14)** | `ai`, `ai/upload`, `ai/processing/:id`, `ai/results/:id`, `ai/history`, `monitoring`, `monitoring/telemetry`, `monitoring/telemetry/:id`, `irrigation`, `irrigation/new`, `irrigation/history`, `irrigation/:planId`, `activity`, `activity/full`, `activity/:activityId` | `AIAnalysisDashboardPage`, `UploadCropImagePage`, `AnalysisProcessingPage`, `AnalysisResultPage`, `AnalysisHistoryPage`, `SoilMonitoringDashboardPage`, `TelemetryHistoryPage`, `TelemetryDetailsPage`, `IrrigationDashboardPage`, `CreateIrrigationPlanPage`, `IrrigationHistoryPage`, `IrrigationPlanDetailsPage`, `ActivityDashboardPage`, `FullHistoryPage`, `ActivityDetailsPage` |
| **Shared Settings (3)** | `profile`, `settings/security`, `settings/notifications` | `ProfilePage`, `AccountSecurityPage`, `NotificationSettingsPage` |
| **Farmer Workspace (9)** | `/farmer` (index), `dashboard`, `fields`, `fields/:fieldId`, `assignments`, `payments`, `reviews`, `applications`, `profile` | `FarmerDashboardPage`, `FarmerFieldsPage`, `FarmerFieldDetailsPage`, `FarmerAssignmentsPage`, `FarmerPaymentsPage`, `FarmerReviewsPage`, `MyApplicationsPage`, `ProfilePage` |
| **Fallback (2)** | `/404`, `*` | `NotFoundPage` (`PlaceholderPages.tsx`), `<Navigate to="/404" />` |

*(Plus `FarmerWorkspacePage.tsx` in `src/pages/` — total `61` page files.)*

---

## 3. Component Inventory (`frontend/src/components/` — 38 Files)

- **Layout (`2`):** `DashboardLayout.tsx`, `PublicLayout.tsx`
- **Common & Auth (`4`):** `ProtectedRoute.tsx`, `LanguageToggle.tsx`, `PageSkeletonLoader.tsx`, `RouteTransitionLoader.tsx`, `ThemeToggle.tsx` *(5 files)*
- **UI Primitives (`4`):** `EmptyState.tsx`, `LoadingSkeleton.tsx`, `StatCard.tsx`, `StatusBadge.tsx`
- **Landing (`4`):** `LandingHero.tsx`, `LandingNavbar.tsx`, `LandingSections.tsx`, `AiIntelligenceShowcase.tsx`
- **Login (`3`):** `AgriculturalTelemetryShowcase.tsx`, `LoginStatusBar.tsx`, `LoginTestimonial.tsx`
- **Monitoring & AI (`5`):** `DiseaseDetectionCard.tsx`, `FieldHistoryTabs.tsx`, `FieldMonitoringPanel.tsx`, `LeafDiseaseProcessingCard.tsx`, `UnifiedFieldIntelligencePanel.tsx`
- **Domain Modals & Sections (`15`):** `AssignFarmerModal.tsx`, `FieldAssignmentsSection.tsx`, `CreateFarmModal.tsx`, `FarmMembersModal.tsx`, `FarmSwitcher.tsx`, `CreateFieldModal.tsx`, `EditFieldModal.tsx`, `FieldList.tsx`, `FarmPaymentRecordsSection.tsx`, `RecordPaymentModal.tsx`, `ApplicationDetailModal.tsx`, `ApplyJobModal.tsx`, `CreateJobModal.tsx`, `JobManagementSection.tsx`, `AssignmentReviewModal.tsx`

---

## 4. Existing Design System (`frontend/src/index.css`)

- **Palette:** Material Design 3 CSS custom properties (`--color-background: 247 246 242` warm off-white, `--color-surface-container-lowest: 255 255 255`, `--color-primary: 27 77 50` deep forest-green, `--color-secondary: 45 106 79`, `--color-error: 186 26 26`), with full `.dark` mode overrides (`#131614` background, `82 163 115` primary).
- **Typography:** `'Plus Jakarta Sans', system-ui, -apple-system, sans-serif` + `Material Symbols Outlined` icon font.
- **Accessibility & Motion Primitives (already in `index.css`):**
  - `--ease-agro: cubic-bezier(0.22, 1, 0.36, 1)`
  - `:focus-visible` `2px solid rgb(var(--color-primary))` outline on `a, button, input, select, textarea`
  - `@media (prefers-reduced-motion: reduce)` disables `.agro-*` keyframe animations and `.agro-reveal` transitions.

---

## 5. Automated Audit Findings (`HEAD: 0729946`)

| Pattern / Tell | Count | Primary Concentration | Assessment |
|---|---:|---|---|
| `font-extrabold` | 158 | `FieldDetailsPage` (19), `DiseaseDetectionCard` (18), `SoilMonitoringDashboardPage` (13), `DashboardPage` (12), `FarmerFieldDetailsPage` (12), `LandingSections` (11) | Weight 800 overused on card titles/metrics; normalize toward `font-semibold` (600) / `font-bold` (700) for calmer hierarchy |
| `transition-all` | 99 | `DashboardPage` (8), `FarmerDashboardPage` (7), `CreateFarmModal` (7), `CreateAssignmentPage` (5), `LoginPage` (5), `LandingSections` (4), `FarmerFieldDetailsPage` (4), `NotificationSettingsPage` (4), `MyApplicationsPage` (4) | Replace catch-all `transition-all` with explicit `transition-colors`, `transition-shadow`, or `transition-[transform,opacity]` |
| `uppercase tracking-` | 96 | `DiseaseDetectionCard` (14), `LandingSections` (8), `FarmerDashboardPage` (4), `CreateAssignmentPage` (4), `UnifiedFieldIntelligencePanel` (4), `FieldDetailsPage` (3), `CreateJobPage` (3) | Convert noisy uppercase-tracked UI labels to sentence case; keep uppercase only where domain-appropriate (e.g. short status codes) |
| `bg-gradient-` | 48 | `DashboardLayout` (5), `DashboardPage` (4), `LandingSections` (2), `LandingHero` (2), `LoginPage` (2), `LeafDiseaseProcessingCard` (2) | Retain intentional brand gradients on sidebar/hero banners; remove unnecessary subtle card/button gradients |
| `backdrop-blur` | 27 | Sticky navbars, glass overlays over photography, modal backdrops | Keep only on sticky headers and photo-overlay cards; keep data surfaces solid |
| `shadow-xl` / `shadow-2xl` | 14 / 8 | Drawers, dropdowns, modals, hero cards | Restrain light-theme cards to `shadow-xs`/`shadow-sm` + hairline borders (`border-outline-variant/30`) |
| `rounded-3xl` | 16 | `DashboardPage` (5), `FarmerFieldDetailsPage` (5), `LandingSections` (3) | Standardize nested radius math (`12–16px` cards, `16–20px` panels, `8–10px` controls) |
| `animate-pulse` | 13 | Live telemetry dots, `PROCESSING` states, `LoadingSkeleton` | **Intentional** — keep on live/loading/processing states only |
| `hover:scale` | 1 | `PublicLayout.tsx` line 22 | Remove card/logo hover scale jump |
| `font-black` / `animate-ping` | 0 / 0 | — | Already resolved in `599163f` and `0729946` |

---

## 6. UX, Responsive & Engineering Findings

1. **Inconsistent Page Headers & Primitives:** Secondary Owner and Farmer pages repeat slightly different `<h1>` + eyebrow + back-link + action-button structures with varying padding (`p-4`/`p-5`/`p-6`) and heading weights (`font-extrabold` vs `font-bold`). Introducing a lightweight `PageHeader` (or standardizing header classes) will unify all 65 routes without altering route logic.
2. **Form & Modal Consistency:** `CreateFarmModal.tsx` (7 `transition-all` hits), `CreateAssignmentPage.tsx` (5 `transition-all`, 4 `uppercase tracking-`), and `NotificationSettingsPage.tsx` (4 `transition-all`) still use catch-all transitions and inconsistent input borders (`shadow-inner` vs hairline borders).
3. **Table & List Readability:** Dense operational tables and lists across `FieldManagementPage`, `PaymentLedgerPage`, `JobListPage`, `AssignmentManagementPage`, and `DiseaseDetectionCard` benefit from consistent `tabular-nums`, clean `overflow-x-auto` wrappers on mobile, and calmer row spacing.
4. **Accessibility:** Custom modals (`CreateFarmModal`, `FarmMembersModal`, `RecordPaymentModal`, `ApplyJobModal`, `CreateJobModal`, `AssignFarmerModal`) should ensure `role="dialog"`, `aria-modal="true"`, and `Escape` key handling where missing.
5. **Preserved Uncommitted User Work:** `frontend/index.html`, `CreateFarmModal.tsx`, `FarmMembersModal.tsx`, `FarmSwitcher.tsx`, `StatusBadge.tsx`, and `MyApplicationsPage.tsx` have uncommitted user modifications that must be preserved.

---

## 7. Existing Functionality That Must Remain Unchanged

- All `65` routes in `frontend/src/App.tsx`
- Firebase Authentication, `ProtectedRoute`, `AuthContext`, and Firestore persistence
- Spring Boot REST API calls (`apiClient`, `farmService`, `fieldService`, `monitoringService`, `assignmentService`, `paymentService`, `jobService`, `applicationService`, `reviewService`)
- FastAPI leaf disease detection, `LeafDiseaseProcessingCard`, and bilingual (`EN`/`বাংলা`) `DiseaseDetectionCard` (sections ক–ঝ, DOI citations, evidence quality, provider statuses)
- `FieldHistoryTabs` 5-tab history (`research`, `disease`, `telemetry`, `agricultural`, `irrigation`)
- `ThemeContext` (light/dark) and `LanguageContext` (`en`/`bn`)

---

## 8. Prioritized Execution Plan (M2–M7)

- **M2 (Global Design System):** Document tokens in `docs/audit/AGROAI_HUMAN_DESIGN_SYSTEM.md`, refine `index.css` typography/radius/control helpers, clean up `PublicLayout.tsx` (`hover:scale` removal), `StatusBadge.tsx`, and `LoadingSkeleton.tsx` without breaking uncommitted user edits.
- **M3 (Public & Auth Experience):** Clean up remaining slop in `JobsPage.tsx`, `ExploreFarmsPage.tsx`, `LoginPage.tsx`, `RegistrationPage.tsx`, `ForgotPasswordPage.tsx`, `LandingSections.tsx`, `AiIntelligenceShowcase.tsx`.
- **M4 (Owner Experience):** Clean up `DashboardPage.tsx`, `FieldDetailsPage.tsx`, `MyFarmsPage.tsx`, `FieldManagementPage.tsx`, `FarmerDirectoryPage.tsx`, `JobListPage.tsx`, `ApplicationManagementPage.tsx`, `AssignmentManagementPage.tsx`, `CreateAssignmentPage.tsx`, `PaymentDashboardPage.tsx`, `ReviewManagementPage.tsx`, `IrrigationDashboardPage.tsx`, `AnalysisResultPage.tsx`, `AnalysisProcessingPage.tsx`, `CreateFarmModal.tsx`.
- **M5 (Farmer Experience):** Clean up `FarmerDashboardPage.tsx`, `FarmerFieldsPage.tsx`, `FarmerFieldDetailsPage.tsx`, `FarmerAssignmentsPage.tsx`, `FarmerPaymentsPage.tsx`, `FarmerReviewsPage.tsx`, `MyApplicationsPage.tsx`, `DiseaseDetectionCard.tsx`, `UnifiedFieldIntelligencePanel.tsx`.
- **M6 (Remaining Pages & Consistency Sweep):** `NotificationSettingsPage.tsx`, `FarmerProfilePage.tsx`, `FarmSettingsPage.tsx`, `AssignmentDetailsPage.tsx`, `AssignmentHistoryPage.tsx`, `PaymentLedgerPage.tsx`, `IrrigationHistoryPage.tsx`, `FullHistoryPage.tsx`, `AnalysisHistoryPage.tsx`.
- **M7 (Final Regression & QA):** Run `npm test -- --run`, `npm run build`, route inventory diff, and browser QA (noting any `HTTP 429` or `AUTH_REQUIRED` blockers honestly).
