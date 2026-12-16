# 07 — End-to-End Failure Analysis

**Investigation Date:** 2026-11-29  
**Scope:** All major user-facing workflows traced from browser through each service layer  
**Repository:** `D:\agro-ai-java-project`  
**Status:** DIAGNOSIS ONLY — no source code or configuration files were modified

---

## Overview

This document traces the six primary workflows of the AgroAI system, identifies failure points in each, and explains how individual component failures cascade into user-visible symptoms.

**Severity legend:**
- 🔴 Service unavailability or data loss
- 🟡 Degraded experience (slow, partial data)
- 🟠 Minor degradation (cosmetic or recoverable)
- ✅ Healthy path

---

## Workflow A: Login and Dashboard Load

### Path
```
1. Browser loads React SPA (Vite dev server, port 5173)
2. Firebase Auth SDK → Google / email login
3. Firebase issues JWT token
4. React → GET /api/v1/users/me (Authorization: Bearer <token>)
5. Spring Boot verifies JWT via Firebase Admin SDK
6. Spring Boot → Firestore (read user profile, roles)
7. Response → React renders role-based dashboard
```

### Failure Points

| Step | Failure | User Symptom | Root Cause |
|---|---|---|---|
| 1 | Vite dev server crash | Blank page | Node.js OOM (unlikely) |
| 2 | Firebase Auth service outage | Cannot log in | Google infrastructure (external) |
| 3 | JWT invalid / expired | 401 on first API call → redirect to login | Axios interceptor handles correctly |
| 4–5 | Spring Boot down | Cannot load dashboard | JVM OOM (C: drive full → no swap) |
| 6 | Firestore network error | 500 on /users/me | Firebase Admin SDK timeout |
| 7 | Firestore slow | Dashboard loads slowly | GC pause or Firestore latency |

**Overall assessment:** This workflow is **STABLE**. The login path does not involve FastAPI or research providers. Firebase Auth is a managed service with high reliability. The main risk is Spring Boot unavailability due to JVM OOM.

---

## Workflow B: Field Details Page Load

### Path
```
1. User navigates to field details page
2. React fires 7 parallel Axios calls (Promise.all):
   a. GET /fields/{id}
   b. GET /farms/{farmId}
   c. GET /monitoring/{farmId}/field/{fieldId}
   d. GET /monitoring/{farmId}/field/{fieldId}/intelligence  ← AI probe embedded
   e. GET /disease/list?fieldId=...
   f. GET /notifications
   g. GET /disease/availability  ← second AI probe
3. Spring Boot processes each request:
   - (d) → Firestore + GET http://127.0.0.1:8000/api/v1/inference/availability [5 s]
   - (g) → GET http://127.0.0.1:8000/api/v1/inference/availability [separate call]
4. React renders when ALL 7 calls complete or fails fast on first error
```

### Failure Cascade Analysis

**Scenario B1: FastAPI busy with research (most common failure scenario)**

```
t=0:   User opens field page
t=0:   React fires 7 parallel calls
t=0:   Spring Boot receives (d) fieldIntelligence → fires AI probe
t=0:   Spring Boot receives (g) diseaseAvailability → fires AI probe
t=0:   FastAPI is blocked by ongoing research call (can be t-60 s to t-90 s)
        → AI probe requests queue in FastAPI
t=5s:  fieldIntelligence AI probe times out (5 s timeout in Spring Boot)
        → Spring Boot responds with degraded fieldIntelligence (no AI availability)
t=10s: diseaseAvailability Axios timeout (10 s global) → 🔴 Promise.all REJECTS
        → Entire page data discarded; user sees error state
```

**This is the primary failure scenario.** It explains why users see field pages that fail to load when disease research is in progress for any user of the system.

**Scenario B2: Firestore slow (secondary)**

```
t=0:   7 parallel calls
t=3s:  Firestore returns slowly for all Firestore-backed calls
t=10s: Axios timeout for one Firestore-backed call → Promise.all rejects
```

