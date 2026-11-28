# AgroAI — Full Project Unslop Baseline Audit

**Date:** 2026-11-28  
**Methodology:** Installed `unslop` skill (`skills/unslop/SKILL.md`, `references/signs.md`, `references/tokens.md`, by Damir Sokolovsky `@heydamir`, CC BY 4.0)  
**Repository:** `D:\agro-ai-java-project`  
**Base Commit:** `3fe22ce`

---

## 1. Unslop Direction (Derived from AgroAI)

- **Product:** AgroAI is a multi-farm agricultural operations, soil telemetry, crop disease screening, and research-backed advisory platform for farm owners and field farmers.
- **Character:** Grounded, exact, calm.
- **World:** Field notebooks, soil probes, leaf inspection benches, and sunlit crop rows (warm neutral off-white `#F7F6F2` surfaces, deep forest-green `#1B4D32` primary accent).
- **Moments:** (1) The Crop Leaf Disease Screening & Bilingual Evidence Intelligence view; (2) The Field Telemetry & Agronomic Decision matrix.
- **Signature:** Live telemetry/evidence status dot paired with tabular monospaced figures and bilingual (`EN` / `বাংলা`) clarity.

---

## 2. Automated Slop-Tell Scan (`frontend/src`)

| Slop Tell (`signs.md`) | Baseline Count | Severity | Recommended Fix |
|---|---:|---|---|
| `transition-all` | 169 | High | Replace with explicit `transition-colors`, `transition-shadow`, or `transition-[transform,opacity]` |
| `uppercase tracking-` | 122 | Medium | Convert noisy uppercase-tracked labels to clean sentence case where appropriate |
| `backdrop-blur` | 27 | Medium | Restrict blur to sticky overlays/headers or floating image cards; keep inner surfaces solid |
| `animate-pulse` | 14 | Medium | Keep only on genuine active/processing states; remove from static decorative dots |
| `font-black` | 9 | Medium | Normalize headings toward 500–700 hierarchy (`font-semibold` / `font-bold`) |
| `hover:scale` | 8 | Low | Replace card/icon scale jumps with subtle surface/border shifts |
| `shadow-2xl` | 8 | Low | Use restrained light-theme shadows (`shadow-sm` / `shadow-md`) and dark hairlines |
| `animate-ping` | 1 | Medium | Remove continuous `animate-ping` on static gateway/status indicators |

---

## 3. Baseline Verification (`npm test && npm run build`)

- **Vitest (`npm test`):** **PASS** — `16` test files passed, `125` tests passed.
- **Production Build (`npm run build`):** **PASS** — `217` modules transformed, `0` errors (`1.22s`).

---

## 4. Key Architectural & UX Findings

1. **Public & Auth Surfaces (`LandingPage`, `LoginPage`, `RegistrationPage`, `ForgotPasswordPage`, `ExploreFarmsPage`, `JobsPage`, `AboutPage`):**
   - `LandingPage`, `LoginPage`, `DashboardPage`, and `FarmerFieldDetailsPage` were recently redesigned (`ea13666`..`3fe22ce`), while secondary public/auth pages (`RegistrationPage`, `ForgotPasswordPage`, `ExploreFarmsPage`, `JobsPage`, `AboutPage`) still use heavier `transition-all`, `font-black`, and inconsistent padding/radii.
2. **Shared Primitives (`index.css`, `StatCard`, `StatusBadge`, `LoadingSkeleton`, `EmptyState`, `DashboardLayout`, `PublicLayout`):**
   - `index.css` can standardize the unified easing curve `cubic-bezier(0.22, 1, 0.36, 1)` and 4px spacing/focus ring rules.
   - `StatusBadge`, `EmptyState`, and `LoadingSkeleton` should use consistent `12–16px` radii, tabular numbers, and hairline borders.
3. **Owner & Farmer Workspaces (40+ pages):**
   - Several secondary Owner/Farmer CRUD & listing pages (`MyFarmsPage`, `FieldManagementPage`, `FarmerDirectoryPage`, `PaymentDashboardPage`, `AssignmentManagementPage`, `IrrigationDashboardPage`, `SoilMonitoringDashboardPage`, `AIAnalysisDashboardPage`, etc.) have mixed `transition-all`, `font-black`, `animate-pulse`, and inconsistent header/table spacing.
   - All existing routes, Firebase auth, Spring Boot API calls, FastAPI inference, and bilingual Disease Intelligence must remain 100% intact.
