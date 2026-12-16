# 06 — Frontend Request and Polling Audit

**Investigation Date:** 2026-11-29  
**Component:** React 19 / TypeScript / Vite frontend, PID 58328, port 5173  
**Repository:** `D:\agro-ai-java-project\frontend\`  
**Status:** DIAGNOSIS ONLY — no source code or configuration files were modified

---

## 1. API Client Configuration

### 1.1 Global Axios Instance
```typescript
// frontend/src/services/apiClient.ts
const apiClient = axios.create({
  baseURL: 'http://localhost:8080/api/v1',
  timeout: 10000,   // 10 s — applies to ALL requests by default
});
```

The global 10 s timeout applies to every request unless overridden. This is a reasonable default for most endpoints but too short for:
- Disease research polling (research can take 90 s backend-side)
- Field intelligence (5 s backend-side AI probe + Firestore reads)

### 1.2 Per-Service Timeout Overrides
| Service | Timeout | Method |
|---|---|---|
| `monitoringService.triggerDiseaseResearch()` | 90,000 ms (90 s) | Per-request `{ timeout: 90000 }` override |
| `monitoringService.getFieldIntelligence()` | 15,000 ms (15 s) | Per-request `{ timeout: 15000 }` override |
| All other services | 10,000 ms (10 s) | Global default |

**Assessment:**
- 90 s timeout for research trigger is correct (matches maximum research duration).
- 15 s timeout for field intelligence is appropriate (5 s AI probe + Firestore).
- Global 10 s is acceptable for CRUD operations but may be too short for analysis status polling if the backend is under load.

---

## 2. `FieldDetailsPage` — Parallel Request Burst on Load

### 2.1 Initial Load: 7 Concurrent Requests

When a user opens any field details page, `FieldDetailsPage.tsx` fires these calls simultaneously via `Promise.all`:

```typescript
// frontend/src/pages/FieldDetailsPage.tsx
await Promise.all([
  fetchFieldDetails(),            // GET /fields/{id}
  fetchFarmDetails(),             // GET /farms/{farmId}
  fetchMonitoringData(),          // GET /monitoring/{farmId}/field/{fieldId}
  fetchFieldIntelligence(),       // GET /monitoring/{farmId}/field/{fieldId}/intelligence  ← 15 s timeout, hits AI probe
  fetchAnalysisList(),            // GET /disease/list?fieldId=...
  fetchNotifications(),           // GET /notifications
  diseaseAvailability(),          // GET /disease/availability  ← proxies to FastAPI
]);
```

**Key observations:**
1. `fetchFieldIntelligence()` triggers the backend AI availability probe (5 s FastAPI call). If FastAPI is busy with research, this call waits up to 5 s before timing out or succeeding degraded.
2. `diseaseAvailability()` directly calls a backend endpoint that proxies to FastAPI availability. This is a **second** concurrent AI probe from the same page load.
3. Both AI-related calls run simultaneously via `Promise.all`, which means the page cannot render until all 7 calls complete or fail.
4. Under slow network or busy backend, this single page open generates 7 backend DB/AI reads simultaneously.

**Consequence:** Opening a field page when FastAPI is busy with research causes the page to stall for up to 10 s (global axios timeout for `diseaseAvailability`) or 15 s (fieldIntelligence timeout).

### 2.2 Analysis Status Polling (2.5-second interval)

```typescript
// FieldDetailsPage.tsx
useEffect(() => {
  if (analysisStatus === 'PENDING' || analysisStatus === 'PROCESSING') {
    const interval = setInterval(async () => {
      await fetchAnalysisStatus(analysisId);
    }, 2500);
    return () => clearInterval(interval);
  }
}, [analysisStatus, analysisId]);
```

**Rate:** 24 requests per minute while analysis is in-flight.

**Issues:**
1. **No maximum iteration limit** — if the backend never updates the status (e.g., research result was lost because Spring Boot cut the 20 s AI connection), the polling continues indefinitely until the page is closed.
2. 2.5 s is aggressive. If 10 users are simultaneously watching a pending analysis, that is 10 × 24 = 240 status polling requests per minute to the backend, all reading Firestore.
3. **No exponential backoff** — after 60 s of polling with no status change, the interval should increase.

---

## 3. `useNotifications` Hook — Polling

```typescript
// frontend/src/hooks/useNotifications.ts
const POLL_INTERVAL = 60000;  // 60 seconds

