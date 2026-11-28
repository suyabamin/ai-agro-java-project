# AgroAI — M7 Final Human Design QA Report

**Date:** 2026-11-28  
**Environment:** Vite dev server (`http://127.0.0.1:5173/`) + Playwright Chromium (`1.65.0` headless fallback after browser subagent `77bc33bc-0377-44e9-9c51-ac4a7197c4d1` hit `HTTP 429 RESOURCE_EXHAUSTED`)  
**Note:** Spring Boot (`:8080`) and FastAPI (`:8000`) were not running during frontend-only Playwright QA.

---

## 1. Final Decision

**CONDITIONALLY ACCEPTED** — All `56` public route × viewport checks (`7` routes × `8` viewports) passed layout/overflow/image checks, all `16` Vitest files (`125/125` tests) passed, production build (`217` modules) passed with `0` errors, and protected route guards cleanly redirected to `/login`. Authenticated Owner and Farmer live browser QA remains **`AUTH_REQUIRED`**, and `/explore` & `/jobs` live data fetching remains **`BLOCKED`** without the Spring Boot backend running.

---

## 2. Public Route × Viewport Matrix (`56` Checks)

Viewports tested: `1440×900`, `1280×800`, `1024×768`, `768×1024`, `430×932`, `390×844`, `375×812`, `360×800`.

| Route | HTTP | Overflow (`scrollWidth > innerWidth`) | Broken Images | Failed HTTP (>=400) | Console Errors | Status |
|---|---:|---:|---:|---:|---:|---|
| `/` | `200` (8/8) | `0/8` | `0/8` | `0/8` | `0/8` | **PASS** |
| `/login` | `200` (8/8) | `0/8` | `0/8` | `0/8` | `0/8` | **PASS** |
| `/register` | `200` (8/8) | `0/8` | `0/8` | `0/8` | `0/8` | **PASS** |
| `/forgot-password` | `200` (8/8) | `0/8` | `0/8` | `0/8` | `0/8` | **PASS** |
| `/about` | `200` (8/8) | `0/8` | `0/8` | `0/8` | `0/8` | **PASS** |
| `/explore` | `200` (8/8) | `0/8` | `0/8` | `0/8` | `8/8` (`net::ERR_CONNECTION_REFUSED` to `:8080` API; graceful error banner rendered) | **PASS** (UI) / **BLOCKED** (live API) |
| `/jobs` | `200` (8/8) | `0/8` | `0/8` | `0/8` | `8/8` (`net::ERR_CONNECTION_REFUSED` to `:8080` API; graceful `Network Error` + empty state rendered) | **PASS** (UI) / **BLOCKED** (live API) |

---

## 3. Accessibility, Interactions & Protected Route Guards

| Check | Result | Details |
|---|---|---|
| **Mobile Navigation (`/` at `375×812`)** | **PASS** | Hamburger button visible (`hasMenuBtn: true`), toggles drawer (`aria-expanded="true"`) |
| **Keyboard Focus (`/login` at `1280×800`)** | **PASS** | Tab navigation reaches `<A>` with `outlineStyle: "solid"`, `outlineWidth: "2px"` |
| **Reduced Motion (`prefers-reduced-motion: reduce`)** | **PASS** | Verified with Playwright `emulateMedia({ reducedMotion: 'reduce' })` + `index.css` media query |
| **Scroll Reveal Defect Found & Fixed** | **PASS** | `useScrollReveal.ts` previously missed sections jumped past on fast scroll; added `getBoundingClientRect().top <= window.innerHeight - 20` check + `scroll` listener, then re-verified all 56 matrix rows & `landing-1440x900.png` |
| **Protected Route Guard (`/dashboard`)** | **PASS** | Redirected cleanly to `http://127.0.0.1:5173/login` |
| **Protected Route Guard (`/farmer/dashboard`)** | **PASS** | Redirected cleanly to `http://127.0.0.1:5173/login` |
| **Protected Route Guard (`/farmer/fields/test-field`)** | **PASS** | Redirected cleanly to `http://127.0.0.1:5173/login` |
| **Authenticated Owner & Farmer Flows** | **AUTH_REQUIRED** | Real Firebase authentication unavailable in headless QA; no mock auth used |

---

## 4. Final Regression Tests & Build

- **Vitest (`npm test -- --run`):** **PASS** — `16` test files, `125/125` tests passed (`7.10s`).
- **Production Build (`npm run build`):** **PASS** — `tsc -b && vite build`, `217` modules transformed, `0` errors (`1.10s`).

---

## 5. Screenshot Evidence (`scratch/screenshots/`)

- `landing-1440x900.png`
- `landing-375x812.png`
- `login-1280x800.png`
- `login-375x812.png`
- `register-1280x800.png`
- `jobs-375x812.png`
- `explore-1280x800.png`
- `about-1280x800.png`

---

## 6. Git Status & Commits

- **Preserved Commits:** `599163f`, `0729946`, `b83440e`
- **M7 Fix:** `frontend/src/hooks/useScrollReveal.ts` + M7 audit reports
- **Preserved Uncommitted User Files:** `frontend/index.html`, `CreateFarmModal.tsx`, `FarmMembersModal.tsx`, `FarmSwitcher.tsx`, `StatusBadge.tsx`, `MyApplicationsPage.tsx`, `MEMORY.md` (untouched)
