# 01 — Project Architecture and Dependency Audit

**Investigation Date:** 2026-11-29  
**Investigator:** Automated diagnostic agent  
**Repository:** `D:\agro-ai-java-project`  
**Status:** DIAGNOSIS ONLY — no source code or configuration files were modified

---

## 1. Service Map

```
Browser (Chrome / Firefox)
        │
        │ HTTP  (port 5173 dev / 80 prod)
        ▼
┌─────────────────────┐
│   React 19 / Vite   │  Frontend SPA
│   TypeScript        │  Tailwind CSS
│   Firebase Auth SDK │
└─────────┬───────────┘
          │ Axios HTTP  (port 8080)
          │ Firebase Auth token in Authorization header
          ▼
┌─────────────────────────────────────────────────────┐
│          Spring Boot 3.3.6  / Java 21               │  Main Backend
│                                                     │
│  Controllers (REST)                                 │
│  ├─ AuthController                                  │
│  ├─ FarmController / FieldController                │
│  ├─ FarmMonitoringController                        │
│  ├─ DiseaseAnalysisController                       │
│  ├─ NotificationController                          │
│  ├─ JobApplicationController / AssignmentController │
│  └─ HealthController                               │
│                                                     │
│  Services                                           │
│  ├─ DiseaseAnalysisService          → Firestore     │
│  ├─ DiseaseResearchService          → AiInferenceClient │
│  ├─ AgriculturalAnalysisService     → AiInferenceClient │
│  ├─ FirebaseHealthService           → Firebase Admin │
│  ├─ NotificationOutboxWorker (sched)→ Firestore     │
│  └─ IrrigationPlanningService       → Firestore     │
│                                                     │
│  Repositories (Firestore via Admin SDK)             │
│  ├─ FirestoreFieldMonitoringRepository              │
│  ├─ FirestoreNotificationRepository                 │
│  └─ (others)                                        │
│                                                     │
│  Executors                                          │
│  ├─ analysisTaskExecutor  (4c/8max/50q)             │
│  └─ DiseaseResearchService.executor (2-thread fixed)│
└─────────┬───────────────────────────────────────────┘
          │ RestTemplate HTTP  (port 8000, 20 s timeout)
          │ AiInferenceClient / AiServiceHealthClient
          ▼
┌─────────────────────────────────────────────────────┐
│   FastAPI / uvicorn (single worker)   AI Service    │
│   Python 3.12                                       │
│                                                     │
│  Endpoints                                          │
│  ├─ GET  /health                                    │
│  ├─ GET  /api/v1/health/diagnostics                 │
│  ├─ GET  /api/v1/inference/availability             │
│  ├─ GET  /api/v1/inference/tabular/availability     │
│  ├─ POST /api/v1/inference/disease-detect           │
│  ├─ POST /api/v1/inference/tabular/predict          │
│  └─ POST /api/v1/research/disease   ← SYNCHRONOUS  │
│                                                     │
│  Services                                           │
│  ├─ DiseaseDetectionService  (TFLite, threading.Lock)│
│  ├─ DiseaseResearchService   (ThreadPoolExecutor)   │
│  └─ TabularModelService      (joblib, lazy-loaded)  │
│                                                     │
│  Research Providers (HTTP / Selenium)               │
│  ├─ OpenAlexProvider          (12 s timeout, 2 retry)│
│  ├─ CrossrefProvider          (12 s, per-DOI seq)   │
│  ├─ SemanticScholarProvider   (12 s timeout, 2 retry)│
│  ├─ BangladeshAgriProvider    (static, no network)  │
│  ├─ TavilySearchProvider      (15 s, fallback only) │
│  └─ SeleniumGoogleProvider    (15 s, CAPTCHA-safe)  │
└─────────────────────────────────────────────────────┘
          │ Firebase Admin SDK (gRPC + HTTP/2)
          ▼
┌─────────────────────────────────────────────────────┐
│          Cloud Firestore  (agroai-dev project)      │
│          Firebase Authentication                    │
│          Cloudflare R2  (image storage)             │
│          External Research APIs (OpenAlex etc.)     │
└─────────────────────────────────────────────────────┘
```

