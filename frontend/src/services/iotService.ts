import { apiClient } from './apiClient';
import type { ApiResponse } from '../types/api';
import type { CreateFieldPayload, Field } from '../types/field';

export interface IoTProvisioning {
  deviceId: string;
  deviceSecret: string;
  authorizationHeader: string;
  endpoint: string;
  samplingIntervalSeconds: number;
  retrieval?: 'ONE_TIME';
}

export interface IoTFieldCreated {
  field: Field;
  provisioning: IoTProvisioning;
}

export interface IoTDeviceStatus {
  deviceId: string | null;
  registrationStatus: 'REGISTERED' | 'NOT_REGISTERED' | 'REVOKED' | 'RECOVERY_REQUIRED';
  connectionStatus: 'CONNECTED' | 'STALE' | 'DISCONNECTED' | 'REGISTERED';
  lastSeenAt: string | null;
  samplingIntervalSeconds: number;
  sensorHealth: Record<string, string>;
  components: Array<{ name: string; pin: string; status: string }>;
}

const fieldsRoot = (farmId: string) => `/farms/${encodeURIComponent(farmId)}/fields`;
const fieldPath = (farmId: string, fieldId: string) => `${fieldsRoot(farmId)}/${encodeURIComponent(fieldId)}/iot-device`;

export const iotService = {
  async createField(farmId: string, payload: CreateFieldPayload) {
    return (await apiClient.post<ApiResponse<IoTFieldCreated>>(`${fieldsRoot(farmId)}/automatic-iot`, payload)).data;
  },
  async status(farmId: string, fieldId: string) {
    return (await apiClient.get<ApiResponse<IoTDeviceStatus>>(fieldPath(farmId, fieldId))).data;
  },
  async replaceDevice(farmId: string, fieldId: string) {
    return (await apiClient.post<ApiResponse<IoTProvisioning>>(`${fieldPath(farmId, fieldId)}/replace`)).data;
  },
  async revokeDevice(farmId: string, fieldId: string) {
    return (await apiClient.delete<ApiResponse<void>>(fieldPath(farmId, fieldId))).data;
  },
};
