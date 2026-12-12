import { expect, test, type Page } from '@playwright/test';

const FARMER_EMAIL = process.env.E2E_FARMER_EMAIL || '';
const FARMER_PASSWORD = process.env.E2E_FARMER_PASSWORD || '';
const OWNER_EMAIL = process.env.E2E_OWNER_EMAIL || '';
const OWNER_PASSWORD = process.env.E2E_OWNER_PASSWORD || '';
const UNAUTHORIZED_EMAIL = process.env.E2E_UNAUTHORIZED_EMAIL || '';
const UNAUTHORIZED_PASSWORD = process.env.E2E_UNAUTHORIZED_PASSWORD || '';
const FARM_ID = process.env.E2E_FARM_ID || '';
const PRIMARY_FIELD_ID = process.env.E2E_PRIMARY_FIELD_ID || '';
const SECONDARY_FIELD_ID = process.env.E2E_SECONDARY_FIELD_ID || '';
const API_BASE_URL = (process.env.E2E_API_BASE_URL || 'http://localhost:8080/api/v1').replace(/\/$/, '');

const HAS_LIVE_ROLE_ACCOUNTS = Boolean(
  FARMER_EMAIL &&
    FARMER_PASSWORD &&
    OWNER_EMAIL &&
    OWNER_PASSWORD &&
    FARM_ID &&
    PRIMARY_FIELD_ID
);

// Minimal valid 1x1 PNG bytes for live upload verification
const TINY_LEAF_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

async function signInWithRealFirebase(page: Page, email: string, password: string, expectedPathPrefix: string) {
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Sign In to Your Workspace' })).toBeVisible();
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.getByRole('button', { name: /Sign In to AgroAI/i }).click();
  await page.waitForURL((url) => url.pathname.startsWith(expectedPathPrefix), { timeout: 25_000 });
}

