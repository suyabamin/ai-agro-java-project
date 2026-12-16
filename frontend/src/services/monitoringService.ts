import { apiClient } from './apiClient';
import type { ApiResponse } from '../types/api';

export interface MonitoringPage<T> { items: T[]; nextCursor: string | null; hasNext: boolean; pageSize: number }
export interface MonitoringRecord { [key: string]: unknown; id?: string; status?: string; createdAt?: string }
export interface DemoTelemetryMeasurement { measurementType: string; value: number; unit: string; source: 'SIMULATED'; isDemo: true }
export interface DemoTelemetrySnapshot {
  farmId: string;
  fieldId: string;
  source: 'SIMULATED';
  isDemo: true;
  generatedAtEpochMs: number;
  refreshIntervalSeconds: number;
  measurements: DemoTelemetryMeasurement[];
}

export function validateCropImageFile(file: File): string | null {
  if (file.size < 1 || file.size > 8 * 1024 * 1024) return 'Choose an image no larger than 8 MiB.';
  const extension = file.name.toLowerCase().split('.').pop();
  const matching = (file.type === 'image/png' && extension === 'png') ||
    (file.type === 'image/jpeg' && (extension === 'jpg' || extension === 'jpeg'));
  return matching ? null : 'Choose a PNG or JPEG file whose extension matches its declared image type.';
}

const root = (farmId: string, fieldId: string) => `/farms/${encodeURIComponent(farmId)}/fields/${encodeURIComponent(fieldId)}/monitoring`;
const fieldRoot = (farmId: string, fieldId: string) => `/farms/${encodeURIComponent(farmId)}/fields/${encodeURIComponent(fieldId)}`;
const farmRoot = (farmId: string) => `/farms/${encodeURIComponent(farmId)}/monitoring`;

// Client-side cache for diseaseAvailability (30 s TTL) to avoid hammering the AI health endpoint
// on repeated page navigations. Cache is keyed by `farmId:fieldId`.
const _availCache = new Map<string, { data: unknown; expiry: number }>();
const AVAIL_CACHE_TTL_MS = 30_000;