---

## 2. Technology Stack — Verified

### Frontend
| Component | Version | Source |
|---|---|---|
| React | 19.x | `frontend/package.json` |
| TypeScript | 5.x | `frontend/package.json` |
| Vite | 6.x | `frontend/package.json` |
| Tailwind CSS | 3.x | `frontend/package.json` |
| Axios | ^1.x | `frontend/src/services/apiClient.ts` |
| Firebase Auth SDK | 11.x | `frontend/package.json` |

### Main Backend
| Component | Version | Source |
|---|---|---|
| Java / JDK | Temurin 21.0.13 | `mvn --version` output |
| Spring Boot | 3.3.6 | `backend/pom.xml` |
| Firebase Admin SDK | 9.x | `backend/pom.xml` |
| Spring Security | 6.x (via Boot) | `backend/pom.xml` |
| Tomcat (embedded) | 10.x (via Boot) | default |

### AI Service
| Component | Version | Source |
|---|---|---|
| Python | 3.12.x | runtime probe |
| FastAPI | 0.x | `ai-service/requirements.txt` |
| uvicorn | 0.x | startup command |
| TensorFlow Lite / LiteRT | — | `ai-service/app/core/inference.py` |
| joblib | — | `ai-service/app/core/tabular_model.py` |
| httpx | — | provider files |
| selenium | — | `ai-service/app/services/providers/base.py` |

---

## 3. Data Flow — Key Operations

### 3A. Field Intelligence Load (called on every field page open)
```
Browser → GET /api/v1/monitoring/{farmId}/field/{fieldId}/intelligence
         Spring Boot → Firestore (read monitoring docs)
                     → GET http://127.0.0.1:8000/api/v1/inference/availability (5 s timeout)
                     ← (AI availability response or timeout)
         Spring Boot ← aggregated response
Browser ← JSON
```
**Risk:** Every field page open blocks on AI availability probe. If FastAPI is busy with research (can be 90 s), this 5 s probe times out for every concurrent user.

### 3B. Disease Detection + Research
```
Browser → POST /api/v1/disease/detect  (multipart, 8 MB max image)
         Spring Boot → AiInferenceClient.detectDisease()
                     → POST http://127.0.0.1:8000/api/v1/inference/disease-detect (20 s timeout)
                     ← TFLite result (fast, < 2 s)
         Spring Boot → Firestore (persist analysis result)
                     → DiseaseResearchService (async, using 2-thread fixed pool)
                        → AiInferenceClient.researchDisease()
                        → POST http://127.0.0.1:8000/api/v1/research/disease (20 s timeout)
                             FastAPI research_disease (synchronous, blocks uvicorn worker)
                             → ThreadPoolExecutor(4): OpenAlex + SemanticScholar + web track
                             → Crossref per-DOI (sequential, up to 4 × 12 s)
                             → Selenium (15 s page load) or Tavily (15 s)
                             ← synthesis (up to 90 s total)
                        ← 20 s timeout: Spring cuts connection; FastAPI continues running
         Spring Boot → Firestore (persist research when it arrives; or timeout)
Browser ← 202 Accepted + analysisId
```
**Risk:** Spring Boot cuts the HTTP connection at 20 s. FastAPI research continues up to 90 s, locking the single uvicorn worker. Result is never returned to Spring Boot.

### 3C. Tabular Prediction (Water Need / Field Status / Crop Recommendation)
```
Browser → GET /api/v1/monitoring/.../field-intelligence
         Spring Boot → AgriculturalAnalysisService
                     → POST http://127.0.0.1:8000/api/v1/inference/tabular/predict
                     ← prediction (fast after cold start)
                     → Firestore (persist)
Browser ← JSON
```
**Risk:** First call after AI service start triggers lazy model load: 2–3 s delay. Acceptable once warm.

---

## 4. Executor Inventory