useEffect(() => {
  const interval = setInterval(() => {
    if (document.visibilityState === 'visible') {
      fetchNotificationCount();
    }
  }, POLL_INTERVAL);
  return () => clearInterval(interval);
}, []);
```

**Assessment:**
- 60 s interval is reasonable.
- **Visibility-aware** — skips fetch when tab is hidden. ✅
- Cleanup via `clearInterval` on unmount. ✅
- Does not poll when tab is backgrounded, which is correct behavior.

**No issues identified** with this component.

---

## 4. Disease Availability Calls — Duplication Across Pages

The `diseaseAvailability()` call (which proxies to FastAPI `/api/v1/inference/availability`) is made independently on:

| Page | When called |
|---|---|
| `FieldDetailsPage` | On every field page load (part of `Promise.all`) |
| `AnalysisProcessingPage` | On component mount |
| `AnalysisResultPage` | On component mount |
| `FarmMonitoringController` backend | On every `fieldIntelligence` request |

If a user navigates from `FieldDetailsPage` → `AnalysisProcessingPage` → `AnalysisResultPage`, the AI availability endpoint is probed **at least 3 times** in the same session for the same disease analysis workflow. Each probe goes: React → Spring Boot → FastAPI.

**There is no client-side caching or deduplication** of the availability status. If FastAPI is healthy at the start of the session, it will almost certainly still be healthy 10 seconds later; re-probing is wasteful.

**Recommended fix:** Cache the availability result client-side for 30 seconds (or at session level), or remove the probe from `AnalysisResultPage` where the analysis is already complete.

---

## 5. `monitoringService` — Key Requests

### 5.1 `getFieldIntelligence`
```typescript
// monitoringService.ts
getFieldIntelligence: (farmId, fieldId) =>
  apiClient.get(`/monitoring/${farmId}/field/${fieldId}/intelligence`, {
    timeout: 15000,
  })
```
Correct timeout. Called on every field load. Backend performs AI probe synchronously.

### 5.2 `triggerDiseaseResearch`
```typescript
// monitoringService.ts
triggerDiseaseResearch: (farmId, fieldId, payload) =>
  apiClient.post(`/monitoring/${farmId}/field/${fieldId}/disease-research`, payload, {
    timeout: 90000,
  })
```
Correct timeout for the research trigger. This call submits a research request and expects a 202 Accepted response with an `analysisId`. The 90 s timeout covers the full backend round-trip.

---

## 6. Error Handling Assessment

### 6.1 `Promise.all` Failure Behavior
If any of the 7 parallel calls in `FieldDetailsPage` throw, `Promise.all` rejects immediately and the remaining in-flight calls are abandoned (but not cancelled — Axios has no built-in cancellation on reject). The page may enter an error state, discarding all partially loaded data.

**Recommended improvement (future):** Use `Promise.allSettled` to allow partial success, showing whichever data loaded successfully while gracefully handling individual failures.

### 6.2 Axios Interceptor
```typescript
// apiClient.ts
apiClient.interceptors.response.use(
  response => response,
  error => {
    // Error logging, token refresh, 401 redirect
    return Promise.reject(error);
  }
);
```
Standard error interceptor. Correctly handles 401 (Firebase token expiry → redirect to login). No retries implemented in the interceptor (by design — retrying idempotent GETs would be safe, but POST retries are risky without idempotency keys).

---

## 7. Summary of Frontend Request Findings

| # | Finding | Severity | Confirmed? |
|---|---|---|---|
| 1 | `FieldDetailsPage` fires 7 parallel requests on load, including 2 AI probes | 🟡 MEDIUM | CONFIRMED |
| 2 | Analysis status polls at 2.5 s with no max iteration or backoff | 🟡 MEDIUM | CONFIRMED |
| 3 | `diseaseAvailability` called 3+ times across consecutive pages (no cache) | 🟡 MEDIUM | CONFIRMED |
| 4 | `Promise.all` fails fast — partial results discarded on any single failure | 🟡 MEDIUM | CONFIRMED |
| 5 | 10 s global axios timeout may cause premature failure under high backend load | 🟠 LOW | CONFIRMED |
| 6 | `useNotifications` polling — 60 s, visibility-aware, correct | ✅ OK | CONFIRMED CORRECT |
| 7 | Research trigger 90 s timeout — correct | ✅ OK | CONFIRMED CORRECT |
| 8 | FieldIntelligence 15 s timeout — correct | ✅ OK | CONFIRMED CORRECT |

---

*Document status: All findings are from actual source code inspection (`frontend/src/services/apiClient.ts`, `frontend/src/services/monitoringService.ts`, `frontend/src/pages/FieldDetailsPage.tsx`, `frontend/src/hooks/useNotifications.ts`) performed 2026-11-29.*