export const monitoringService = {
  async latestFarmAgriculturalAnalyses(farmId: string) {
    return (await apiClient.get<ApiResponse<Record<string, MonitoringRecord>>>(`${farmRoot(farmId)}/agricultural-analyses/latest`)).data;
  },
  async latestFarmDiseaseAnalyses(farmId: string) {
    return (await apiClient.get<ApiResponse<Record<string, MonitoringRecord>>>(`${farmRoot(farmId)}/disease-analyses/latest`)).data;
  },
  async latestFarmTelemetry(farmId: string) {
    return (await apiClient.get<ApiResponse<Record<string, MonitoringRecord[]>>>(`${farmRoot(farmId)}/telemetry/latest`)).data;
  },
  async listImages(farmId: string, fieldId: string, cursor?: string | null, size = 25) {
    return (await apiClient.get<ApiResponse<MonitoringPage<MonitoringRecord>>>(`${root(farmId, fieldId)}/images`, {
      params: { cursor: cursor || undefined, size },
    })).data;
  },
  async getImageContent(farmId: string, fieldId: string, imageId: string) {
    return (await apiClient.get<Blob>(`${root(farmId, fieldId)}/images/${encodeURIComponent(imageId)}/content`, { responseType: 'blob' })).data;
  },
  async imageMetadata(farmId: string, fieldId: string, imageId: string) {
    return (await apiClient.get<ApiResponse<MonitoringRecord>>(`${root(farmId, fieldId)}/images/${encodeURIComponent(imageId)}`)).data;
  },
  async uploadImage(
    farmId: string,
    fieldId: string,
    file: File,
    options?: { category?: string; destination?: string; idempotencyKey?: string }
  ) {
    const form = new FormData(); form.append('file', file);
    const headers: Record<string, string> = { 'Content-Type': 'multipart/form-data' };
    if (options?.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;
    const params = (options?.category || options?.destination)
      ? { category: options.category, destination: options.destination }
      : undefined;
    return (await apiClient.post<ApiResponse<MonitoringRecord>>(`${root(farmId, fieldId)}/images`, form, {
      headers,
      ...(params ? { params } : {}),
      timeout: 30000,
    })).data;
  },
  async deleteImage(farmId: string, fieldId: string, imageId: string) {
    return (await apiClient.delete<ApiResponse<void>>(`${root(farmId, fieldId)}/images/${encodeURIComponent(imageId)}`)).data;
  },
  async analyzeDisease(farmId: string, fieldId: string, imageId: string, idempotencyKey?: string) {
    return (await apiClient.post<ApiResponse<MonitoringRecord>>(`${root(farmId, fieldId)}/disease-analyses`, null, {
      params: { imageId },
      ...(idempotencyKey ? { headers: { 'Idempotency-Key': idempotencyKey } } : {}),
      timeout: 35000,
    })).data;
  },
  async diseaseAvailability(farmId: string, fieldId: string) {
    const key = `${farmId}:${fieldId}`;
    const now = Date.now();
    const cached = _availCache.get(key);
    if (cached && now < cached.expiry) {
      return cached.data as Awaited<ReturnType<typeof apiClient.get<ApiResponse<MonitoringRecord>>>>['data'];
    }
    const result = (await apiClient.get<ApiResponse<MonitoringRecord>>(`${root(farmId, fieldId)}/disease-availability`)).data;
    _availCache.set(key, { data: result, expiry: now + AVAIL_CACHE_TTL_MS });
    return result;
  },
  async telemetry(farmId: string, fieldId: string) {
    return (await apiClient.get<ApiResponse<MonitoringRecord[]>>(`${root(farmId, fieldId)}/telemetry/latest`)).data;
  },
  async demoTelemetry(farmId: string, fieldId: string, signal?: AbortSignal) {
    return (await apiClient.get<ApiResponse<DemoTelemetrySnapshot>>(
      `${root(farmId, fieldId)}/demo-telemetry`, { signal }
    )).data;
  },
  async telemetryHistory(farmId: string, fieldId: string, measurementType?: string, cursor?: string, fromEpochMs?: number, toEpochMs?: number) {
    return (await apiClient.get<ApiResponse<MonitoringPage<MonitoringRecord>>>(`${root(farmId, fieldId)}/telemetry`, {
      params: { size: 50, measurementType, cursor, fromEpochMs, toEpochMs },
    })).data;
  },
  async submitTelemetry(farmId: string, fieldId: string, input: object) {
    return (await apiClient.post<ApiResponse<MonitoringRecord>>(`${root(farmId, fieldId)}/telemetry`, input)).data;
  },
  async submitTelemetryBatch(
    farmId: string,
    fieldId: string,
    readings: object[],
    options?: { destination?: string; idempotencyKey?: string }
  ) {
    if (!options?.destination && !options?.idempotencyKey) {
      return (await apiClient.post<ApiResponse<MonitoringRecord[]>>(`${root(farmId, fieldId)}/telemetry/batch`, { readings })).data;
    }
    return (await apiClient.post<ApiResponse<MonitoringRecord[]>>(
      `${root(farmId, fieldId)}/telemetry/batch`,
      { readings },
      {
        params: options.destination ? { destination: options.destination } : undefined,
        headers: options.idempotencyKey ? { 'Idempotency-Key': options.idempotencyKey } : undefined,
      }
    )).data;
  },
  async createAnalysis(farmId: string, fieldId: string, asyncMode = false) {
    // Sync mode runs tabular AI inference on the backend (up to 20 s). Async mode returns immediately.
    return (await apiClient.post<ApiResponse<MonitoringRecord>>(`${root(farmId, fieldId)}/agricultural-analyses`, null, {
      params: asyncMode ? { async: true } : undefined,
      timeout: asyncMode ? 10000 : 30000,
    })).data;
  },
  async agriculturalAnalysis(farmId: string, fieldId: string, analysisId: string) {
    return (await apiClient.get<ApiResponse<MonitoringRecord>>(`${root(farmId, fieldId)}/agricultural-analyses/${encodeURIComponent(analysisId)}`)).data;
  },
  async listAgriculturalAnalyses(farmId: string, fieldId: string, cursor?: string | null, size = 25) {
    return (await apiClient.get<ApiResponse<MonitoringPage<MonitoringRecord>>>(`${root(farmId, fieldId)}/agricultural-analyses`, {
      params: { cursor: cursor || undefined, size },
    })).data;
  },
  async analyses(farmId: string, fieldId: string, cursor?: string | null, size = 25) {
    return (await apiClient.get<ApiResponse<MonitoringPage<MonitoringRecord>>>(`${root(farmId, fieldId)}/disease-analyses`, {
      params: { cursor: cursor || undefined, size },
    })).data;
  },
  async farmDiseaseAnalyses(farmId: string, fieldId?: string | null, cursor?: string | null, size = 25) {
    return (await apiClient.get<ApiResponse<MonitoringPage<MonitoringRecord>>>(`${farmRoot(farmId)}/disease-analyses`, {
      params: { fieldId: fieldId || undefined, cursor: cursor || undefined, size },
    })).data;
  },
  async analysis(farmId: string, fieldId: string, analysisId: string) {
    return (await apiClient.get<ApiResponse<MonitoringRecord>>(`${root(farmId, fieldId)}/disease-analyses/${encodeURIComponent(analysisId)}`)).data;
  },
  diseaseAnalysisImageEndpoint(farmId: string, fieldId: string, analysisId: string) {
    return `${root(farmId, fieldId)}/disease-analyses/${encodeURIComponent(analysisId)}/image`;
  },
  async triggerDiseaseResearch(farmId: string, fieldId: string, analysisId: string) {
    // Multi-source research (OpenAlex, Crossref, Semantic Scholar, Tavily, optional Selenium) is legitimately slow.
    return (await apiClient.post<ApiResponse<MonitoringRecord>>(`${root(farmId, fieldId)}/disease-analyses/${encodeURIComponent(analysisId)}/research`, null, {
      timeout: 90000,
    })).data;
  },
  async getDiseaseResearch(farmId: string, fieldId: string, analysisId: string) {
    return (await apiClient.get<ApiResponse<MonitoringRecord[]>>(`${root(farmId, fieldId)}/disease-analyses/${encodeURIComponent(analysisId)}/research`)).data;
  },
  async listFieldResearch(farmId: string, fieldId: string, cursor?: string | null, size = 25, status?: string) {
    return (await apiClient.get<ApiResponse<MonitoringPage<MonitoringRecord>>>(`${root(farmId, fieldId)}/research`, {
      params: { cursor: cursor || undefined, size, status: status || undefined },
    })).data;
  },
  async fieldIntelligence(farmId: string, fieldId: string) {
    // The backend aggregates Firestore reads + an AI availability probe (up to 5 s backend-side).
    return (await apiClient.get<ApiResponse<MonitoringRecord>>(`${root(farmId, fieldId)}/intelligence`, {
      timeout: 15000,
    })).data;
  },
  async createIrrigationPlan(farmId: string, fieldId: string) {
    return (await apiClient.post<ApiResponse<MonitoringRecord>>(`${root(farmId, fieldId)}/irrigation-plans`)).data;
  },
  async irrigationPlans(farmId: string, fieldId: string, cursor?: string | null, size = 25) {
    return (await apiClient.get<ApiResponse<MonitoringPage<MonitoringRecord>>>(`${root(farmId, fieldId)}/irrigation-plans`, {
      params: { cursor: cursor || undefined, size },
    })).data;
  },
  async irrigationPlan(farmId: string, fieldId: string, planId: string) {
    return (await apiClient.get<ApiResponse<MonitoringRecord>>(`${root(farmId, fieldId)}/irrigation-plans/${encodeURIComponent(planId)}`)).data;
  },
  async updatePlanStatus(farmId: string, fieldId: string, planId: string, status: string) {
    return (await apiClient.patch<ApiResponse<MonitoringRecord>>(`${root(farmId, fieldId)}/irrigation-plans/${encodeURIComponent(planId)}/status`, { status })).data;
  },
  async history(farmId: string, fieldId: string, cursor?: string, eventType?: string, fromEpochMs?: number, toEpochMs?: number) {
    return (await apiClient.get<ApiResponse<MonitoringPage<MonitoringRecord>>>(`${root(farmId, fieldId)}/history`, {
      params: { cursor, size: 25, eventType, fromEpochMs, toEpochMs },
    })).data;
  },
  async historyItem(farmId: string, fieldId: string, activityId: string) {
    return (await apiClient.get<ApiResponse<MonitoringRecord>>(`${root(farmId, fieldId)}/history/${encodeURIComponent(activityId)}`)).data;
  },
  async fieldUploads(
    farmId: string,
    fieldId: string,
    options?: {
      cursor?: string | null;
      size?: number;
      destination?: string;
      dataType?: string;
      fromEpochMs?: number;
      toEpochMs?: number;
      signal?: AbortSignal;
    }
  ) {
    return (await apiClient.get<ApiResponse<MonitoringPage<MonitoringRecord>>>(`${fieldRoot(farmId, fieldId)}/uploads`, {
      params: {
        cursor: options?.cursor || undefined,
        size: options?.size ?? 15,
        destination: options?.destination || undefined,
        dataType: options?.dataType || undefined,
        fromEpochMs: options?.fromEpochMs,
        toEpochMs: options?.toEpochMs,
      },
      signal: options?.signal,
    })).data;
  },
  async fieldUploadRecord(farmId: string, fieldId: string, recordId: string) {
    return (await apiClient.get<ApiResponse<MonitoringRecord>>(
      `${fieldRoot(farmId, fieldId)}/uploads/${encodeURIComponent(recordId)}`
    )).data;
  },
  fieldUploadContentEndpoint(farmId: string, fieldId: string, recordId: string) {
    return `${fieldRoot(farmId, fieldId)}/uploads/${encodeURIComponent(recordId)}/content`;
  },
  async fieldDiseaseDetections(
    farmId: string,
    fieldId: string,
    options?: {
      cursor?: string | null;
      size?: number;
      fromEpochMs?: number;
      toEpochMs?: number;
      signal?: AbortSignal;
    }
  ) {
    return (await apiClient.get<ApiResponse<MonitoringPage<MonitoringRecord>>>(
      `${fieldRoot(farmId, fieldId)}/disease-detections`,
      {
        params: {
          cursor: options?.cursor || undefined,
          size: options?.size ?? 15,
          fromEpochMs: options?.fromEpochMs,
          toEpochMs: options?.toEpochMs,
        },
        signal: options?.signal,
      }
    )).data;
  },
  async fieldDiseaseDetection(farmId: string, fieldId: string, detectionId: string) {
    return (await apiClient.get<ApiResponse<MonitoringRecord>>(
      `${fieldRoot(farmId, fieldId)}/disease-detections/${encodeURIComponent(detectionId)}`
    )).data;
  },
  fieldDiseaseDetectionImageEndpoint(farmId: string, fieldId: string, detectionId: string) {
    return `${fieldRoot(farmId, fieldId)}/disease-detections/${encodeURIComponent(detectionId)}/image`;
  },
};
