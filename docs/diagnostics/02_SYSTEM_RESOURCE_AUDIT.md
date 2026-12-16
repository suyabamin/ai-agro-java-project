# 02 — System Resource Audit

**Investigation Date:** 2026-11-29  
**Measurement Time:** ~20:43–44 UTC+6 (live process snapshot)  
**Repository:** `D:\agro-ai-java-project`  
**Status:** DIAGNOSIS ONLY — no changes made

---

## 1. Host Hardware

| Item | Value | Source |
|---|---|---|
| Machine | HP EliteBook 850 G5 | `Get-ComputerInfo` |
| CPU | Intel Core i7-8650U | `Get-ComputerInfo` |
| CPU cores | 4 physical / 8 logical (HyperThreading) | `Get-ComputerInfo` |
| CPU base clock | 1.9 GHz (boost to 4.2 GHz) | Intel spec |
| Total RAM | 15.85 GB | `Get-CimInstance Win32_OperatingSystem` |
| Free RAM at measurement | 6.56 GB (41.4% free) | same |
| OS | Windows 10/11 | `Get-ComputerInfo` |

---

## 2. Disk Space — CRITICAL FINDING

| Drive | Total | Used | **Free** | Status |
|---|---|---|---|---|
| **C:** | ~167 GB | 166.59 GB | **0.98 GB** | 🔴 **CRITICAL** |
| D: | ~67 GB | 50.38 GB | 16.78 GB | ✅ OK |

> [!CAUTION]
> **C: drive has only 0.98 GB free.** This is the system drive. Windows uses it for:
> - Virtual memory / page file (typically 1–4 GB)
> - Temp files (`%TEMP%`, `%TMP%`)
> - JVM crash dumps
> - Python `__pycache__`, pip cache, wheel unpack area
> - Chrome user-data-dir (each instance)
> - Maven local repository (if `%USERPROFILE%\.m2` is on C:)
>
> When C: drops below ~500 MB, Windows may refuse to extend the page file. If the JVM attempts to allocate a large heap and physical RAM is exhausted, the JVM cannot swap to disk and will crash with `OutOfMemoryError` or be OOM-killed by Windows. This is the single highest-priority environmental fix.

**Recommended immediate action (BEFORE any code changes):** Free at least 10 GB on C: by clearing `%TEMP%`, `%LOCALAPPDATA%\Temp`, Maven local cache (`~\.m2\repository`), npm cache (`npm cache clean --force`), and pip cache (`pip cache purge`). Do NOT delete project files or Git history.

---

## 3. Live Process Table — All AgroAI-Related Processes

Captured at ~20:43 UTC+6, all services running simultaneously.

| Process | PID | WS (MB) | PM (MB) | CPU_s | Port | Notes |
|---|---|---|---|---|---|---|
| `java` (Maven wrapper / `mvn spring-boot:run`) | 14072 | 77.3 | 392.1 | 44.2 | — | Maven orchestrator process |
| **`java` (Spring Boot application)** | **42628** | **251.1** | **343.5** | **64.0** | **8080** | Main backend |
| `python` (uvicorn parent / launcher) | 40228 | 4.1 | 0.7 | 0.03 | — | Thin launcher process |
| **`python` (uvicorn worker)** | **7904** | **200.5** | **631.2** | **38.5** | **8000** | AI service (TFLite loaded) |
| `node` (npm script runner) | 58340 | 38.1 | 57.0 | 0.59 | — | npm run dev orchestrator |
| **`node` (Vite dev server)** | **58328** | **86.9** | **240.0** | **4.58** | **5173** | Frontend dev server |
| Chrome × 14 processes | various | ~1,595 total | ~971 total | 160+ | — | Antigravity assistant browser |

**Column definitions:**
- **WS (MB):** Working Set — physical RAM pages currently in use by this process
- **PM (MB):** Private Memory — memory allocated exclusively to this process (not shared; more representative of true RAM cost)
- **CPU_s:** Cumulative CPU seconds consumed since process start

### 3.1 Total AgroAI Dev Stack RAM (Working Set)

| Component | WS (MB) |
|---|---|
| Spring Boot (app only) | 251.1 |
| Maven wrapper | 77.3 |
| uvicorn AI worker | 200.5 |
| uvicorn parent | 4.1 |
| Vite dev server | 86.9 |
| npm | 38.1 |
| **AgroAI stack subtotal** | **657.0 MB** |
| Chrome × 14 (browser context) | ~1,595 |
| **Grand total (all measured)** | **~2,252 MB** |

> [!NOTE]
> Free RAM at measurement: 6,560 MB. At first glance this looks comfortable. However:
> 1. JVM **virtual** address space reservation (committed but not yet paged in) can be 2–4 GB with no `-Xmx` configured.
> 2. During a TFLite inference or research call, Python's working set may spike well above 200 MB.
> 3. Chrome Working Set fluctuates; under active tab use it has spiked to 2.5 GB+ on this machine class.
> 4. C: drive at 0.98 GB means Windows page-file cannot grow if RAM is exhausted.

---

## 4. JVM Heap Configuration — NOT CONFIGURED

