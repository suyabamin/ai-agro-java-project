from contextlib import asynccontextmanager
import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.core.config import settings
from app.api.v1.api import api_router
from app.api.v1.endpoints import inference, research
from app.core.tabular_model import TabularModelUnavailable, get_tabular_models
from app.schemas.health import HealthStatus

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
