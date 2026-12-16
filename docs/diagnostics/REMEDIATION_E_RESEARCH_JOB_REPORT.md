# Milestone E — Long-Running Research Job Architecture Report

**Date:** 2026-11-29  
**Related Commits:** `8867e77`, `55a874d`, `0796b99`, `disease_research_service.py`

---

## 1. Verified Job Lifecycle
AgroAI's existing `DiseaseResearchService` (Spring Boot) + FastAPI `/api/v1/research/disease` implements an asynchronous job-backed lifecycle:
1. **Job Creation & Persistence:** `POST` triggers `DiseaseResearchService.triggerAsync(...)` which creates a `research_<uuid>` document in `disease_research_reports` with `researchStatus = PENDING`, links `latestResearchId` on `ai_analysis_results`, and returns immediately.
2. **Duplicate Request Protection:** If `researchStatus` is already `PENDING` or `PROCESSING`, `triggerInternal` returns the existing analysis without spawning a duplicate job; `MAX_ATTEMPTS_PER_ANALYSIS = 3` caps retries.
3. **Bounded Execution & Deadlines:**
   - Spring Boot `DiseaseResearchService` uses a bounded `ThreadPoolExecutor(2, 2, queue=16)` with `@PreDestroy` cleanup and `RESEARCH_QUEUE_FULL` failure handling.
   - `AiInferenceClient.researchDisease` uses a dedicated `110s` `researchTemplate` (previously cut off prematurely at `20s`), matching FastAPI's `60s` bounded `asyncio.wait_for` overall deadline.
   - FastAPI isolates research in a dedicated `ThreadPoolExecutor(max_workers=2)` with `503 RESEARCH_BUSY` admission control.
4. **Explicit States Preserved:** `PENDING`, `PROCESSING`, `COMPLETED`, `FAILED`, `INSUFFICIENT_EVIDENCE`, `BLOCKED`, `SKIPPED_HEALTHY`.
