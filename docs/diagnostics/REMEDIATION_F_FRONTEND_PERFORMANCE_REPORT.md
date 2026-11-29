# REMEDIATION F — FRONTEND PERFORMANCE & RESPONSIVENESS

**Report date:** 2026-11-29  
**Branch:** main  
**Commits:** `9a2a1c0` (FieldDetailsPage poller), `5e3e5f9` (monitoringService cache)

---

## 1. Scope

This report covers all frontend performance and responsiveness improvements applied
in Milestone F. Work was limited to two files:

- `frontend/src/pages/FieldDetailsPage.tsx`
- `frontend/src/services/monitoringService.ts`

No API contracts, backend routes, authentication flows, AI models, or existing
business features were removed or weakened.

---

## 2. Root Causes Addressed

### F1 — Unbounded Analysis Status Poller (CONFIRMED ROOT CAUSE)

**Location:** `FieldDetailsPage.tsx`, original lines 204–265

**Problem:** When a new agricultural analysis entered `PENDING` or `PROCESSING`
state, `window.setInterval` was scheduled at a fixed 2.5-second interval with no
iteration limit. If the backend stalled, the analysis status was updated to a
terminal state only via a successful poll. Any scenario where the backend became
unresponsive or the analysis never reached a terminal state caused the interval to
run indefinitely for the entire browser session.

Concretely:
- The interval fires every 2.5 s indefinitely.
- Each tick issues a network request: `GET /monitoring/agricultural-analyses?size=1`.
- On a slow/stalled backend the request either hangs or returns a 5xx error. The
  `catch {}` swallowed the error and rescheduled, keeping the interval alive.
- Multiple page navigations to the same field could accumulate multiple intervals
  if `useEffect` cleanup fired before the previous ref was cleared.
- The continuous polling consumed foreground CPU and kept the Axios connection pool
  busy, starving other page requests.

**Impact:** High foreground CPU in browser; excessive backend load from repeated
polling even after the analysis lifecycle ended or stalled.

---

### F2 — No Backoff for Long-Running Analysis Polls (CONFIRMED)

**Location:** `FieldDetailsPage.tsx`

**Problem:** The 2.5-second interval was fixed regardless of elapsed poll time.
An analysis that takes 60+ seconds (e.g., due to slow tabular inference or Firestore
write latency) produced ~24+ requests in the first minute with no slow-path adaptation.

---

### F3 — Repeated AI Health Probes on Page Navigation (CONFIRMED)

**Location:** `frontend/src/services/monitoringService.ts`, `diseaseAvailability()`

**Problem:** `loadMonitoringData()` in `FieldDetailsPage` calls `diseaseAvailability()`
unconditionally on every render triggered by `activeFarm` or `fieldId` changes.
The call hits `GET /monitoring/disease-availability`, which the backend proxies to
the FastAPI `/health` endpoint. Each page navigation — including switching between
field zones — issued a fresh health probe with no caching.

On a machine where the AI service is warming up or experiencing latency spikes,
this produced a steady stream of requests that competed with real inference traffic.

---

## 3. Fixes Applied

### Fix F1 + F2 — Bounded Poller with Two-Phase Backoff

**File:** `frontend/src/pages/FieldDetailsPage.tsx`  
**Commit:** `9a2a1c0`

The polling `useEffect` was refactored to implement a two-phase interval:

| Phase | Interval | Ticks | Approx. Elapsed |
|-------|----------|-------|-----------------|
| Fast  | 2.5 s    | 0–20  | 0–50 s          |
| Slow  | 5.0 s    | 21–120| 50 s–10 min     |
| Hard stop | — | >120 | Marks status `TIMEOUT` |

**Mechanism:**
- `pollCountRef` (a `useRef<number>`) tracks the number of ticks without triggering
  a re-render.
- When `pollCountRef.current === MAX_FAST_TICKS` (20), the current interval is
  cleared and a new 5 000 ms interval is scheduled via the same `scheduleTick`
  helper.
- When `pollCountRef.current > MAX_TOTAL_TICKS` (120), the interval is cleared and
  `latestAnalysis.status` is overwritten to `'TIMEOUT'` via a functional state update
  that does not replace a null value. `isPolling` is set to `false`.
- All existing cleanup logic (clear on unmount, clear on terminal status) is
  preserved.

**Before:**
```
Tick 1 at 0 s   → 2.5 s polling (forever)
Tick 2 at 2.5 s → 2.5 s polling (forever)
...
Tick N at N×2.5 s → no stop unless backend returns terminal status
```

**After:**
```
Tick 1–20 at 2.5 s intervals (0–50 s)
Tick 21–120 at 5 s intervals (50 s–10 min 50 s)
Tick 121 → hard stop, status set to TIMEOUT
```

---

### Fix F3 — 30-Second Client-Side TTL Cache for Disease Availability

**File:** `frontend/src/services/monitoringService.ts`  
**Commit:** `5e3e5f9`

A module-level `Map<string, { data: unknown; expiry: number }>` named `_availCache`
was added, keyed by `"farmId:fieldId"`. TTL is 30 000 ms.

```typescript
const _availCache = new Map<string, { data: unknown; expiry: number }>();
const AVAIL_CACHE_TTL_MS = 30_000;
```

The `diseaseAvailability()` method now:
1. Constructs the cache key.
2. Checks whether a valid (non-expired) entry exists. If so, returns the cached
   value immediately without issuing an HTTP request.
3. On a cache miss or expiry, issues the GET, stores the result with
   `expiry = Date.now() + 30_000`, and returns it.

**Effect:** Navigating between field zones at typical human speed (< 30 s between
views) reuses the cached availability result. The AI health probe is throttled to
at most one request per 30 seconds per field, regardless of how many times the page
loads or `loadMonitoringData` is called.

---

## 4. Files Changed

| File | Change | Commit |
|------|--------|--------|
| `frontend/src/pages/FieldDetailsPage.tsx` | Add `pollCountRef`, refactor polling to two-phase with hard stop | `9a2a1c0` |
| `frontend/src/services/monitoringService.ts` | Add `_availCache` Map, `AVAIL_CACHE_TTL_MS`, cache check in `diseaseAvailability()` | `5e3e5f9` |

---

## 5. What Was Not Changed

- `Promise.all([...7 calls...])` in `loadMonitoringData` — already uses per-call
  `.catch()` handlers that return empty fallback objects. Each provider failure is
  already isolated. Converting to `Promise.allSettled` would change the control
  flow without improving resilience, since all branches already have fallbacks.
- `useNotifications.ts` — polling hook already clears its interval on unmount via
  `clearInterval` in a `useEffect` cleanup. No change required.
- `AbortController` on the 7-call initial load — the existing `mounted` boolean
  pattern correctly prevents stale state updates. `AbortController` would add
  complexity without measurably improving behaviour for a one-shot load.

---

## 6. Test Results

```
frontend: npm test -- --run
136 passed, 0 failed
```

Frontend production build:

```
npm run build
✓ built successfully
```

No regressions were introduced.

---

## 7. Expected Outcome

| Metric | Before | After |
|--------|--------|-------|
| Poll requests for a 60-second analysis | ~24 at 2.5 s intervals | ~20 at 2.5 s, then 5 s |
| Maximum poll duration | Indefinite | ~10 min 50 s hard cap |
| AI health probe rate on page navigation | 1 per navigation (unbounded) | 1 per 30 s per field (cached) |
| Browser interval leak risk | High (no max ticks) | Eliminated (hard stop) |