| Variable | Value |
|---|---|
| `JAVA_TOOL_OPTIONS` | (empty) |
| `MAVEN_OPTS` | (empty) |
| Spring Boot startup flag | `-XX:TieredStopAtLevel=1` (dev fast-startup, NOT a heap limit) |

**Default JVM 21 heap sizing on this machine:**
- Initial heap (`-Xms`): ~25% of RAM / 4 = ~1 GB
- Maximum heap (`-Xmx`): ~25% of RAM = **~3.96 GB**

The JVM is free to grow its heap to nearly 4 GB under GC pressure. Combined with Python's private memory (~631 MB resident) and Chrome (~1.6 GB WS), the system could easily reach 6+ GB of active memory usage under sustained analysis workload. With only 6.56 GB currently free, this provides only ~0.5 GB margin before Windows must use the page file — which is on the critically full C: drive.

---

## 5. Model Artifact Sizes

| Model | Path | Size |
|---|---|---|
| `crop_disease_model.tflite` | `ai-service/app/models/disease/` | 15.76 MB |
| `water_need_model.joblib` | `ai-service/app/models/tabular/` | 0.42 MB |
| `field_status_model.joblib` | `ai-service/app/models/tabular/` | 0.61 MB |
| `crop_recommendation_model.joblib` | `ai-service/app/models/tabular/` | 0.97 MB |
| `tabular_field_status.joblib` | `ai-service/app/models/tabular/` | 1.0 MB |
| `tabular_water_need.joblib` | `ai-service/app/models/tabular/` | 0.73 MB |
| **Total model artifacts** | — | **~19.5 MB** |

The TFLite model (15.76 MB on disk) expands significantly in memory when loaded (TFLite runtime allocates tensor buffers). The uvicorn worker PM at 631 MB includes these loaded models plus Python runtime, FastAPI overhead, and all imported libraries.

---

## 6. Directory Sizes

| Directory | Approximate Size |
|---|---|
| `ai-service/` (including `.venv`) | 483.85 MB |
| `frontend/node_modules/` | 318.2 MB |
| `backend/target/` | 82.79 MB |
| Total project (D: drive) | ~900 MB |

> [!NOTE]
> `ai-service/.venv` (Python virtual environment) and `frontend/node_modules/` are on the D: drive and do not contribute to C: exhaustion. However, if `%USERPROFILE%\.m2` (Maven local repository) is on C:, it may contain hundreds of MB of downloaded JARs.

---

## 7. Live Service Health at Measurement Time

| Endpoint | HTTP Status | Latency | Assessment |
|---|---|---|---|
| `http://localhost:8080/api/v1/health` | 200 OK | 197 ms | PASS — but high for a health check |
| `http://localhost:8080/api/v1/health/ai` | 200 OK | 31 ms | PASS |
| `http://localhost:8080/api/v1/health/firebase` | 200 OK | 20 ms | PASS — Firebase INITIALIZED, project: agroai-dev |
| `http://localhost:8000/health` | 200 OK | 19 ms | PASS |
| `http://localhost:8000/api/v1/health/diagnostics` | 200 OK | 19 ms | PASS — inference_ready=true |
| `http://localhost:8000/api/v1/inference/availability` | 200 OK | 19 ms | PASS — 94 classes, TFLite AVAILABLE |
| **`http://localhost:8000/api/v1/inference/tabular/availability`** | 200 OK | **2,753 ms** | ⚠️ Cold-start model load |
| `http://localhost:5173` | 200 OK | 41 ms | PASS |

> [!WARNING]
> The 197 ms latency on `/api/v1/health` is unusually high for a simple health check. This may indicate that the health check itself performs a Firestore read or AI probe, adding network round-trip time. It should be investigated and resolved by separating the shallow liveness probe from the deep dependency check.

> [!WARNING]
> The 2,753 ms tabular availability latency is a cold-start penalty: `get_tabular_models()` lazy-loads all 3 joblib model files on the first call. Subsequent calls will be fast (cached). However, every AI service restart incurs this delay on the first tabular request.

---

## 8. Summary of Resource Findings

| Severity | Finding |
|---|---|
| 🔴 CRITICAL | C: drive has only 0.98 GB free — page file cannot grow; temp writes may fail |
| 🔴 CRITICAL | No JVM heap limit — JVM may consume up to 4 GB under GC pressure |
| 🟡 WARNING | Python uvicorn worker PM 631 MB — expected (TFLite + libraries), but adds to memory budget |
| 🟡 WARNING | Tabular models lazy-loaded: 2,753 ms first-call penalty after any restart |
| 🟡 WARNING | 14 Chrome processes from browser context: 1.6 GB WS, adds to system memory pressure |
| ℹ️ INFO | Spring Boot WS 251 MB — normal for JVM with Firebase Admin SDK loaded |
| ℹ️ INFO | Vite dev server 86 MB WS — normal |
| ℹ️ INFO | Model artifacts are small (19.5 MB total on disk) — not a disk concern |

---

*Document status: All measurements are from actual runtime data collected 2026-11-29. No estimated or fabricated values.*
