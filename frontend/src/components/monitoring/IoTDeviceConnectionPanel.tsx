import React, { useCallback, useEffect, useState } from 'react';
import { iotService, type IoTDeviceStatus, type IoTProvisioning } from '../../services/iotService';
import { monitoringService, type MonitoringRecord } from '../../services/monitoringService';
import { generateArduinoFirmware, type ArduinoFirmwareConfig } from '../../utils/arduinoFirmware';

interface Props {
  farmId: string;
  fieldId: string;
  initialProvisioning?: IoTProvisioning;
  canManage?: boolean;
  onProvisioningDismiss?: () => void;
}

const formatReading = (rows: MonitoringRecord[], type: string) => {
  const row = rows.find((item) => item.measurementType === type);
  if (!row) return 'No sensor reading yet';
  return `${String(row.rawValue ?? row.value)} ${String(row.unit || '')}`;
};

export const IoTDeviceConnectionPanel: React.FC<Props> = ({ farmId, fieldId, initialProvisioning, canManage = false, onProvisioningDismiss }) => {
  const [status, setStatus] = useState<IoTDeviceStatus | null>(null);
  const [readings, setReadings] = useState<MonitoringRecord[]>([]);
  const [provisioning, setProvisioning] = useState<IoTProvisioning | undefined>(initialProvisioning);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showFirmwareForm, setShowFirmwareForm] = useState(false);
  const [firmwareConfig, setFirmwareConfig] = useState<ArduinoFirmwareConfig>({
    apiMode: 'PRODUCTION',
    wifiSsid: '', wifiPassword: '',
    apiBaseUrl: (() => { try { return new URL(import.meta.env.VITE_API_BASE_URL || '').origin; } catch { return 'https://YOUR_AGROAI_HOST'; } })(),
    rootCaPem: '', dryAdc: 3000, wetAdc: 1300,
  });

  const refresh = useCallback(async () => {
    try {
      const [device, latest] = await Promise.all([
        iotService.status(farmId, fieldId),
        monitoringService.telemetry(farmId, fieldId),
      ]);
      setStatus(device.data);
      setReadings(latest.data || []);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load IoT device information.');
    }
  }, [farmId, fieldId]);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 20_000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const configText = provisioning ? [
    '# Add Wi-Fi credentials locally; do not share this file.',
    `AGROAI_API_MODE="${firmwareConfig.apiMode}"`,
    `AGROAI_API_BASE_URL="${firmwareConfig.apiBaseUrl}"`,
    `AGROAI_TELEMETRY_PATH="${provisioning.endpoint}"`,
    `AGROAI_DEVICE_ID="${provisioning.deviceId}"`,
    `AGROAI_DEVICE_SECRET="${provisioning.deviceSecret}"`,
    'AGROAI_SAMPLE_INTERVAL_MS=20000',
    ...(firmwareConfig.apiMode === 'PRODUCTION' ? ['AGROAI_ROOT_CA_PEM="configure trusted CA for the deployed HTTPS host"'] : [
      '# SECURITY WARNING: LOCAL DEVELOPMENT HTTP is plaintext; use only on a trusted private LAN.',
    ]),
    'WIFI_SSID="YOUR_WIFI_SSID"',
    'WIFI_PASSWORD="YOUR_WIFI_PASSWORD"',
    'FC28_DRY_ADC=3000',
    'FC28_WET_ADC=1300',
  ].join('\n') : '';

  const copyConfig = async () => {
    try { await navigator.clipboard.writeText(configText); setCopied(true); }
    catch { setError('Clipboard access is unavailable. Use Download Configuration instead.'); }
  };

  const downloadConfig = () => {
    const url = URL.createObjectURL(new Blob([configText], { type: 'text/plain' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = `${provisioning?.deviceId || 'agroai-device'}-provisioning.txt`;
    anchor.click(); URL.revokeObjectURL(url);
  };

  const downloadArduino = () => {
    if (!canManage || !provisioning) return;
    try {
      const source = generateArduinoFirmware(firmwareConfig, provisioning);
      const url = URL.createObjectURL(new Blob([source], { type: 'text/plain;charset=utf-8' }));
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `${provisioning.deviceId}.ino`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setError(null);
      setShowFirmwareForm(false);
      setFirmwareConfig((current) => ({ ...current, wifiPassword: '' }));
      setProvisioning(undefined);
      onProvisioningDismiss?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not generate Arduino firmware.');
    }
  };

  const rotate = async () => {
    setBusy(true); setError(null);
    try {
      const result = await iotService.replaceDevice(farmId, fieldId);
      if (!result.data) throw new Error('Replacement provisioning details were not returned.');
      setProvisioning(result.data); await refresh();
    }
    catch (e) { setError(e instanceof Error ? e.message : 'Device replacement failed.'); }
    finally { setBusy(false); }
  };

  const revoke = async () => {
    if (!window.confirm('Revoke this ESP32 device? It will no longer be able to send readings.')) return;
    setBusy(true); setError(null);
    try { await iotService.revokeDevice(farmId, fieldId); setProvisioning(undefined); await refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Device revocation failed.'); }
    finally { setBusy(false); }
  };

  return <section className="rounded-2xl border border-outline-variant/30 bg-surface-container-lowest p-5 space-y-4" aria-labelledby="iot-device-heading">
    <div className="flex flex-wrap justify-between gap-3">
      <div><h2 id="iot-device-heading" className="font-bold text-on-surface">IoT Device &amp; Component Connection</h2>
        <p className="mt-1 text-xs text-on-surface-variant">Sensor readings below come from this field’s registered ESP32 and are stored in its normal telemetry history.</p></div>
      {status && <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-bold text-primary">{status.registrationStatus} · {status.connectionStatus}</span>}
    </div>

    {error && <p role="alert" className="rounded-lg bg-error/10 p-3 text-xs text-error">{error}</p>}
    {status?.registrationStatus === 'RECOVERY_REQUIRED' && <p role="status" className="rounded-lg bg-amber-50 p-3 text-xs text-amber-950">Device setup did not finish. Provision a replacement to recover this field; incomplete credentials cannot send readings.</p>}

    {provisioning && canManage && <div className="rounded-xl border border-amber-400/50 bg-amber-50 p-4 space-y-3">
      <div><h3 className="text-sm font-bold text-amber-950">Save this one-time device secret</h3>
        <p className="mt-1 text-xs text-amber-900">The server stores only a password hash. This secret will not be shown again after you leave this page. Replacing the device creates a new secret and revokes the old one.</p></div>
      <code className="block break-all rounded-lg bg-white p-3 text-xs">Device ID: {provisioning.deviceId}<br />Secret: {provisioning.deviceSecret}</code>
      <div className="flex flex-wrap gap-2"><button type="button" onClick={() => void copyConfig()} className="rounded-lg bg-primary px-3 py-2 text-xs font-bold text-on-primary">{copied ? 'Copied' : 'Copy configuration'}</button>
        <button type="button" onClick={downloadConfig} className="rounded-lg border border-outline-variant px-3 py-2 text-xs font-bold">Download configuration</button>
        <button type="button" onClick={() => setShowFirmwareForm((shown) => !shown)} className="rounded-lg bg-primary px-3 py-2 text-xs font-bold text-on-primary">Download Arduino Code (.ino)</button>
        <button type="button" onClick={() => { setFirmwareConfig((current) => ({ ...current, wifiPassword: '' })); setProvisioning(undefined); onProvisioningDismiss?.(); }} className="rounded-lg border border-outline-variant px-3 py-2 text-xs font-bold">I saved it</button></div>
      {showFirmwareForm && <div className="space-y-3 rounded-lg border border-amber-300 bg-white p-3">
        <p className="text-xs font-bold text-amber-950">The downloaded sketch contains your Wi-Fi password and one-time AgroAI device secret. Keep it private. If exposed, replace the device to revoke its secret.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-xs font-semibold sm:col-span-2">Connection mode<select value={firmwareConfig.apiMode} onChange={(event) => {
            const apiMode = event.target.value as ArduinoFirmwareConfig['apiMode'];
            setFirmwareConfig((current) => ({
              ...current,
              apiMode,
              apiBaseUrl: apiMode === 'LOCAL_DEVELOPMENT' ? 'http://192.168.0.106:8080' : 'https://YOUR_AGROAI_HOST',
              rootCaPem: apiMode === 'LOCAL_DEVELOPMENT' ? '' : current.rootCaPem,
            }));
          }} className="w-full rounded border p-2"><option value="PRODUCTION">Production (HTTPS)</option><option value="LOCAL_DEVELOPMENT">Local Development (private LAN HTTP)</option></select></label>
          {firmwareConfig.apiMode === 'LOCAL_DEVELOPMENT' && <p role="alert" className="rounded-lg border border-red-400 bg-red-50 p-3 text-xs font-bold text-red-900 sm:col-span-2">Security warning: Local Development sends the device secret and telemetry without encryption. Use only on your trusted private Wi-Fi network; never use this mode for production or public networks.</p>}
          <label className="space-y-1 text-xs font-semibold">Wi-Fi network name<input autoComplete="off" value={firmwareConfig.wifiSsid} onChange={(event) => setFirmwareConfig({ ...firmwareConfig, wifiSsid: event.target.value })} className="w-full rounded border p-2" /></label>
          <label className="space-y-1 text-xs font-semibold">Wi-Fi password<input type="password" autoComplete="new-password" value={firmwareConfig.wifiPassword} onChange={(event) => setFirmwareConfig({ ...firmwareConfig, wifiPassword: event.target.value })} className="w-full rounded border p-2" /></label>
          <label className="space-y-1 text-xs font-semibold sm:col-span-2">{firmwareConfig.apiMode === 'LOCAL_DEVELOPMENT' ? 'Local API origin (private address only)' : 'Production HTTPS API origin'}<input value={firmwareConfig.apiBaseUrl} onChange={(event) => setFirmwareConfig({ ...firmwareConfig, apiBaseUrl: event.target.value })} className="w-full rounded border p-2" placeholder={firmwareConfig.apiMode === 'LOCAL_DEVELOPMENT' ? 'http://192.168.0.106:8080' : 'https://api.example.com'} /></label>
          {firmwareConfig.apiMode === 'PRODUCTION' && <label className="space-y-1 text-xs font-semibold sm:col-span-2">Trusted root CA certificate (PEM)<textarea rows={5} spellCheck={false} value={firmwareConfig.rootCaPem} onChange={(event) => setFirmwareConfig({ ...firmwareConfig, rootCaPem: event.target.value })} className="w-full rounded border p-2 font-mono" placeholder="-----BEGIN CERTIFICATE-----" /></label>}
          <label className="space-y-1 text-xs font-semibold">FC-28 dry ADC value<input type="number" min={0} max={4095} value={firmwareConfig.dryAdc} onChange={(event) => setFirmwareConfig({ ...firmwareConfig, dryAdc: Number(event.target.value) })} className="w-full rounded border p-2" /></label>
          <label className="space-y-1 text-xs font-semibold">FC-28 wet ADC value<input type="number" min={0} max={4095} value={firmwareConfig.wetAdc} onChange={(event) => setFirmwareConfig({ ...firmwareConfig, wetAdc: Number(event.target.value) })} className="w-full rounded border p-2" /></label>
        </div>
        <p className="text-xs text-on-surface-variant">Uses this device’s one-time credentials, GPIO 4 / GPIO 34, the selected {firmwareConfig.apiMode === 'LOCAL_DEVELOPMENT' ? 'local HTTP' : 'HTTPS with trusted CA validation'} transport, and the existing 20-second telemetry contract. Do not use the downloaded file on a shared computer.</p>
        <button type="button" onClick={downloadArduino} className="rounded-lg bg-primary px-3 py-2 text-xs font-bold text-on-primary">Generate and download .ino</button>
      </div>}
    </div>}

    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <Reading label="Temperature" value={formatReading(readings, 'AIR_TEMPERATURE')} />
      <Reading label="Relative humidity" value={formatReading(readings, 'RELATIVE_HUMIDITY')} />
      <Reading label="Soil moisture" value={formatReading(readings, 'SOIL_MOISTURE')} />
    </div>

    <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-left text-xs"><thead><tr className="border-b border-outline-variant/40 text-on-surface-variant"><th className="p-2">Component</th><th className="p-2">ESP32 connection</th><th className="p-2">Purpose / status</th></tr></thead>
      <tbody><tr className="border-b border-outline-variant/20"><td className="p-2 font-semibold">DHT11</td><td className="p-2">DATA → GPIO 4 · VCC → 3.3V · GND → GND</td><td className="p-2">Temperature and relative humidity · {status?.sensorHealth?.DHT11 || 'UNKNOWN'}</td></tr>
        <tr><td className="p-2 font-semibold">FC-28 analog output</td><td className="p-2">AO → GPIO 34 · VCC → 3.3V if supported · GND → common GND</td><td className="p-2">Soil moisture · {status?.sensorHealth?.['FC-28'] || 'UNKNOWN'}</td></tr></tbody></table></div>
    <p className="rounded-lg bg-surface-container-low p-3 text-xs text-on-surface-variant">Follow the actual pin labels printed on each module; module layouts differ. Verify the FC-28 AO voltage under all operating conditions and never exceed the ESP32 ADC’s 3.3V safe input. Use suitable voltage conditioning if needed. Calibrate dry and wet ADC values for your sensor; defaults in the package are examples only.</p>

    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-on-surface-variant">
      <span>Device ID: {status?.deviceId || 'None'} · Last data: {status?.lastSeenAt ? new Date(status.lastSeenAt).toLocaleString() : 'Never'} · Sampling: {status?.samplingIntervalSeconds || 20}s</span>
      <div className="flex gap-2"><button type="button" onClick={() => void refresh()} className="rounded-lg border border-outline-variant px-3 py-2 font-semibold">Refresh</button>
        {canManage && status && status.registrationStatus !== 'REGISTERED' && <button type="button" disabled={busy} onClick={() => void rotate()} className="rounded-lg border border-outline-variant px-3 py-2 font-semibold disabled:opacity-50">Provision device</button>}
        {canManage && status?.registrationStatus === 'REGISTERED' && <><button type="button" disabled={busy} onClick={() => void rotate()} className="rounded-lg border border-outline-variant px-3 py-2 font-semibold disabled:opacity-50">Replace device</button><button type="button" disabled={busy} onClick={() => void revoke()} className="rounded-lg border border-error/40 px-3 py-2 font-semibold text-error disabled:opacity-50">Revoke</button></>}</div>
    </div>
  </section>;
};

const Reading: React.FC<{ label: string; value: string }> = ({ label, value }) => <div className="rounded-xl bg-surface-container-low p-3"><span className="block text-[11px] text-on-surface-variant">{label}</span><strong className="mt-1 block text-sm text-on-surface">{value}</strong></div>;
