# 05 — Research Fetcher Reliability Audit

**Investigation Date:** 2026-11-29  
**Component:** `ai-service/app/services/disease_research_service.py` and all provider modules  
**Repository:** `D:\agro-ai-java-project\ai-service\`  
**Status:** DIAGNOSIS ONLY — no source code or configuration files were modified

---

## 1. Research Pipeline Overview

When a disease research request arrives at `/api/v1/research/disease`, the following pipeline runs synchronously (blocking the uvicorn worker):

```
run_disease_research(disease_name, context)
│
├─ [Cache check] → HIT: return cached result immediately
│
└─ [Cache MISS] → Full research pipeline:
    │
    ├─ ThreadPoolExecutor(max_workers=4) [3 futures submitted]:
    │   ├─ web_track()       → SeleniumGoogleProvider → (CAPTCHA?) → TavilySearchProvider
    │   ├─ openalex_track()  → OpenAlexProvider
    │   └─ ss_track()        → SemanticScholarProvider
    │
    │   [All 3 futures awaited with NO timeout via future.result()]
    │
    ├─ [Sequential per-DOI]:
    │   └─ for doi in top_dois[:4]:
    │       └─ CrossrefProvider.fetch_paper_details(doi)  [12 s timeout each]
    │
    ├─ synthesis / summarization
    └─ cache write
```

---

## 2. Provider-by-Provider Analysis

### 2.1 Selenium / Chrome (Google Search Fallback)

| Property | Value |
|---|---|
| Implementation | `SeleniumGoogleProvider` in `providers/base.py` |
| Concurrency limit | `threading.Semaphore(1)` — process-global, max 1 Chrome at a time |
| Semaphore acquire timeout | 20 s — if another research call holds Chrome, this call waits 20 s then skips |
| Chrome startup cost | 2–5 s per research call (new process every time) |
| Page load timeout | 15 s |
| Explicit wait | 8 s (for content elements to appear) |
| CAPTCHA detection | `"unusual traffic"` or `"captcha"` in page source → return `[]` immediately |
| Memory cost | ~100–200 MB per Chrome process |
| Cleanup | `driver.quit()` in `finally` — always cleaned up |

**Issues identified:**
1. **Chrome spawned and destroyed every call** — 2–5 s overhead per request, plus memory spike during Chrome lifetime.
2. **No persistent browser session** — cannot benefit from Google session cookies that reduce CAPTCHA frequency.
3. **If CAPTCHA is encountered**, the web track returns empty; Tavily fallback is not triggered from within `web_track()` — it must be a separate path. *(Needs confirmation of exact fallback trigger logic.)*
4. **Semaphore global but research is called from Java** — multiple Java-side concurrent research requests can queue at the semaphore. 2 concurrent Java research calls: second one waits 20 s for Chrome, then times out. Its web track returns empty.

**Failure modes:**
- CAPTCHA → empty web results (graceful, Tavily may compensate)
- Semaphore timeout → empty web results (silent degradation)
- Chrome crash → `finally` calls `driver.quit()` on crashed driver (may throw, but caught by exception handler)
- ChromeDriver not installed → exception at `_build_chrome_driver()` → web track returns empty

### 2.2 Tavily Search (Web Fallback)

| Property | Value |
|---|---|
| Implementation | `TavilySearchProvider` in `tavily_search_provider.py` |
| API key required | Yes (`TAVILY_API_KEY` env var) |
| Timeout | 15 s |
| Retry | None observed |
| When called | As fallback when Selenium fails or is skipped |

**Issues identified:**
1. **No API key → provider silently skipped or throws** — if `TAVILY_API_KEY` is not set in the environment, the Tavily provider fails immediately without fallback. The web track returns empty.
2. **No retry** — a transient 503 from Tavily causes permanent failure for that research call.
3. **15 s timeout** — acceptable, but adds to total research duration if Selenium was also attempted (Selenium 15 s + Tavily 15 s = 30 s worst case for the web track alone).

**Failure mode:** Missing API key → silent web track failure. Users receive research results without web sources.

### 2.3 OpenAlex Provider

| Property | Value |
|---|---|
| Implementation | `OpenAlexProvider` in `providers/openalex_provider.py` |
| HTTP client | httpx (async-compatible, used synchronously) |
| Timeout | 12 s read timeout |
| Retries | 2 retries with exponential backoff |
| Filter | `has_abstract:true` — only papers with abstracts |
| Polite pool | Configured via `mailto` email parameter |
| Rate limit handling | Yes (checks for 429, backs off) |

**Assessment:** Best-implemented provider. Retry logic, timeout, and rate limit handling all present.

**Potential issues:**
1. The 2 retries add up to 36 s worst-case for this provider (12 s × 3 attempts).
2. `future.result()` for the OpenAlex future has no timeout — if httpx's own timeout fails to trigger (network layer hang), this future waits indefinitely.

### 2.4 Semantic Scholar Provider

| Property | Value |
|---|---|
| Implementation | `SemanticScholarProvider` in `providers/semantic_scholar_provider.py` |
| Timeout | 12 s |
| Retries | 2 retries |
| API key | Optional (higher rate limits if provided) |
| Rate limit | 429 handling present |

**Assessment:** Similar to OpenAlex. Acceptable implementation.

**Potential issues:**
1. Without API key, rate limits apply (100 requests/5 min). Under burst research load, 429s may occur.
2. Same `future.result()` indefinite wait issue.

### 2.5 Crossref Provider

| Property | Value |
|---|---|
| Implementation | `CrossrefProvider` in `providers/crossref_provider.py` |
| Timeout | 12 s per DOI |
| Retries | 1 retry |
| Call pattern | **Sequential, per-DOI** — up to 4 DOIs × 12 s = **48 s** worst case |
| Rate limit | Polite pool with email configured |

**Critical issue:** Crossref is called **sequentially** for each DOI. This runs after the parallel futures complete. In the worst case:
- 4 DOIs × 12 s timeout × 1 retry = 48 s purely for Crossref
- Added to the parallel track time (up to 36 s), total exceeds 80 s before synthesis

**Recommended fix:** Run Crossref DOI fetches in parallel (they are independent per-DOI calls).

### 2.6 Bangladesh Agri Provider

| Property | Value |
|---|---|
| Implementation | `BangladeshAgriProvider` in `bangladesh_agri_provider.py` |
| Data source | Static in-process (pre-loaded data, no network call) |
| Failure modes | None — always succeeds |

**Assessment:** Correctly implemented as a static data source. No reliability concern.

---

## 3. The Missing Future Timeout — CRITICAL

```python
# disease_research_service.py
web_result  = web_future.result()   # NO timeout argument
alex_result = alex_future.result()  # NO timeout argument
ss_result   = ss_future.result()    # NO timeout argument
```

Python's `Future.result()` with no timeout argument waits indefinitely.

If any of the following occurs:
- httpx `Timeout` exception is not raised due to a network-level hang (kernel buffer full, dead TCP connection in ESTABLISHED state)
- Selenium gets stuck on a DNS resolution that never fails
- An external provider server accepts the connection but never sends a response

...then `future.result()` will never return. The uvicorn worker thread running `run_disease_research` will be permanently blocked. The FastAPI service becomes completely unresponsive to all requests.

> [!CAUTION]
> This is the highest-severity reliability finding in the entire AI service. A single hung provider can render the entire AI service permanently unavailable until the uvicorn process is restarted manually.

**Required fix:** Add `future.result(timeout=X)` where X is provider-timeout + retry-time + margin:
```python
web_result  = web_future.result(timeout=45)
alex_result = alex_future.result(timeout=45)
ss_result   = ss_future.result(timeout=45)
```

---

## 4. Research Cache Analysis

```python
_cache:     dict = {}
_cache_ttl: int  = 300   # seconds (5 minutes)
_cache_max: int  = 64
```

**Cache eviction policy:**
```python
if len(_cache) >= _cache_max:
    _cache.clear()   # TOTAL EVICTION — not LRU