| Name | Type | Config | Managed shutdown? |
|---|---|---|---|
| `analysisTaskExecutor` | `ThreadPoolTaskExecutor` | core=4, max=8, queue=50 | Yes (`@Bean`, Spring context) |
| `DiseaseResearchService.executor` | `Executors.newFixedThreadPool(2)` | 2 threads, unbounded queue | **NO — RESOURCE LEAK** |
| FastAPI `ThreadPoolExecutor` in research | `ThreadPoolExecutor(max_workers=4)` | per-call, local scope | Yes (context manager `with`) |
| `ForkJoinPool.commonPool()` | JVM shared | unbounded | N/A (JVM-managed) |
| uvicorn | single worker process | no `--workers` flag | N/A (process-level) |

---

## 5. Scheduler Inventory

| Name | Mechanism | Period | Description |
|---|---|---|---|
| `NotificationOutboxWorker` | Spring `@Scheduled(fixedDelay=15000)` | 15 s | Polls Firestore outbox, dispatches notifications |
| `FieldDetailsPage` polling | `setInterval` (frontend) | 2500 ms | Polls analysis status while PENDING/PROCESSING |
| `useNotifications` polling | `setInterval` (frontend) | 60000 ms | Polls notification count; visibility-aware |

---

## 6. External Dependency Risk Matrix

| Dependency | Type | Failure Mode | Fallback |
|---|---|---|---|
| Cloud Firestore | Google Cloud (gRPC) | Network timeout, quota | None — blocking |
| Firebase Auth | Google Cloud | Token validation failure | 401 to client |
| OpenAlex API | Public REST | Rate limit, 503 | Partial results |
| CrossRef API | Public REST | Per-DOI sequential 12 s | Skip that DOI |
| Semantic Scholar | Public REST | 429 rate limit | Partial results |
| Tavily Search API | Commercial REST | Missing API key → skip | None (is itself fallback) |
| Selenium / Chrome | Local process | CAPTCHA, crash | Tavily fallback |
| Cloudflare R2 | Object storage | Auth fail, network | Upload error to client |
| Bangladesh Agri | Static in-process | None | Always succeeds |

---

## 7. API Contract Summary

| Group | Base Path | Auth |
|---|---|---|
| Health | `/api/v1/health/**` | None (public) |
| Auth / Users | `/api/v1/auth/**`, `/api/v1/users/**` | Firebase JWT |
| Farms / Fields | `/api/v1/farms/**`, `/api/v1/fields/**` | Firebase JWT + role |
| Monitoring | `/api/v1/monitoring/**` | Firebase JWT + role |
| Disease Analysis | `/api/v1/disease/**` | Firebase JWT + role |
| Notifications | `/api/v1/notifications/**` | Firebase JWT |
| Jobs / Assignments | `/api/v1/jobs/**`, `/api/v1/assignments/**` | Firebase JWT + role |
| AI (internal) | `http://127.0.0.1:8000/api/v1/**` | No auth (loopback only) |

---

## 8. Cascade Failure Map

```
C: Drive Full (< 1 GB)
    ├─→ Windows page-file exhaustion → JVM GC thrashing → Spring Boot slowdown
    ├─→ Maven local repo write failure → build breaks
    └─→ Python pip cache / uvicorn temp write failure

No JVM heap limit
    ├─→ JVM takes up to 4 GB heap freely
    └─→ Competes with Python 631 MB PM + Chrome 1.6 GB → memory pressure → swap

FastAPI single uvicorn worker + synchronous research endpoint
    ├─→ One research call blocks all /health, /inference/availability, /tabular/predict
    ├─→ Spring Boot fieldIntelligence 5 s AI probe times out
    └─→ FieldDetailsPage 7 parallel calls stall → browser spinner 10 s+

DiseaseResearchService.executor never shut down
    └─→ On Spring Boot restart: leaked threads may prevent clean JVM exit

Spring Boot AiInferenceClient 20 s timeout < research 90 s maximum
    ├─→ Spring cuts connection at 20 s
    └─→ FastAPI worker remains locked until research completes; result lost
```

---

*Document status: CONFIRMED findings based on actual source code inspection and runtime probe data collected 2026-11-29.*