test.describe('Real Firebase-backed Farmer & Owner Field History E2E (no API mocks)', () => {
  test('unauthenticated users are redirected to /login and rejected with 401 on history APIs', async ({
    page,
    request,
  }) => {
    await page.goto('/farmer/fields/any-field');
    await expect(page).toHaveURL(/\/login$/);

    const farmId = FARM_ID || 'farm-1';
    const fieldId = PRIMARY_FIELD_ID || 'field-1';
    const uploadsRes = await request.get(`${API_BASE_URL}/farms/${farmId}/fields/${fieldId}/uploads`);
    expect(uploadsRes.status()).toBe(401);

    const detectionsRes = await request.get(`${API_BASE_URL}/farms/${farmId}/fields/${fieldId}/disease-detections`);
    expect(detectionsRes.status()).toBe(401);
  });

  test.describe('Authenticated Farmer & Owner live workflows', () => {
    test.skip(
      !HAS_LIVE_ROLE_ACCOUNTS,
      'Live role E2E requires E2E_FARMER_EMAIL, E2E_FARMER_PASSWORD, E2E_OWNER_EMAIL, E2E_OWNER_PASSWORD, E2E_FARM_ID, and E2E_PRIMARY_FIELD_ID.'
    );

    test('Farmer uploads telemetry & disease detection; history, image, research, and bilingual advice persist for Farmer and Owner', async ({
      browser,
    }) => {

    const farmerContext = await browser.newContext();
    const farmerPage = await farmerContext.newPage();

    let createdDetectionHref = '';
    const uniqueLeafName = `e2e-leaf-${Date.now()}.png`;
    const uniqueMoisture = (41 + (Date.now() % 80) / 10).toFixed(1);

    try {
      await signInWithRealFirebase(farmerPage, FARMER_EMAIL, FARMER_PASSWORD, '/farmer');

      // 1. Farmer uploads agricultural field telemetry
      await farmerPage.goto(`/farmer/fields/${encodeURIComponent(PRIMARY_FIELD_ID)}`);
      await expect(farmerPage.getByText('Upload History for This Field')).toBeVisible();

      await farmerPage.locator('#field-n').fill('88');
      await farmerPage.locator('#field-p').fill('41');
      await farmerPage.locator('#field-k').fill('44');
      await farmerPage.locator('#field-temp').fill('25.4');
      await farmerPage.locator('#field-hum').fill('76.0');
      await farmerPage.locator('#field-ph').fill('6.4');
      await farmerPage.locator('#field-rain').fill('120.0');
      await farmerPage.locator('#field-moist').fill(uniqueMoisture);

      await farmerPage.getByRole('button', { name: /Submit Field Telemetry/i }).click();
      await expect(farmerPage.getByRole('status')).toBeVisible({ timeout: 25_000 });

      // Persist across browser refresh
      await farmerPage.reload();
      await expect(farmerPage.getByText('Upload History for This Field')).toBeVisible();
      await expect(farmerPage.getByText(/Soil Telemetry/i).first()).toBeVisible({ timeout: 20_000 });

      // 2. Farmer uploads leaf image & runs disease detection
      const leafFileInput = farmerPage.locator('input[type="file"]').first();
      await leafFileInput.setInputFiles({
        name: uniqueLeafName,
        mimeType: 'image/png',
        buffer: Buffer.from(TINY_LEAF_PNG_BASE64, 'base64'),
      });
      await farmerPage.getByRole('button', { name: /Upload & Analyze/i }).click();

      // Wait for Disease Detection History tab to list the new upload
      await farmerPage.getByRole('tab', { name: /Disease Detection/i }).click();
      await expect(farmerPage.getByText('Disease Detection History for This Field')).toBeVisible();

      const viewLink = farmerPage.locator(`a[href*="/farmer/fields/${encodeURIComponent(PRIMARY_FIELD_ID)}/disease-detections/"]`).first();
      await expect(viewLink).toBeVisible({ timeout: 60_000 });
      createdDetectionHref = (await viewLink.getAttribute('href')) || '';
      expect(createdDetectionHref).not.toBe('');

      // 3. Open Disease Detection Details page & verify image, AI result, research & English/Bangla advice
      await viewLink.click();
      await expect(farmerPage).toHaveURL(/\/disease-detections\//);
      await expect(farmerPage.locator('img').first()).toBeVisible({ timeout: 20_000 });
      await expect(farmerPage.getByText(/Confidence Score/i)).toBeVisible();
      await expect(farmerPage.getByText(/English/i).first()).toBeVisible();
      await expect(farmerPage.getByText(/বাংলা/).first()).toBeVisible();

      // Persist detail view after refresh
      await farmerPage.reload();
      await expect(farmerPage.getByText(/Confidence Score/i)).toBeVisible();
      await expect(farmerPage.getByText(/বাংলা/).first()).toBeVisible();

      // 4. Multi-field switching must not mix records
      if (SECONDARY_FIELD_ID) {
        await farmerPage.goto(`/farmer/fields/${encodeURIComponent(PRIMARY_FIELD_ID)}`);
        const switcher = farmerPage.locator('#field-history-switcher');
        await expect(switcher).toBeVisible();
        await switcher.selectOption(SECONDARY_FIELD_ID);
        await expect(farmerPage).toHaveURL(new RegExp(encodeURIComponent(SECONDARY_FIELD_ID)));
        await expect(farmerPage.locator(`a[href="${createdDetectionHref}"]`)).toHaveCount(0);
      }
    } finally {
      await farmerContext.close();
    }

    // 5. Owner logs into separate context and sees the exact same Farmer records
    const ownerContext = await browser.newContext();
    const ownerPage = await ownerContext.newPage();
    try {
      await signInWithRealFirebase(ownerPage, OWNER_EMAIL, OWNER_PASSWORD, '/dashboard');
      await ownerPage.goto(`/dashboard/fields/${encodeURIComponent(PRIMARY_FIELD_ID)}`);
      await expect(ownerPage.getByText('Upload History for This Field')).toBeVisible();
      await expect(ownerPage.getByText(/Soil Telemetry/i).first()).toBeVisible({ timeout: 20_000 });

      await ownerPage.getByRole('tab', { name: /Disease Detection/i }).click();
      const detectionId = createdDetectionHref.split('/').pop() || '';
      const ownerDetailLink = ownerPage
        .locator(`a[href*="/dashboard/fields/${encodeURIComponent(PRIMARY_FIELD_ID)}/disease-detections/${encodeURIComponent(detectionId)}"]`)
        .first();
      await expect(ownerDetailLink).toBeVisible({ timeout: 25_000 });
      await ownerDetailLink.click();

      await expect(ownerPage.locator('img').first()).toBeVisible({ timeout: 20_000 });
      await expect(ownerPage.getByText(/Confidence Score/i)).toBeVisible();
      await expect(ownerPage.getByText(/বাংলা/).first()).toBeVisible();
    } finally {
      await ownerContext.close();
    }

    // 6. Unauthorized user cannot access another field's history
    if (UNAUTHORIZED_EMAIL && UNAUTHORIZED_PASSWORD) {
      const outsiderContext = await browser.newContext();
      const outsiderPage = await outsiderContext.newPage();
      try {
        await signInWithRealFirebase(outsiderPage, UNAUTHORIZED_EMAIL, UNAUTHORIZED_PASSWORD, '/');
        await outsiderPage.goto(`/farmer/fields/${encodeURIComponent(PRIMARY_FIELD_ID)}`);
        await expect(outsiderPage.getByText('Upload History for This Field')).toHaveCount(0);
      } finally {
        await outsiderContext.close();
      }
    }
    });
  });
});