```

When 64 entries exist, the entire cache is wiped. The next 64 unique disease lookups all miss the cache simultaneously. If a disease research event (e.g., a crop disease outbreak affecting many farms) causes many concurrent requests for the same disease, only the first request runs the full research. The others hit the cache on subsequent requests within the 5-minute TTL.

**Thread safety of cache:** Not confirmed during this investigation. If `_cache` is a plain `dict` modified from multiple threads (the `ThreadPoolExecutor` context), concurrent cache writes may cause silent data corruption in Python 3.12 (the GIL protects individual dict operations, but `len()` check + `clear()` + `__setitem__` is not atomic).

**Severity:** LOW — Cache is a performance optimization, not a correctness requirement. Worst case: redundant research calls are made.

---

## 5. Provider Failure Cascade Table

| Provider | Failure Cause | Impact | Fallback |
|---|---|---|---|
| Selenium | CAPTCHA | Empty web results | Tavily (if key set) |
| Selenium | Semaphore timeout (20 s) | Empty web results | Tavily (if key set) |
| Selenium | ChromeDriver missing | Exception → empty | Tavily (if key set) |
| Tavily | Missing API key | Empty web results | None |
| Tavily | 503 / network error | Empty web results | None |
| OpenAlex | 429 rate limit | Partial results | Retry (up to 2×) |
| OpenAlex | Network hang | Indefinite wait → **service freeze** | None — no future timeout |
| Semantic Scholar | 429 rate limit | Partial results | Retry (up to 2×) |
| Semantic Scholar | Network hang | Indefinite wait → **service freeze** | None — no future timeout |
| Crossref | Per-DOI timeout | Skips that DOI | 1 retry per DOI |
| Crossref | All DOIs time out | 48 s wasted, no crossref data | Partial results without crossref |
| Bangladesh Agri | N/A (static) | Cannot fail | N/A |

---

## 6. Summary of Research Fetcher Findings

| # | Finding | Severity | Confirmed? |
|---|---|---|---|
| 1 | `future.result()` has no timeout — network hang freezes service | 🔴 CRITICAL | CONFIRMED |
| 2 | Crossref called sequentially per-DOI (up to 48 s worst case) | 🔴 HIGH | CONFIRMED |
| 3 | Chrome created/destroyed per call (2–5 s overhead) | 🟡 MEDIUM | CONFIRMED |
| 4 | Tavily silently skipped if `TAVILY_API_KEY` not set | 🟡 MEDIUM | CONFIRMED |
| 5 | No retry on Tavily failures | 🟡 MEDIUM | CONFIRMED |
| 6 | Cache eviction clears all entries atomically (not LRU) | 🟠 LOW | CONFIRMED |
| 7 | Cache dict thread-safety not confirmed | 🟠 LOW | STRONGLY SUSPECTED |
| 8 | OpenAlex implementation — good (retry, timeout, rate limit) | ✅ OK | CONFIRMED |
| 9 | Bangladesh Agri static — always reliable | ✅ OK | CONFIRMED |

---

*Document status: All findings are from actual source code inspection (`disease_research_service.py`, `providers/openalex_provider.py`, `providers/crossref_provider.py`, `providers/semantic_scholar_provider.py`, `providers/base.py`, `tavily_search_provider.py`, `bangladesh_agri_provider.py`) performed 2026-11-29.*
