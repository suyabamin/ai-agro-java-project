import os
from typing import List
from pathlib import Path
from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parents[2] / ".env")


class Settings:
    PROJECT_NAME: str = "AgroAI Inference Service"
    PROJECT_VERSION: str = "0.1.0"
    API_V1_STR: str = "/api/v1"
    APP_ENV: str = os.getenv("APP_ENV", "development")
    ALLOWED_ORIGINS: List[str] = [
        origin.strip()
        for origin in os.getenv("ALLOWED_BACKEND_ORIGINS", "http://localhost:8080,http://localhost:5173").split(",")
        if origin.strip()
    ]
    MODEL_DIR: Path = Path(os.getenv("AGROAI_MODEL_DIR", str(Path(__file__).resolve().parents[3] / "ai model"))).resolve()
    DISEASE_MODEL_DIR: Path = Path(os.getenv("AGROAI_DISEASE_MODEL_DIR", str(Path(__file__).resolve().parents[1] / "models" / "disease"))).resolve()
    AI_SERVICE_KEY: str = os.getenv("AGROAI_AI_SERVICE_KEY", "agroai-local-dev-key-2026" if os.getenv("APP_ENV", "development") != "production" else "")
    MAX_IMAGE_BYTES: int = int(os.getenv("AGROAI_MAX_IMAGE_BYTES", str(8 * 1024 * 1024)))
    MAX_IMAGE_PIXELS: int = int(os.getenv("AGROAI_MAX_IMAGE_PIXELS", "40000000"))
    MIN_IMAGE_SIDE: int = int(os.getenv("AGROAI_MIN_IMAGE_SIDE", "64"))
    MAX_IMAGE_SIDE: int = int(os.getenv("AGROAI_MAX_IMAGE_SIDE", "10000"))
    TAVILY_API_KEY: str = os.getenv("TAVILY_API_KEY", "")
    TAVILY_TIMEOUT_SEC: float = float(os.getenv("AGROAI_TAVILY_TIMEOUT_SEC", "15.0"))
    OPENALEX_EMAIL: str = os.getenv("OPENALEX_EMAIL", "")
    SEMANTIC_SCHOLAR_API_KEY: str = os.getenv("SEMANTIC_SCHOLAR_API_KEY", "")
    RESEARCH_PROVIDER_TIMEOUT_SEC: float = float(os.getenv("AGROAI_RESEARCH_PROVIDER_TIMEOUT_SEC", "12.0"))
    RESEARCH_OVERALL_DEADLINE_SEC: float = float(os.getenv("AGROAI_RESEARCH_OVERALL_DEADLINE_SEC", "60.0"))
    RESEARCH_MAX_CONCURRENT_JOBS: int = int(os.getenv("AGROAI_RESEARCH_MAX_CONCURRENT_JOBS", "2"))
    RESEARCH_MAX_RESULTS_PER_PROVIDER: int = int(os.getenv("AGROAI_RESEARCH_MAX_RESULTS_PER_PROVIDER", "5"))
    RESEARCH_MAX_WORKERS: int = int(os.getenv("AGROAI_RESEARCH_MAX_WORKERS", "4"))
    RESEARCH_CACHE_TTL_SEC: int = int(os.getenv("AGROAI_RESEARCH_CACHE_TTL_SEC", "300"))
    TFLITE_NUM_THREADS: int = max(1, int(os.getenv("AGROAI_TFLITE_NUM_THREADS", "4")))


settings = Settings()
