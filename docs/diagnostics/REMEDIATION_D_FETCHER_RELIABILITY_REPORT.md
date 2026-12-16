# Milestone D — Research Fetcher Reliability Report

**Date:** 2026-11-29  
**Commit:** `disease_research_service.py` (`bound research futures, robots fetch, and parallelize crossref`)

---

## 1. Bounded Future & Pool Safety
- Replaced unbounded `future.result()` calls with deadline-aware `future.result(timeout=...)` computed from `overall_deadline = monotonic() + RESEARCH_OVERALL_DEADLINE_SEC - 5.0`.
- Replaced `with ThreadPoolExecutor(...)` context manager (whose `__exit__` calls `shutdown(wait=True)` and blocks on hung threads) with `try ... finally: pool.shutdown(wait=False, cancel_futures=True)`.
- Added `httpx.get(robots_url, timeout=3.0)` + `rp.parse(...)` in `_robots_allows` so `robots.txt` checks can no longer hang without a socket timeout.

## 2. Independent Provider Failure Isolation
- Wrapped `web_fut`, `oa_fut` (OpenAlex), and `s2_fut` (Semantic Scholar) in independent `try/except (TimeoutError, Exception)` handlers so one provider's timeout or error never discards results from the remaining providers.
- Preserved all existing providers: OpenAlex, Semantic Scholar, Crossref, Tavily, Selenium Google Search fallback, and Bangladesh agricultural sources.

## 3. Parallelized Crossref DOI Enrichment
- Replaced sequential per-DOI `for p in papers_with_doi: crossref.verify_and_enrich(p)` (up to 4 × 12s = 48s) with a bounded parallel `ThreadPoolExecutor(max_workers=len(papers_with_doi))` capped at `min(14.0, remaining_deadline)` per DOI.

## 4. Verification
- `.\.venv\Scripts\python.exe -m pytest -q`: **61 passed** in 8.76s.
