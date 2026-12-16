# AgroAI — Final 30-Minute Stability & Soak Test Report

**Test Date:** 2026-11-29  
**Tested Commit (HEAD):** `334cbb686b1f13dd041b753d1eb2e08914b4d4a9` (`334cbb6`)  
**Branch:** `main`  
**Final Verdict:** **CONDITIONAL PASS**

---

## 1. Test Rules & Git Baseline

- **Git HEAD at start and end:** `334cbb686b1f13dd041b753d1eb2e08914b4d4a9`
- **No application code or configuration modified** during the soak test.
- **No commits, pushes, or deployments** performed.
- **Pre-existing user modifications preserved** (`frontend/index.html`, `CreateFarmModal.tsx`, `FarmMembersModal.tsx`, `FarmSwitcher.tsx`, `StatusBadge.tsx`, `MyApplicationsPage.tsx`, plus untracked diagnostic/design/i18n/skill files).

---

## 2. Environment & Initial Baseline (Before Restarting Services)

Recorded at `2026-11-29T22:48:49+06:00`:
- **System RAM:** `15.85 GB` total, `9.97 GB` used, `5.88 GB` free
- **CPU Load:** `13%`
- **Disk `D:`:** `16.47 GB` free / `67.16 GB` total
- **Pre-existing processes** (started earlier at `12:40 PM` before `334cbb6` commits) were stopped so fresh instances from commit `334cbb6` could be soak-tested.

---

## 3. Fresh Service Startup & Process IDs (Commit `334cbb6`)

| Service | Command | PID | Port | Initial Health (`22:50:48+06:00`) |
|---|---|---|---|---|
| **FastAPI AI Service** | `.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000` | `49464` | `8000` | `GET /health` → **HTTP 200** `{"status":"UP","service":"agroai-ai-service","version":"0.1.0"}` |
| **Spring Boot Backend** | `.\mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=dev"` | `38840` | `8080` | `GET /actuator/health` → **HTTP 200** `{"status":"UP"}` |
| **Vite Frontend** | `pnpm dev --host 127.0.0.1 --port 5173` | `6060` | `5173` | `GET /` → **HTTP 200** (`len=7569`) |
| **Frontend Browser** | Playwright headless Chromium on `http://127.0.0.1:5173/` | `task-4808` | — | Opened `"AgroAI — Precision Agriculture Platform"` (0 console/page errors over 32m+) |

Initial Spring Boot JVM Heap (`jcmd 38840 GC.heap_info` / `jstat -gc 38840` at `22:51:27+06:00`):
- **G1GC Total Committed Heap:** `262,144 KB` (`256 MB`, `-Xms256m -Xmx1024m`)
- **JVM Heap Used:** `73,829 KB` (`72.1 MB`)
- **Metaspace Used:** `64,710 KB` (`63.2 MB`)
- **GC Counts:** `YGC=11`, `FGC=0`

---

## 4. Controlled Workload Execution (`22:52:30` – `22:53:54+06:00`)

| Step | Request | Count | HTTP Status | Latency | Outcome / Notes |
|---|---|---|---|---|---|
| Health | `GET /actuator/health` | 2 | `200` | 436–655 ms | UP |
| Dashboard/Field/Notif (unauth) | `GET /api/v1/jobs`, `/farms`, `/notifications`, `/notifications/unread-count` | 8 | `401` | 30–63 ms | Clean fail-closed `401` (no Firebase Bearer token in local soak); **0 HTTP 5xx** |
| Single Disease Inference | `POST /api/v1/inference/disease` (`china.jpg`, field `file`) | 1 | `200` | 125 ms | `status=COMPLETED`, `confidence=20.8` *(earlier probe with wrong field name `image` returned clean `422` in 32 ms)* |
| Single Research Request | `POST /api/v1/research/disease` (`Tomato_Early_Blight`, `TOMATO`) | 1 | `200` | 11,015 ms | `researchStatus=COMPLETED`, `validatedSourceCount=5`, `successfulProviders=['tavily', 'bangladesh_agri_official']` |
| Simultaneous Inference (×2) + Research (×1, cached) | 3 concurrent requests via `ThreadPoolExecutor(max_workers=3)` | 3 | `200`, `200`, `200` | 156 ms total (47 / 108 / 156 ms) | All 3 returned `COMPLETED` without blocking each other |

