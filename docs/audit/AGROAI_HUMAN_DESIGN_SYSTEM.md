# AgroAI — Human-Designed System Specification

**Version:** 1.0  
**Date:** 2026-11-28  
**Methodology:** `skills/unslop/SKILL.md` + `skills/unslop/references/tokens.md` (Damir Sokolovsky `@heydamir`, CC BY 4.0)

---

## 1. Color System (`frontend/src/index.css`)

| Role | Light (`rgb(...)`) | Dark (`.dark`) | Usage |
|---|---|---|---|
| **Page Background** | `247 246 242` (`#F7F6F2`) | `19 22 20` (`#131614`) | Warm field-notebook neutral canvas |
| **Card Surface** | `255 255 255` (`--color-surface-container-lowest`) | `24 28 25` | Raised operational cards & tables |
| **Subtle Surface** | `250 249 245` (`--color-surface-container-low`) | `29 34 30` | Inputs, nested readouts, table headers |
| **Primary Accent** | `27 77 50` (`#1B4D32`) | `82 163 115` (`#52A373`) | Primary CTA, active selection, key status |
| **Secondary Accent** | `45 106 79` (`#2D6A4F`) | `104 166 130` | Hover state for primary buttons |
| **Primary Text** | `28 25 20` (`--color-on-surface`) | `229 227 220` | Headings, primary values, body copy |
| **Secondary Text** | `94 88 78` (`--color-on-surface-variant`) | `163 159 149` | Labels, metadata, table headers |
| **Hairline Border** | `226 221 213` (`--color-outline-variant`) | `42 50 43` | Quiet 1px borders (`border-outline-variant/40`) |
| **Semantic Error** | `186 26 26` | `242 139 130` | Validation errors, critical alerts |
| **Semantic Status** | `StatusBadge.tsx` muted ramps (`success`, `warning`, `danger`, `info`, `neutral`) | Dark-mode tuned equivalents | Status indicators with 6px status dot |

---

## 2. Typography Scale

- **Interface Font:** `'Plus Jakarta Sans', system-ui, -apple-system, sans-serif` (supports Latin & Bengali fallback cleanly)
- **Icons:** `Material Symbols Outlined` (`16px`–`20px` in controls/nav, muted or secondary text color)
- **Scale & Weights:**
  - Meta / Captions / Table Headers: `11px`–`12px`, `font-medium` (`500`) or `font-semibold` (`600`), sentence case (avoid `uppercase tracking-wider`)
  - Body & Form Controls: `13px`–`14px`, `font-normal` (`400`) / `font-medium` (`500`)
  - Section Headings: `15px`–`18px`, `font-semibold` (`600`) / `font-bold` (`700`)
  - Page Titles: `24px`–`30px`, `font-bold` (`700`), `-0.02em` tracking
  - Numeric Figures: Always `tabular-nums` (and `font-mono` for IDs, DOIs, coordinates, and telemetry packets)
  - Avoid `font-black` (`900`) and `font-extrabold` (`800`) on standard UI chrome

---

## 3. Spacing, Radius & Depth

- **4px Grid:** `4, 8, 12, 16, 20, 24, 32, 48` (`gap-2`, `gap-3`, `gap-4`, `gap-6`, `p-4`, `p-5`, `p-6`)
- **Radius Scale (Nested Math):**
  - Badges / Tags / Keycaps: `rounded-md` (`6px`)
  - Inputs / Buttons / Table Rows: `rounded-lg` (`8px`) or `rounded-xl` (`12px`)
  - Cards / Panels: `rounded-2xl` (`16px`)
- **Depth:** Light theme uses `shadow-xs` / `shadow-sm` + `1px` hairline border; dark theme relies on surface contrast + hairlines. No colored glows.

---

## 4. Controls, States & Motion

- **Buttons:**
  - Primary: `bg-primary hover:bg-secondary text-on-primary rounded-lg/xl transition-colors active:scale-[0.98]`
  - Secondary: `bg-surface-container-lowest border border-outline-variant/60 hover:bg-surface-container-low text-on-surface rounded-lg/xl transition-colors`
- **Form Inputs:** `h-10` or `h-11`, `rounded-lg`, `bg-surface-container-low border border-outline-variant/40 focus:bg-surface-container-lowest focus:ring-2 focus:ring-primary/30 outline-none transition-colors`
- **Motion:**
  - Unified curve: `--ease-agro: cubic-bezier(0.22, 1, 0.36, 1)`
  - Explicit properties only (`transition-colors`, `transition-shadow`, `transition-[transform,opacity]`); avoid `transition-all` and `hover:scale`
  - `animate-pulse` reserved strictly for live telemetry dots, active `PROCESSING` states, and `LoadingSkeleton`
  - `@media (prefers-reduced-motion: reduce)` enforced in `index.css`
- **Accessibility:**
  - `:focus-visible` `2px` primary outline on all interactive elements
  - Modals must expose `role="dialog"`, `aria-modal="true"`, and Escape key dismissal
