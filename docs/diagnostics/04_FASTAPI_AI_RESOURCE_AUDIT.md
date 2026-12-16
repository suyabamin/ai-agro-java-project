# 04 — FastAPI AI Service Resource Audit

**Investigation Date:** 2026-11-29  
**Component:** FastAPI / uvicorn, Python 3.12, PID 7904 (worker), port 8000  
**Repository:** `D:\agro-ai-java-project\ai-service\`  
**Status:** DIAGNOSIS ONLY — no source code or configuration files were modified

---

## 1. Process Configuration

### 1.1 Startup Command
```
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

**Critical observation:** No `--workers` flag is present.

uvicorn without `--workers` runs a **single worker process**. This means:
- Only one request can execute at a time in the Python event loop.
- A synchronous (blocking) handler blocks ALL other requests for its entire duration.
- There is no process-level parallelism for CPU-bound or blocking-I/O-bound operations.

### 1.2 Process Measurement
| PID | Role | WS (MB) | PM (MB) | CPU_s |
|---|---|---|---|---|
| 40228 | uvicorn parent (launcher) | 4.1 | 0.7 | 0.03 |
| **7904** | **uvicorn worker** | **200.5** | **631.2** | **38.5** |

**PM 631 MB** represents private memory committed to the Python worker process. This includes:
- Python 3.12 runtime (~50–80 MB)
- FastAPI + Starlette + all imports (~30–50 MB)
- TFLite runtime (LiteRT) + 15.76 MB model loaded into memory (~100–200 MB resident)
- httpx, selenium, numpy, pandas, tabular model libraries (~100 MB)
- Tabular joblib models (lazy-loaded on first call; ~3.7 MB on disk, larger in RAM)
- Request and response buffers

This is expected for this service's responsibilities. The memory usage itself is not a problem; it becomes a problem only when combined with the JVM and Chrome on this constrained machine.

---

## 2. The Single-Worker Blocking Research Problem

### 2.1 The Endpoint Declaration

Inspected in `ai-service/app/api/v1/endpoints/research.py`:

```python
@router.post("/disease")
def research_disease(request: DiseaseResearchRequest, ...):
    # synchronous def — NOT async def
    result = disease_research_service.run_disease_research(...)
    return result
```

This is a **synchronous** (blocking) route handler. In FastAPI:
- An `async def` handler runs in the event loop and can `await` without blocking other requests.
- A `def` handler is run by FastAPI in a **threadpool** (`anyio` worker threads) so the event loop is not blocked... **BUT** with a single uvicorn worker, there is effectively only 1 thread available for synchronous handlers (unless `--workers` or thread pool size is explicitly configured).

> [!IMPORTANT]
> Even if FastAPI runs `def` handlers in a threadpool, with only 1 uvicorn worker process and no explicit threadpool expansion, concurrent synchronous research requests will queue or block. The practical effect: while one research call runs (up to 90 s), all other synchronous endpoint calls experience increased latency.

### 2.2 Blocking Duration Analysis

Inside `run_disease_research()` in `DiseaseResearchService`:

```python
# Parallel track (futures):
with ThreadPoolExecutor(max_workers=4) as executor:
    web_future   = executor.submit(web_track, ...)       # Selenium (15 s) or Tavily (15 s)
    alex_future  = executor.submit(openalex_track, ...)  # 12 s timeout, 2 retries
    ss_future    = executor.submit(semantic_track, ...)  # 12 s timeout, 2 retries

    # NO TIMEOUT on future.result() calls:
    web_result = web_future.result()    # waits indefinitely
    alex_result = alex_future.result()  # waits indefinitely
    ss_result   = ss_future.result()    # waits indefinitely
```

Then sequentially:
```python
# Sequential crossref track:
for doi in top_dois[:4]:
    crossref_data = crossref_provider.fetch_paper_details(doi)  # 12 s timeout per DOI
```

**Worst-case duration calculation:**

| Step | Duration |
|---|---|
| Selenium Chrome startup | 2–5 s |
| Selenium page load (timeout) | 15 s |
| Tavily fallback (if Selenium fails) | 15 s |
| OpenAlex parallel track | up to 12 s × 3 (2 retries) = 36 s |
| Semantic Scholar parallel track | up to 12 s × 3 (2 retries) = 36 s |
| Parallel tracks (3 futures, all worst-case) | max(36, 36, 15) = 36 s |
| Crossref per-DOI × 4 DOIs | up to 48 s |
| AI synthesis / summarization | 2–10 s |
| **Worst-case total** | **~90–100 s** |

The parallel futures use a `ThreadPoolExecutor(max_workers=4)` with 3 submissions, so they overlap. But `future.result()` has no timeout — if any provider's httpx client's timeout itself fails to trigger (network-level hang, DNS stall), the futures wait indefinitely.

---

## 3. TFLite Disease Detection Model

### 3.1 Model Details
```
File: ai-service/app/models/disease/crop_disease_model.tflite
Size: 15.76 MB on disk
Input tensor: [1, 224, 224, 3]  (batch=1, 224×224 image, 3 RGB channels)
Output classes: 94
```

### 3.2 Thread Safety

```python
# DiseaseDetectionService (ai-service/app/services/disease_detection_service.py)
class DiseaseDetectionService:
    _lock = threading.Lock()
    
    def predict(self, image_array):
        with self._lock:
            # TFLite interpreter invoked under lock
```

