import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from './apiClient';
import { iotService } from './iotService';

vi.mock('./apiClient', () => ({ apiClient: { get: vi.fn(), post: vi.fn(), delete: vi.fn() } }));

describe('iotService', () => {
  beforeEach(() => vi.clearAllMocks());

  it('creates IoT fields through the separate provisioning route', async () => {
    vi.mocked(apiClient.post).mockResolvedValueOnce({ data: { success: true, data: { field: {}, provisioning: {} } } });
    await iotService.createField('farm / one', { localFieldId: 'F-1', name: 'IoT plot', cropType: 'RICE', areaHectares: 1 });
    expect(apiClient.post).toHaveBeenCalledWith('/farms/farm%20%2F%20one/fields/automatic-iot', expect.objectContaining({ localFieldId: 'F-1' }));
  });

  it('scopes status, replacement and revocation calls to the selected field', async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce({ data: { success: true, data: { connectionStatus: 'REGISTERED' } } });
    vi.mocked(apiClient.post).mockResolvedValueOnce({ data: { success: true, data: { deviceId: 'dev-new' } } });
    vi.mocked(apiClient.delete).mockResolvedValueOnce({ data: { success: true, data: null } });
    await iotService.status('farm-1', 'farm-1--plot-1');
    await iotService.replaceDevice('farm-1', 'farm-1--plot-1');
    await iotService.revokeDevice('farm-1', 'farm-1--plot-1');
    expect(apiClient.get).toHaveBeenCalledWith('/farms/farm-1/fields/farm-1--plot-1/iot-device');
    expect(apiClient.post).toHaveBeenCalledWith('/farms/farm-1/fields/farm-1--plot-1/iot-device/replace');
    expect(apiClient.delete).toHaveBeenCalledWith('/farms/farm-1/fields/farm-1--plot-1/iot-device');
  });
});