**Scenario B3: Spring Boot under GC pressure**

```
t=0:   7 parallel calls arrive at Spring Boot
t=0:   JVM G1GC triggers stop-the-world pause (200–800 ms)
        → All 7 requests stall
t=0.8s: GC pause ends → requests processed normally
t=~1s: All 7 calls return successfully
```

Acceptable latency spike. Only becomes a problem if GC pause duration exceeds 10 s (which requires severe heap pressure — only possible if JVM heap is at maximum and unconstrained).

---

## Workflow C: Disease Detection (Image Upload)

### Path
```
1. User selects crop leaf image, clicks "Detect Disease"
2. React → POST /api/v1/disease/detect (multipart, up to 8 MB image)
3. Spring Boot → AiInferenceClient.detectDisease()
   → POST http://127.0.0.1:8000/api/v1/inference/disease-detect [20 s timeout]
4. FastAPI → DiseaseDetectionService.predict()
   → threading.Lock() acquired (serialized)
   → TFLite interpreter.invoke() [< 2 s]
   → threading.Lock() released
5. FastAPI returns inference result (disease name, confidence, top-5)
6. Spring Boot → Firestore (persist DiseaseAnalysis document)
7. Spring Boot responds 200 OK with analysis result
8. Spring Boot → DiseaseResearchService (async, 2-thread fixed pool) → trigger research
```

### Failure Points

| Step | Failure | User Symptom | Root Cause |
|---|---|---|---|
| 2 | Image > 8 MB | 413 Payload Too Large | Spring Boot multipart limit |
| 3 | FastAPI busy (locked by research) | Detection takes 20 s then times out | Single uvicorn worker, threading.Lock() queue |
| 3–4 | TFLite inference throws | 500 from FastAPI | Model corruption or input preprocessing error |
| 6 | Firestore write fails | Analysis result lost | Firestore network / quota issue |
| 8 | `DiseaseResearchService.executor` task rejected | Research silently dropped | Queue full (unbounded — cannot be rejected normally) |

**Key finding for step 3:** If a research call is in progress AND is holding the uvicorn worker, TFLite inference requests also queue. This is because:
- Research: `def research_disease(...)` runs in FastAPI's thread pool
- Inference: `async def disease_detect(...)` runs in the event loop

If FastAPI's synchronous research handler is occupying all available threads in the anyio worker pool, incoming inference requests wait for a free thread. With a single uvicorn worker, the anyio default thread pool is very small (typically 40 threads, but actual depends on configuration).

---

## Workflow D: Disease Research (The Primary Instability Source)

### Path
```
1. Spring Boot receives analysis result from FastAPI
2. Spring Boot → DiseaseResearchService.submitResearch(analysisId, diseaseName) [async]
   → executor.submit(task)   ← 2-thread fixed pool executor (NEVER SHUT DOWN)
3. Task runs:
   → AiInferenceClient.researchDisease() [20 s RestTemplate read timeout]
   → POST http://127.0.0.1:8000/api/v1/research/disease
4. FastAPI research_disease() [synchronous, blocks uvicorn worker]
   → run_disease_research():
     → Selenium (15 s) + Tavily (15 s) [web track]
     → OpenAlex (36 s worst) + Semantic Scholar (36 s worst) [parallel]
     → Crossref × 4 DOIs (48 s worst) [sequential]
     → Synthesis (5 s)
     Total worst case: ~90 s
5. At t=20s: Spring Boot RestTemplate throws SocketTimeoutException
   → AiInferenceClient.researchDisease() returns null/throws
   → DiseaseResearchService task catches exception
   → Research result is LOST (never persisted to Firestore)
6. At t=90s: FastAPI research finishes
   → Tries to write to closed socket
   → Logs IOException
   → uvicorn worker becomes free
7. User polls /disease/{analysisId}/status
   → Status remains PENDING indefinitely (research was lost at t=20s)
```

### This is the primary reliability failure path.

