import React from 'react';
import { createRoot } from 'react-dom/client';
import { IoTDeviceConnectionPanel } from '../../src/components/monitoring/IoTDeviceConnectionPanel';

createRoot(document.getElementById('root')!).render(<IoTDeviceConnectionPanel
  farmId="firmware-test-farm"
  fieldId="firmware-test-field"
  initialProvisioning={{
    deviceId: 'firmware-test-device',
    deviceSecret: 'test-only-device-secret',
    authorizationHeader: 'Device firmware-test-device.test-only-device-secret',
    endpoint: '/api/v1/iot/telemetry',
    samplingIntervalSeconds: 20,
  }}
  canManage
/>);
