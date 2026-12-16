import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from './apiClient';
import { monitoringService, validateCropImageFile } from './monitoringService';

vi.mock('./apiClient', () => ({ apiClient: { get: vi.fn(), post: vi.fn(), delete: vi.fn() } }));

describe('monitoringService', () => {
  it('loads dashboard-only simulated values through their separate field-scoped endpoint', async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce({ data: { success: true, data: { source: 'SIMULATED' } } });
    await monitoringService.demoTelemetry('farm-1', 'field-1');

    expect(apiClient.get).toHaveBeenCalledWith(
      '/farms/farm-1/fields/field-1/monitoring/demo-telemetry',
      { signal: undefined }
    );
  });
  beforeEach(() => vi.clearAllMocks());

  it('uses encoded farm and field path segments for telemetry reads', async () => {
    const persistedSoilReading = { measurementType: 'SOIL_MOISTURE', rawValue: 42.5, unit: '%' };
    vi.mocked(apiClient.get).mockResolvedValueOnce({ data: { success: true, data: [persistedSoilReading] } });
    const response = await monitoringService.telemetry('farm / one', 'field #2');
    expect(apiClient.get).toHaveBeenCalledWith('/farms/farm%20%2F%20one/fields/field%20%232/monitoring/telemetry/latest');
    expect(response.data).toEqual([persistedSoilReading]);
  });

  it('uploads a selected image as multipart form data', async () => {
    vi.mocked(apiClient.post).mockResolvedValueOnce({ data: { success: true, data: { imageId: 'image-1' } } });
    const file = new File(['image bytes'], 'leaf.png', { type: 'image/png' });
    await monitoringService.uploadImage('farm-1', 'field-1', file);
    const [url, body, config] = vi.mocked(apiClient.post).mock.calls[0];
    expect(url).toBe('/farms/farm-1/fields/field-1/monitoring/images');
    expect(body).toBeInstanceOf(FormData);
    expect((body as FormData).get('file')).toBe(file);
    expect(config?.headers).toEqual({ 'Content-Type': 'multipart/form-data' });
  });

  it('requests disease analysis by image ID without inventing a result client side', async () => {
    vi.mocked(apiClient.post).mockResolvedValueOnce({ data: { success: true, data: { status: 'MODEL_UNAVAILABLE' } } });
    const response = await monitoringService.analyzeDisease('farm-1', 'field-1', 'image-1');
    expect(apiClient.post).toHaveBeenCalledWith('/farms/farm-1/fields/field-1/monitoring/disease-analyses', null, { params: { imageId: 'image-1' }, timeout: 35000 });
    expect(response.data?.status).toBe('MODEL_UNAVAILABLE');
  });

  it('queries model availability only through the authenticated backend API', async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce({ data: { success: true, data: { status: 'MODEL_UNAVAILABLE', available: false } } });
    const response = await monitoringService.diseaseAvailability('farm-1', 'field-1');
    expect(apiClient.get).toHaveBeenCalledWith('/farms/farm-1/fields/field-1/monitoring/disease-availability');
    expect(response.data?.status).toBe('MODEL_UNAVAILABLE');
  });

  it.each([
    ['images', monitoringService.listImages, '/images'],
    ['analyses', monitoringService.analyses, '/disease-analyses'],
    ['irrigation plans', monitoringService.irrigationPlans, '/irrigation-plans'],
    ['research history', monitoringService.listFieldResearch, '/research'],
  ] as const)('requests a bounded cursor page for %s', async (_name, method, suffix) => {
    vi.mocked(apiClient.get).mockResolvedValueOnce({ data: { success: true, data: { items: [], nextCursor: 'next-1', hasNext: true, pageSize: 10 } } });
    const response = await method('farm-1', 'field-1', 'cursor-1', 10);
    expect(apiClient.get).toHaveBeenCalledWith(`/farms/farm-1/fields/field-1/monitoring${suffix}`, {
      params: { cursor: 'cursor-1', size: 10 },
    });
    expect(response.data?.nextCursor).toBe('next-1');
  });

  it('requests unified field intelligence summary through authenticated endpoint', async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce({ data: { success: true, data: { fieldId: 'field-1' } } });
    const res = await monitoringService.fieldIntelligence('farm-1', 'field-1');
    expect(apiClient.get).toHaveBeenCalledWith('/farms/farm-1/fields/field-1/monitoring/intelligence', {
      timeout: 15000,
    });
    expect(res.data?.fieldId).toBe('field-1');
  });

  it('passes server-side status filter to field research history endpoint', async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce({ data: { success: true, data: { items: [], nextCursor: null, hasNext: false, pageSize: 15 } } });
    await monitoringService.listFieldResearch('farm-1', 'field-1', null, 15, 'COMPLETED');
    expect(apiClient.get).toHaveBeenCalledWith('/farms/farm-1/fields/field-1/monitoring/research', {
      params: { cursor: undefined, size: 15, status: 'COMPLETED' },
    });
  });

  it('submits telemetry through the field monitoring API', async () => {
    vi.mocked(apiClient.post).mockResolvedValueOnce({ data: { success: true, data: { telemetryId: 't-1' } } });
    const record = { measurementType: 'SOIL_MOISTURE', value: 42, unit: '%', observedAt: '2026-11-18T00:00:00Z', source: 'MANUAL' };
    await monitoringService.submitTelemetry('farm-1', 'field-1', record);
    expect(apiClient.post).toHaveBeenCalledWith('/farms/farm-1/fields/field-1/monitoring/telemetry', record);
  });

  it('submits telemetry batch in a single request', async () => {
    vi.mocked(apiClient.post).mockResolvedValueOnce({ data: { success: true, data: [{ telemetryId: 't-1' }, { telemetryId: 't-2' }] } });
    const readings = [
      { measurementType: 'NITROGEN', value: 90, unit: 'mg/kg' },
      { measurementType: 'PHOSPHORUS', value: 45, unit: 'mg/kg' },
    ];
    await monitoringService.submitTelemetryBatch('farm-1', 'field-1', readings);
    expect(apiClient.post).toHaveBeenCalledWith('/farms/farm-1/fields/field-1/monitoring/telemetry/batch', { readings });
  });

  it('creates agricultural analysis with optional async mode', async () => {
    vi.mocked(apiClient.post).mockResolvedValueOnce({ data: { success: true, data: { analysisId: 'an-1', status: 'PENDING' } } });
    await monitoringService.createAnalysis('farm-1', 'field-1', true);
    expect(apiClient.post).toHaveBeenCalledWith('/farms/farm-1/fields/field-1/monitoring/agricultural-analyses', null, {
      params: { async: true },
      timeout: 10000,
    });
  });

  it('fetches specific agricultural analysis by id', async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce({ data: { success: true, data: { analysisId: 'an-1', status: 'COMPLETED' } } });
    const response = await monitoringService.agriculturalAnalysis('farm-1', 'field-1', 'an-1');
    expect(apiClient.get).toHaveBeenCalledWith('/farms/farm-1/fields/field-1/monitoring/agricultural-analyses/an-1');
    expect(response.data?.status).toBe('COMPLETED');
  });

  it('lists agricultural analyses with pagination', async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce({ data: { success: true, data: { items: [], nextCursor: null, hasNext: false, pageSize: 25 } } });
    await monitoringService.listAgriculturalAnalyses('farm-1', 'field-1', 'cursor-abc', 25);
    expect(apiClient.get).toHaveBeenCalledWith('/farms/farm-1/fields/field-1/monitoring/agricultural-analyses', {
      params: { cursor: 'cursor-abc', size: 25 },
    });
  });

  it('fetches latest agricultural analyses for entire farm in one batch request', async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce({
      data: {
        success: true,
        data: {
          'field-1': { analysisId: 'an-1', status: 'COMPLETED', predictedWaterNeed: 'Low' },
          'field-2': { analysisId: 'an-2', status: 'PENDING' },
        },
      },
    });
    const response = await monitoringService.latestFarmAgriculturalAnalyses('farm-1');
    expect(apiClient.get).toHaveBeenCalledWith('/farms/farm-1/monitoring/agricultural-analyses/latest');
    expect(response.data?.['field-1']?.predictedWaterNeed).toBe('Low');
    expect(response.data?.['field-2']?.status).toBe('PENDING');
  });

  it('fetches latest telemetry for entire farm in one batch request', async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce({
      data: {
        success: true,
        data: {
          'field-1': [{ measurementType: 'SOIL_MOISTURE', value: 45.0 }],
        },
      },
    });
    const response = await monitoringService.latestFarmTelemetry('farm-1');
    expect(apiClient.get).toHaveBeenCalledWith('/farms/farm-1/monitoring/telemetry/latest');
    expect(response.data?.['field-1']).toHaveLength(1);
  });

  it('rejects mismatched or unsupported image declarations before upload', () => {
    expect(validateCropImageFile(new File(['bytes'], 'leaf.gif', { type: 'image/gif' }))).toContain('PNG or JPEG');
    expect(validateCropImageFile(new File(['bytes'], 'leaf.png', { type: 'image/jpeg' }))).toContain('extension matches');
    expect(validateCropImageFile(new File(['bytes'], 'leaf.jpg', { type: 'image/jpeg' }))).toBeNull();
  });

  it('rejects files over the upload size limit', () => {
    const oversized = new File([new Uint8Array(8 * 1024 * 1024 + 1)], 'large.png', { type: 'image/png' });
    expect(validateCropImageFile(oversized)).toContain('8 MiB');
  });

  it('queries field-isolated uploads history with destination, date filters, and abort signal', async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce({
      data: { success: true, data: { items: [], nextCursor: null, hasNext: false, pageSize: 10 } },
    });
    const controller = new AbortController();
    await monitoringService.fieldUploads('farm-1', 'farm-1--f1', {
      cursor: 'c1',
      size: 10,
      destination: 'AI Analysis',
      fromEpochMs: 1000,
      toEpochMs: 2000,
      signal: controller.signal,
    });
    expect(apiClient.get).toHaveBeenCalledWith('/farms/farm-1/fields/farm-1--f1/uploads', {
      params: {
        cursor: 'c1',
        size: 10,
        destination: 'AI Analysis',
        dataType: undefined,
        fromEpochMs: 1000,
        toEpochMs: 2000,
      },
      signal: controller.signal,
    });
  });

  it('queries field disease detections, details, and generates authorized image endpoints', async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce({
      data: { success: true, data: { items: [{ analysisId: 'an-1' }], nextCursor: null, hasNext: false, pageSize: 15 } },
    });
    const page = await monitoringService.fieldDiseaseDetections('farm-1', 'field-1', { fromEpochMs: 500 });
    expect(page.data?.items).toHaveLength(1);
    expect(apiClient.get).toHaveBeenCalledWith('/farms/farm-1/fields/field-1/disease-detections', {
      params: { cursor: undefined, size: 15, fromEpochMs: 500, toEpochMs: undefined },
      signal: undefined,
    });
    expect(monitoringService.fieldDiseaseDetectionImageEndpoint('farm-1', 'field-1', 'an-1')).toBe(
      '/farms/farm-1/fields/field-1/disease-detections/an-1/image'
    );
    expect(monitoringService.fieldUploadContentEndpoint('farm-1', 'field-1', 'rec-1')).toBe(
      '/farms/farm-1/fields/field-1/uploads/rec-1/content'
    );
  });

  it('forwards Idempotency-Key and destination for telemetry batch and disease analyses', async () => {
    vi.mocked(apiClient.post).mockResolvedValue({ data: { success: true, data: {} } });
    await monitoringService.submitTelemetryBatch(
      'farm-1',
      'field-1',
      [{ measurementType: 'NITROGEN', value: 80 }],
      { destination: 'AI Analysis', idempotencyKey: 'batch-123' }
    );
    expect(apiClient.post).toHaveBeenCalledWith(
      '/farms/farm-1/fields/field-1/monitoring/telemetry/batch',
      { readings: [{ measurementType: 'NITROGEN', value: 80 }] },
      { params: { destination: 'AI Analysis' }, headers: { 'Idempotency-Key': 'batch-123' } }
    );

    await monitoringService.analyzeDisease('farm-1', 'field-1', 'img-1', 'dis-123');
    expect(apiClient.post).toHaveBeenCalledWith(
      '/farms/farm-1/fields/field-1/monitoring/disease-analyses',
      null,
      { params: { imageId: 'img-1' }, headers: { 'Idempotency-Key': 'dis-123' }, timeout: 35000 }
    );
  });
});
