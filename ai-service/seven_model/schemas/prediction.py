from typing import Any, List, Optional
from pydantic import BaseModel, Field

DEFAULT_DISCLAIMER = (
    "AI-assisted leaf image screening only; not a definitive diagnosis. "
    "Confirm with a qualified agronomist or plant pathologist before treatment."
)


class TopPredictionItem(BaseModel):
    class_name: str = Field(..., alias="class")
    confidence: float

    model_config = {"populate_by_name": True}


class ModelVote(BaseModel):
    model_id: str
    crop: Optional[str] = None
    disease: Optional[str] = None
    confidence: float = 0.0
    weight: float = 0.0
    rejected: bool = False
    diagnostic_only: bool = False
    latency_ms: float = 0.0
    error: Optional[str] = None


class PredictionResponse(BaseModel):
    crop: Optional[str] = None
    crop_confidence: float = 0.0
    disease: Optional[str] = None
    confidence: float = 0.0
    top3: List[TopPredictionItem] = Field(default_factory=list)
    rejected: bool = False
    gate_unknown_prob: float = 0.0
    threshold: float = 0.26049057063460507
    agreement_level: str = "low"
    ensemble_used: bool = False
    experimental_warning: Optional[str] = None
    model_votes: List[ModelVote] = Field(default_factory=list)
    diagnostic_votes: List[ModelVote] = Field(default_factory=list)
    latency_ms: float = 0.0
    message: str = ""
    disclaimer: str = DEFAULT_DISCLAIMER


class SafeModelInfo(BaseModel):
    model_id: str
    version: str
    architecture_type: str
    supported_crops: List[str]
    class_count: Any
    loaded: bool
    enabled: bool
    voting_enabled: bool
    diagnostic_only: bool
    reliability_weight: float
    known_limitations: List[str]
    load_error: Optional[str] = None


class HealthResponse(BaseModel):
    status: str
    service: str = "agroai-seven-model-service"
    primary_model: str = "v3_1"
    loaded_models: List[str]
    disabled_models: List[str]
    failed_models: List[str]
    supported_crops: List[str]
    ensemble_mode: str
    startup_ready: bool