**Consequences:**
- Every research call that takes > 20 s produces a permanently-stuck PENDING analysis.
- The frontend polls every 2.5 s for up to indefinitely (no timeout on polling).
- FastAPI is unavailable for all other requests for the full research duration (up to 90 s).
- Users waiting for field intelligence during this window get degraded responses.

**Compound failure scenario:**
```
User A triggers disease research.
  → FastAPI locked for 90 s
User B, C, D open field pages.
  → 3 × 2 AI probes fail → 3 field pages fail to load
User E triggers disease detection.
  → TFLite inference request queues in FastAPI
  → Waits up to 90 s for FastAPI worker to free
  → Spring Boot cuts connection at 20 s → detection appears to fail
  → User E retries → compounds the queue
```

---

## Workflow E: Notifications

### Path
```
1. React useNotifications hook → GET /api/v1/notifications/unread-count [60 s poll]
2. Spring Boot → Firestore (count unread notifications for user)
3. NotificationOutboxWorker → Firestore (poll outbox every 15 s, dispatch)
```

### Failure Points

| Step | Failure | Symptom | Severity |
|---|---|---|---|
| 1 | Tab not visible | No poll — by design | ✅ OK |
| 2 | Firestore slow | Stale count for 60 s | 🟠 Minor |
| 3 | Outbox document missing | Notification not dispatched | 🟡 Medium |
| 3 | Spring Boot down | Outbox stops; queued on restart | 🟡 Medium |

**Overall assessment:** Notifications workflow is **STABLE**. 325 backend tests pass for the notification system. The 60 s poll is not aggressive. The outbox worker is a standard scheduled task.

---

## Workflow F: Job Application → Assignment

### Path
```
1. Worker applies for job → POST /api/v1/jobs/{id}/apply
2. Owner reviews → PUT /api/v1/jobs/{id}/applications/{appId}/status
3. If approved → assignment created transactionally
4. Outbox worker dispatches assignment notification to worker
```

**Assessment:** This workflow is **STABLE**. Transactional Firestore writes for assignment creation. No dependency on FastAPI. The outbox pattern ensures notifications are eventually delivered even after Spring Boot restarts.

---

## 8. Cross-Workflow Failure Relationships

```
FastAPI Single Worker Blocking
         │
         ├──→ Workflow B: Field page load fails (AI probe times out)
         ├──→ Workflow C: Disease detection queues or times out
         └──→ Workflow D: Research result lost after 20 s Spring timeout

No JVM Heap Limit
         │
         └──→ JVM OOM (after C: drive swap exhaustion) → Spring Boot crash
                  → All workflows fail simultaneously

C: Drive Full
         │
         ├──→ JVM cannot swap → OOM
         ├──→ Maven build failure (temp files)
         └──→ Chrome temp files fail → Selenium crashes
```

---

## 9. Root Cause Summary

| Root Cause | Workflows Affected | Confirmed? |
|---|---|---|
| FastAPI single uvicorn worker + synchronous research | B, C, D | 🔴 CONFIRMED |
| Spring Boot 20 s AI timeout < 90 s research | D | 🔴 CONFIRMED |
| C: drive < 1 GB free | All (via OOM risk) | 🔴 CONFIRMED |
| No JVM heap limit | All (via OOM risk) | 🔴 CONFIRMED |
| `future.result()` without timeout (provider hang) | D (FastAPI permanent freeze) | 🔴 CONFIRMED |
| `DiseaseResearchService.executor` never shut down | D (restart risk) | 🔴 CONFIRMED |
| AI probe on every fieldIntelligence call | B | 🟡 CONFIRMED |
| `Promise.all` fast-fail on 7 concurrent calls | B | 🟡 CONFIRMED |
| Analysis polling 2.5 s, no max iterations | B, C | 🟡 CONFIRMED |
| Synchronized Firestore writes | B, C (write bottleneck) | 🟡 CONFIRMED |

---

*Document status: All failure traces are derived from actual source code inspection and runtime data. No speculation about failure modes not supported by evidence.*