**Provider failures vs. application failures:**
- During the single research request, `google_selenium`, `openalex`, and `semantic_scholar` were recorded in `failedProviders` while `tavily` and `bangladesh_agri_official` succeeded (`HTTP 200`, `researchStatus=COMPLETED`). These are external provider outcomes isolated by the orchestrator, **not** application failures.
- **Application HTTP 5xx count across entire workload & soak:** **0**.

---

## 5. 30-Minute Soak Monitoring Measurements (5-Minute Intervals)

Monitoring script sampled every 300 seconds from `22:53:58+06:00` (`T+0m`) to `23:24:11+06:00` (`T+30m`).

### System & Health Summary

| Interval | Timestamp | System RAM Used / Total (Free) | CPU | Disk `D:` Free | `SB` / `AI` / `FE` HTTP |
|---|---|---|---|---|---|
| `T+0m` | `2026-11-29T22:53:58+06:00` | `10.63 / 15.85 GB` (`5.22 GB`) | `32%` | `16.47 GB` | `200` / `200` / `200` |
| `T+5m` | `2026-11-29T22:59:01+06:00` | `10.36 / 15.85 GB` (`5.49 GB`) | `7%` | `16.47 GB` | `200` / `200` / `200` |
| `T+10m` | `2026-11-29T23:04:02+06:00` | `10.39 / 15.85 GB` (`5.46 GB`) | `10%` | `16.47 GB` | `200` / `200` / `200` |
| `T+15m` | `2026-11-29T23:09:05+06:00` | `10.04 / 15.85 GB` (`5.81 GB`) | `21%` | `16.47 GB` | `200` / `200` / `200` |
| `T+20m` | `2026-11-29T23:14:07+06:00` | `10.15 / 15.85 GB` (`5.70 GB`) | `18%` | `16.47 GB` | `200` / `200` / `200` |
| `T+25m` | `2026-11-29T23:19:09+06:00` | `10.00 / 15.85 GB` (`5.85 GB`) | `22%` | `16.47 GB` | `200` / `200` / `200` |
| `T+30m` | `2026-11-29T23:24:11+06:00` | `10.06 / 15.85 GB` (`5.79 GB`) | `19%` | `16.47 GB` | `200` / `200` / `200` |

### Per-Process Memory, JVM Heap, Threads & CPU Time

| Interval | Spring Boot (`pid=38840`) WS / Priv / JVM Heap Used / Thr / CPU | FastAPI (`pid=49464`) WS / Priv / Thr / CPU | Vite (`pid=6060`) WS / Priv / Thr / CPU |
|---|---|---|---|
| `T+0m` | `339.0 MB` / `463.6 MB` / `77,395 KB` (`YGC=11, FGC=0`) / `69` / `10.80s` | `236.6 MB` / `635.6 MB` / `25` / `5.03s` | `132.5 MB` / `140.6 MB` / `28` / `4.89s` |
| `T+5m` | `340.0 MB` / `464.6 MB` / `79,444 KB` (`YGC=11, FGC=0`) / `68` / `11.38s` | `236.7 MB` / `635.5 MB` / `22` / `5.66s` | `132.3 MB` / `140.9 MB` / `28` / `4.92s` |
| `T+10m` | `340.4 MB` / `465.2 MB` / `81,492 KB` (`YGC=11, FGC=0`) / `68` / `11.91s` | `236.7 MB` / `635.4 MB` / `19` / `6.11s` | `133.0 MB` / `140.8 MB` / `28` / `4.92s` |
| `T+15m` | `323.1 MB` / `466.3 MB` / `83,727 KB` (`YGC=11, FGC=0`) / `68` / `12.31s` | `235.8 MB` / `635.4 MB` / `18` / `6.66s` | `131.7 MB` / `140.9 MB` / `28` / `4.97s` |
| `T+20m` | `323.3 MB` / `466.3 MB` / `86,048 KB` (`YGC=11, FGC=0`) / `68` / `12.92s` | `235.8 MB` / `635.4 MB` / `18` / `7.28s` | `131.9 MB` / `141.8 MB` / `28` / `4.98s` |
| `T+25m` | `320.6 MB` / `466.3 MB` / `88,439 KB` (`YGC=11, FGC=0`) / `68` / `13.86s` | `235.8 MB` / `635.4 MB` / `18` / `7.94s` | `131.9 MB` / `141.8 MB` / `28` / `5.02s` |
| `T+30m` | `321.0 MB` / `467.4 MB` / `91,110 KB` (`YGC=11, FGC=0`) / `68` / `14.59s` | `235.6 MB` / `635.4 MB` / `18` / `8.53s` | `132.1 MB` / `142.1 MB` / `28` / `5.02s` |

