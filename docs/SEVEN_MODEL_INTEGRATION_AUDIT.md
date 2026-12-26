# AgroAI — Seven-Model Disease Detection Integration Audit

**Date:** 2026-12-25  
**Original Protected Directory:** `D:\agro-ai-java-project` (`main` @ `5299ac79e883975c886fd8739e48ed09cbcecf5f` — **UNTOUCHED**)  
**Isolated Integration Worktree:** `D:\agro-ai-java-project-model-integration`  
**Integration Branch:** `feature/agroai-seven-model-integration` (branched from `5299ac79e883975c886fd8739e48ed09cbcecf5f`)

## 1. Existing Disease-Detection Flow (Protected)
- **Frontend:** `DiseaseDetectionCard.tsx`, `DiseaseDetectionDetailsPage.tsx`, `LeafDiseaseProcessingCard.tsx`, `monitoringService.ts` call the **Spring Boot backend** (`VITE_API_BASE_URL`).
- **Spring Boot Backend:** `FieldMonitoringController` → `DiseaseAnalysisService` → `AiInferenceClient` calls the existing **FastAPI AI service** (`ai-service/app/main.py` at `/api/v1/inference/...`).
- **Existing FastAPI Service (`ai-service/app/`):** Loads a single TFLite model (`app/models/disease/crop_disease_model.tflite`) using `ai-edge-litert==2.4.0`.
- **Protection Strategy:** We keep ALL existing `ai-service/app/`, Spring Boot backend, and existing frontend disease-detection workflows untouched. The new seven-model FastAPI service lives in `ai-service/seven_model/` (entrypoint: `uvicorn seven_model.app:app --host 0.0.0.0 --port $PORT`) and integrates into the existing frontend only behind an opt-in feature flag (`VITE_DISEASE_API_BASE_URL` + `VITE_ENABLE_SEVEN_MODEL_UI=true`).

## 2. Rollback Procedure
Because all work is isolated in `D:\agro-ai-java-project-model-integration` on `feature/agroai-seven-model-integration`, rollback leaves the original project 100% intact:
```powershell
# Only if you later decide to discard the integration worktree:
git -C D:\agro-ai-java-project worktree remove D:\agro-ai-java-project-model-integration
git -C D:\agro-ai-java-project branch -D feature/agroai-seven-model-integration
```
*(Do not run unless you explicitly want to discard the integration.)*
