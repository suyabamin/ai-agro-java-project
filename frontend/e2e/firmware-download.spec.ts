import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const provisioningApi = '**/api/v1/**';

async function openProvisioningPanel(page: Page) {
  await page.route(provisioningApi, async route => {
    const url = new URL(route.request().url());
    const data = url.pathname.endsWith('/iot-device')
      ? {
          deviceId: 'firmware-test-device', registrationStatus: 'REGISTERED', connectionStatus: 'REGISTERED',
          lastSeenAt: null, samplingIntervalSeconds: 20, sensorHealth: {}, components: [],
        }
      : [];
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data, message: 'fixture' }) });
  });
  await page.goto('/e2e/fixtures/firmware-download.html');
  await expect(page.getByLabel('Firmware connection mode')).toBeVisible();
}

test('selected LOCAL_DEVELOPMENT mode reaches the actual Arduino download', async ({ page }, testInfo) => {
  await openProvisioningPanel(page);
  await page.getByLabel('Firmware connection mode').selectOption('LOCAL_DEVELOPMENT');
  await expect(page.getByText(/Security warning: Local Development sends the device secret/)).toBeVisible();

  await page.getByRole('button', { name: 'Download Arduino Code (.ino)' }).click();
  await page.getByLabel('Wi-Fi network name').fill('TestFarmNet');
  await page.getByLabel('Wi-Fi password').fill('test-wifi-password');
  await expect(page.getByLabel('Local API origin (private address only)')).toHaveValue('http://192.168.0.106:8080');

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Generate and download .ino' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('firmware-test-device.ino');
  const path = testInfo.outputPath(download.suggestedFilename());
  await download.saveAs(path);
  const sketch = await readFile(path, 'utf8');
  expect(sketch).toContain('static const char API_MODE[] = "LOCAL_DEVELOPMENT";');
  expect(sketch).toContain('http://192.168.0.106:8080/api/v1/iot/telemetry');
  expect(sketch).toContain('#include <WiFiClient.h>');
  expect(sketch).not.toContain('ROOT_CA');
});

test('Production mode rejects HTTP and downloads HTTPS only with a trusted Root CA', async ({ page }, testInfo) => {
  await openProvisioningPanel(page);
  await page.getByRole('button', { name: 'Download Arduino Code (.ino)' }).click();
  await page.getByLabel('Wi-Fi network name').fill('TestFarmNet');
  await page.getByLabel('Wi-Fi password').fill('test-wifi-password');

  await page.getByLabel('Production HTTPS API origin').fill('http://192.168.0.106:8080');
  await page.getByLabel('Trusted root CA certificate (PEM)').fill('-----BEGIN CERTIFICATE-----\nAQID\n-----END CERTIFICATE-----');
  await page.getByRole('button', { name: 'Generate and download .ino' }).click();
  await expect(page.getByRole('alert')).toContainText('Production mode requires an HTTPS API origin');

  await page.getByLabel('Production HTTPS API origin').fill('https://api.agroai.example');
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Generate and download .ino' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('firmware-test-device.ino');
  const path = testInfo.outputPath(download.suggestedFilename());
  await download.saveAs(path);
  const sketch = await readFile(path, 'utf8');
  expect(sketch).toContain('static const char API_MODE[] = "PRODUCTION";');
  expect(sketch).toContain('https://api.agroai.example/api/v1/iot/telemetry');
  expect(sketch).toContain('#include <WiFiClientSecure.h>');
  expect(sketch).toContain('tls.setCACert(ROOT_CA);');
  expect(sketch).toContain('AQID');
  expect(sketch).not.toContain('setInsecure');
});