### Stability Observations
- **Unexpected exits / restarts:** **0** (same PIDs `38840`, `49464`, `6060` throughout).
- **Memory trends:**
  - Spring Boot Working Set decreased `339.0 MB → 321.0 MB`; Private Memory rose `+3.8 MB` (`463.6 → 467.4 MB`); JVM Heap Used rose gently by `13.7 MB` (`75.6 MB → 89.0 MB` within `256 MB` committed / `1024 MB` max) with `0` Full GCs (`FGC=0`).
  - FastAPI Working Set (`236.6 → 235.6 MB`) and Private Memory (`635.6 → 635.4 MB`) remained flat; thread count dropped `25 → 18` as worker threads settled.
  - Vite Working Set (`132.5 → 132.1 MB`) and Private Memory (`140.6 → 142.1 MB`) remained flat; threads stayed at `28`.
- **Browser stability:** Playwright Chromium (`task-4808`) remained open on `http://127.0.0.1:5173/` with **0 console errors** and **0 page errors**.

---

## 6. Post-Workload Health Checks (`23:24:36+06:00`)

- `http://127.0.0.1:8080/actuator/health` → **HTTP 200** `{"status":"UP"}`
- `http://127.0.0.1:8000/health` → **HTTP 200** `{"status":"UP","service":"agroai-ai-service","version":"0.1.0"}`
- `http://127.0.0.1:5173/` → **HTTP 200**

---

## 7. Observed Warnings & Test Limitations

1. **Firestore `notification_outbox` composite index warning in `dev` profile:** Spring Boot's background `NotificationOutboxWorker` (`[scheduling-1]`) logged `FAILED_PRECONDITION: The query requires an index` on `notification_outbox` (`status`, `nextAttemptAtEpochMs`, `__name__`) against `agroai-dev`. Spring Boot handled this gracefully as a `WARN` without crashing, leaking threads, or returning HTTP 5xx, but outbox polling against `agroai-dev` requires that composite index to be deployed.
2. **Unauthenticated Spring Boot API probes:** Because no live Firebase user ID token was supplied during the local soak test, `/api/v1/jobs`, `/api/v1/farms`, `/api/v1/notifications`, and `/api/v1/notifications/unread-count` returned clean `401` responses; authenticated dashboard/field/notification end-to-end flows with a live Firebase user session were not exercised in this soak.
3. **Single external research call:** Only 1 uncached research request (`Tomato_Early_Blight`) was executed to respect the rule against repeated paid provider requests; concurrent batch testing reused the cached research result alongside 2 live TFLite inferences.

---

## 8. Final Verdict

> **CONDITIONAL PASS**

All three services (`38840`, `49464`, `6060`) ran continuously for 30+ minutes on commit `334cbb6` with **zero restarts, zero HTTP 5xx errors, zero browser console/page errors, bounded JVM heap (`89 MB / 256 MB` committed, `FGC=0`), flat FastAPI/Vite memory, and no thread growth**. The verdict is **CONDITIONAL PASS** (rather than unconditional PASS) because authenticated Spring Boot endpoints and the `notification_outbox` Firestore composite index in `agroai-dev` were not exercised with a live Firebase user session.