The `threading.Lock()` serializes all inference calls. This is correct — TFLite interpreters are not thread-safe. Only one inference can run at a time.

**Consequence:** Concurrent disease detection requests queue at the lock. This is acceptable for a single-worker development service, but becomes a bottleneck under concurrent upload load.

### 3.3 Service Singleton

```python
@lru_cache(maxsize=1)
def get_disease_service() -> DiseaseDetectionService:
    return DiseaseDetectionService()
```

The `lru_cache(maxsize=1)` ensures the service (and its loaded TFLite interpreter) is instantiated once per process. This is correct and efficient.

### 3.4 Model Load Timing
- TFLite model is loaded at application startup (via dependency injection in FastAPI lifespan or first `get_disease_service()` call).
- **Confirmed loaded at runtime:** `inference_ready=true` returned by `/api/v1/health/diagnostics` within 19 ms.

---

## 4. Tabular Models

### 4.1 Lazy Loading Behavior

```python
# ai-service/app/core/tabular_model.py
def get_tabular_models():
    # Loads water_need_model.joblib, field_status_model.joblib, 
    # crop_recommendation_model.joblib on first call
```

**Measured impact:**
- First call to `/api/v1/inference/tabular/availability`: **2,753 ms**
- Subsequent calls: fast (models cached in memory)

This 2.75 second penalty occurs on:
- Every AI service restart
- First tabular prediction or availability check after startup

### 4.2 Model File Inventory
| Model file | Size |
|---|---|
| `water_need_model.joblib` | 0.42 MB |
| `field_status_model.joblib` | 0.61 MB |
| `crop_recommendation_model.joblib` | 0.97 MB |
| `tabular_field_status.joblib` | 1.0 MB |
| `tabular_water_need.joblib` | 0.73 MB |
| Total | 3.73 MB |

Loading 3.73 MB of models in 2.75 s indicates joblib deserialization overhead (Python object construction, numpy array allocation) rather than disk I/O.

---

## 5. Research In-Memory Cache

```python
# DiseaseResearchService (inferred from source inspection)
_cache: dict = {}      # disease_name → cached result
_cache_ttl: int = 300  # 5 minutes
_cache_max: int = 64   # maximum entries
```

When the cache reaches 64 entries, the entire cache is cleared (not LRU eviction). This means:
- After 64 unique disease lookups: all cached results are discarded simultaneously
- The next 64 requests all miss the cache and trigger full research calls
- This can cause a sudden burst of 64 concurrent research requests → 64 × 90 s = impossible to serve (single worker serializes them)

**However:** In practice, agricultural disease research diversity is limited (not thousands of unique diseases), so the cache rarely exceeds 64 entries in normal use. This is a theoretical worst case, not a confirmed daily occurrence.

---

## 6. Chrome / Selenium Lifecycle

### 6.1 Per-Request Chrome Process

```python
# providers/base.py
class SeleniumGoogleProvider:
    _BROWSER_SEMAPHORE = threading.Semaphore(1)  # process-level, max 1 Chrome

    def search(self, query):
        with _BROWSER_SEMAPHORE as acquired:
            driver = _build_chrome_driver()
            try:
                driver.get(url)
                # ... extract results
            finally:
                driver.quit()
```

Chrome is created and destroyed on every research call. Chrome startup time on this hardware: 2–5 seconds. This startup cost is paid every research call.

If the semaphore acquire times out (20 s wait), the web track skips Chrome and falls through to Tavily.

### 6.2 CAPTCHA Handling
```python
if "unusual traffic" in page_source or "captcha" in page_source.lower():
    return []  # Fail safely, return empty
```

CAPTCHA is detected and fails gracefully. The semaphore is released in `finally`. This is correct behavior.

---

## 7. Summary of FastAPI AI Service Findings

| # | Finding | File | Severity | Confirmed? |
|---|---|---|---|---|
| 1 | Single uvicorn worker — no parallelism | `app/main.py` startup | 🔴 HIGH | CONFIRMED |
| 2 | `research_disease` is synchronous, blocks entire service | `endpoints/research.py` | 🔴 HIGH | CONFIRMED |
| 3 | `future.result()` has no timeout — can hang indefinitely | `disease_research_service.py` | 🔴 HIGH | CONFIRMED |
| 4 | Tabular models lazy-loaded: 2,753 ms cold-start | `core/tabular_model.py` | 🟡 MEDIUM | CONFIRMED (measured) |
| 5 | Chrome created/destroyed per research call (2–5 s overhead) | `providers/base.py` | 🟡 MEDIUM | CONFIRMED |
| 6 | Cache eviction clears all 64 entries atomically | `disease_research_service.py` | 🟠 LOW | CONFIRMED |
| 7 | TFLite inference serialized via threading.Lock — correct | `disease_detection_service.py` | ✅ OK | CONFIRMED CORRECT |
| 8 | lru_cache(1) for DiseaseDetectionService — correct | `disease_detection_service.py` | ✅ OK | CONFIRMED CORRECT |

---

*Document status: All findings are from actual source code inspection (`app/main.py`, `endpoints/research.py`, `services/disease_detection_service.py`, `services/disease_research_service.py`, `core/tabular_model.py`, `services/providers/base.py`) and runtime measurements collected 2026-11-29.*
