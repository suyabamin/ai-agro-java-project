import asyncio
import logging
import threading
import time
from concurrent.futures import ThreadPoolExecutor

from fastapi import APIRouter, Header, HTTPException

from app.api.v1.endpoints.inference import require_backend_key
from app.core.config import settings
from app.schemas.research import DiseaseResearchRequest, DiseaseResearchResponse
from app.services.disease_research_service import run_disease_research

logger = logging.getLogger(__name__)
router = APIRouter()

_research_executor: ThreadPoolExecutor | None = None
_active_lock = threading.Lock()
_active_research_count = 0


def _get_research_executor() -> ThreadPoolExecutor:
    global _research_executor
    if _research_executor is None:
        max_jobs = max(1, settings.RESEARCH_MAX_CONCURRENT_JOBS)
        _research_executor = ThreadPoolExecutor(
            max_workers=max_jobs,
            thread_name_prefix="agroai-research",
        )
    return _research_executor


def shutdown_research_executor() -> None:
    global _research_executor
    if _research_executor is not None:
        _research_executor.shutdown(wait=False, cancel_futures=True)
        _research_executor = None


def get_research_executor_status() -> dict[str, int]:
    return {
        "max_concurrent_jobs": max(1, settings.RESEARCH_MAX_CONCURRENT_JOBS),
        "active_jobs": _active_research_count,
    }


@router.post("/disease", response_model=DiseaseResearchResponse)
async def research_disease(
    payload: DiseaseResearchRequest,
    x_ai_service_key: str | None = Header(default=None),
    x_request_id: str | None = Header(default=None),
) -> DiseaseResearchResponse:
    global _active_research_count
    require_backend_key(x_ai_service_key)

    max_jobs = max(1, settings.RESEARCH_MAX_CONCURRENT_JOBS)
    with _active_lock:
        if _active_research_count >= max_jobs:
            raise HTTPException(
                status_code=503,
                detail={
                    "code": "RESEARCH_BUSY",
                    "message": "Research service is currently at maximum concurrency; please retry shortly.",
                },
            )
        _active_research_count += 1

    started = time.monotonic()
    req_id = x_request_id or payload.analysisId or "unknown"
    cancel_event = threading.Event()
    decremented = False

    def _decrement_once() -> None:
        nonlocal decremented
        global _active_research_count
        with _active_lock:
            if not decremented:
                _active_research_count = max(0, _active_research_count - 1)
                decremented = True

    def _run_tracked() -> DiseaseResearchResponse:
        try:
            return run_disease_research(payload, cancel_event=cancel_event)
        finally:
            _decrement_once()

    cf_future = None
    try:
        executor = _get_research_executor()
        cf_future = executor.submit(_run_tracked)
        result = await asyncio.wait_for(
            asyncio.wrap_future(cf_future),
            timeout=max(10.0, settings.RESEARCH_OVERALL_DEADLINE_SEC),
        )
        elapsed_ms = int((time.monotonic() - started) * 1000)
        logger.info(
            "disease_research_completed request_id=%s analysis_id=%s status=%s duration_ms=%d",
            req_id,
            payload.analysisId,
            result.researchStatus,
            elapsed_ms,
        )
        return result
    except asyncio.TimeoutError:
        cancel_event.set()
        if cf_future is not None and cf_future.cancel():
            # Task had not started yet; safe to release slot immediately.
            _decrement_once()
        elapsed_ms = int((time.monotonic() - started) * 1000)
        logger.warning(
            "disease_research_deadline_exceeded request_id=%s analysis_id=%s duration_ms=%d cancellation_signaled=true",
            req_id,
            payload.analysisId,
            elapsed_ms,
        )
        return DiseaseResearchResponse(
            researchStatus="FAILED",
            analysisId=payload.analysisId,
            diseaseName=payload.diseaseName,
            cropName=payload.cropName,
            isHealthy=bool(payload.isHealthy),
            errorCode="RESEARCH_DEADLINE_EXCEEDED",
            errorMessage="Disease research exceeded its bounded execution deadline. Disease prediction remains valid.",
        )
    except Exception:
        cancel_event.set()
        if cf_future is None or cf_future.cancel():
            _decrement_once()
        raise
