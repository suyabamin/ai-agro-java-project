from contextlib import asynccontextmanager
from contextvars import ContextVar
import logging
import uuid

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from app.core.config import settings
from app.api.v1.api import api_router
from app.api.v1.endpoints import inference, research
from app.core.tabular_model import TabularModelUnavailable, get_tabular_models
from app.schemas.health import HealthStatus

_request_id_ctx: ContextVar[str] = ContextVar("request_id", default="-")


class _RequestIdFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        record.request_id = _request_id_ctx.get("-")
        return True


def _configure_logging() -> None:
    handler = logging.StreamHandler()
    handler.setFormatter(
        logging.Formatter(
            "%(asctime)s %(levelname)-5s [rid=%(request_id)s] %(name)s - %(message)s",
            datefmt="%H:%M:%S",
        )
    )
    handler.addFilter(_RequestIdFilter())
    root = logging.getLogger()
    if not any(isinstance(f, _RequestIdFilter) for h in root.handlers for f in h.filters):
        root.addHandler(handler)
    if root.level == logging.NOTSET:
        root.setLevel(logging.INFO)


_configure_logging()
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Warm up models once at startup to eliminate cold-start latency on first request.
    try:
        inference.get_disease_service()
    except Exception as exc:
        logger.warning("Disease service startup warmup failed: %s", exc)
    try:
        get_tabular_models()
    except TabularModelUnavailable as exc:
        logger.warning("Tabular models unavailable at startup: %s", exc)
    except Exception as exc:
        logger.warning("Tabular service startup warmup failed: %s", exc)
    try:
        yield
    finally:
        research.shutdown_research_executor()


app = FastAPI(
    title=settings.PROJECT_NAME,
    description="AgroAI Decision Support & Image Inference Microservice",
    version=settings.PROJECT_VERSION,
    openapi_url=f"{settings.API_V1_STR}/openapi.json",
    docs_url=f"{settings.API_V1_STR}/docs",
    redoc_url=f"{settings.API_V1_STR}/redoc",
    lifespan=lifespan,
)

# CORS configuration
if settings.ALLOWED_ORIGINS:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.ALLOWED_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )


@app.middleware("http")
async def request_id_middleware(request: Request, call_next):
    request_id = request.headers.get("X-Request-Id") or str(uuid.uuid4())
    token = _request_id_ctx.set(request_id)
    try:
        response = await call_next(request)
        response.headers["X-Request-Id"] = request_id
        return response
    finally:
        _request_id_ctx.reset(token)

# Root level health check for container/load balancer orchestrators
@app.get("/health", response_model=HealthStatus, tags=["Root Health"])
def root_health() -> HealthStatus:
    return HealthStatus(
        status="UP",
        service="agroai-ai-service",
        version=settings.PROJECT_VERSION,
    )

# Include v1 API router
app.include_router(api_router, prefix=settings.API_V1_STR)
