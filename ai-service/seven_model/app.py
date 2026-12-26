"""FastAPI entrypoint for the AgroAI Seven-Model Disease Detection Service."""

import os
from contextlib import asynccontextmanager
from typing import List, Optional

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from seven_model.schemas.prediction import HealthResponse, PredictionResponse, SafeModelInfo
from seven_model.services.ensemble_service import (
    CropMismatchError,
    PrimaryModelUnavailableError,
    UnsupportedCropError,
    predict_image,
)
from seven_model.services.image_preprocessor import InvalidImageError
from seven_model.services.model_loader import ModelRegistryManager

_manager: Optional[ModelRegistryManager] = None


def get_manager() -> ModelRegistryManager:
    global _manager
    if _manager is None:
        _manager = ModelRegistryManager()
    return _manager


@asynccontextmanager
async def lifespan(_app: FastAPI):
    get_manager()
    yield


app = FastAPI(
    title="AgroAI Seven-Model Disease Detection API",
    version="1.0.0",
    lifespan=lifespan,
)

origins = [
    o.strip()
    for o in os.getenv("ALLOWED_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",")
    if o.strip()
]
if origins:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )


@app.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    m = get_manager()
    v31_ready = bool(m.models.get("v3_1") and m.models["v3_1"].loaded)
    return HealthResponse(
        status="UP" if v31_ready else "DEGRADED",
        loaded_models=m.loaded_ids(),
        disabled_models=m.disabled_ids(),
        failed_models=m.failed_ids(),
        supported_crops=m.supported_crops(),
        ensemble_mode="v3_1_primary_with_supporting_votes",
        startup_ready=v31_ready,
    )


@app.get("/models", response_model=List[SafeModelInfo])
def list_models() -> List[SafeModelInfo]:
    m = get_manager()
    return [
        SafeModelInfo(
            model_id=lm.model_id,
            version=str(lm.config.get("version", "")),
            architecture_type=str(lm.config.get("architecture_type", "")),
            supported_crops=list(lm.config.get("supported_crops", [])),
            class_count=lm.class_count,
            loaded=lm.loaded,
            enabled=lm.enabled,
            voting_enabled=lm.voting_enabled,
            diagnostic_only=lm.diagnostic_only,
            reliability_weight=float(lm.config.get("reliability_weight", 0.0)),
            known_limitations=list(lm.config.get("known_limitations", [])),
            load_error=lm.load_error,
        )
        for lm in m.models.values()
    ]


@app.post("/predict", response_model=PredictionResponse)
async def predict(
    file: UploadFile = File(...),
    selected_crop: Optional[str] = Form(default=None),
) -> PredictionResponse:
    m = get_manager()
    data = await file.read()
    try:
        return predict_image(m, data, selected_crop=selected_crop)
    except InvalidImageError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except CropMismatchError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except UnsupportedCropError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except PrimaryModelUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
