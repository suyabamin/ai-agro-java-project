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
const API_BASE_URL = (process.env.E2E_API_BASE_URL || 'http://127.0.0.1:8080/api/v1').replace(/\/$/, '');
const AI_BASE_URL = (process.env.E2E_AI_BASE_URL || 'http://127.0.0.1:8000').replace(/\/$/, '');

const HAS_OWNER_ACCOUNT = Boolean(OWNER_EMAIL && OWNER_PASSWORD);
const HAS_FARMER_ACCOUNT = Boolean(FARMER_EMAIL && FARMER_PASSWORD);
const HAS_UNAUTHORIZED_ACCOUNT = Boolean(UNAUTHORIZED_EMAIL && UNAUTHORIZED_PASSWORD && FARM_ID && PRIMARY_FIELD_ID);

async function signInWithRealFirebase(page: Page, email: string, password: string, expectedPathPrefix: string) {
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Sign In to Your Workspace' })).toBeVisible();
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.getByRole('button', { name: /Sign In to AgroAI/i }).click();
  await page.waitForURL((url) => url.pathname.startsWith(expectedPathPrefix), { timeout: 25_000 });
}

function attachRuntimeMonitors(page: Page) {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  const serverErrors: string[] = [];
  const apiRequests: string[] = [];

  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('request', (req) => {
    const url = req.url();
    if (url.includes('/api/v1/')) {
      apiRequests.push(`${req.method()} ${url}`);
    }
  });
  page.on('response', (res) => {
    if (res.status() >= 500) {
      serverErrors.push(`${res.status()} ${res.url()}`);
    }
  });

  return {
    pageErrors,
    consoleErrors,
    serverErrors,
    apiRequests,
    clearRequests: () => {
      apiRequests.length = 0;
    },
  };
}

async function switchToEnglishIfNeeded(page: Page) {
  const langToggle = page.locator('button[aria-label*="Switch to"], button:has-text("English")').first();
  if ((await langToggle.count()) > 0) {
    const label = (await langToggle.innerText()).trim();
    if (label.includes('English')) {
      await langToggle.click();
    }
  }
}

test.describe('Live Field-Scoped Monitoring & On-Demand Overview E2E (Real Running Services, No Mocks)', () => {
  test('live frontend, backend, AI health, field-scoped & overview route guards, and 401 enforcement pass cleanly', async ({
    page,
    request,
  }) => {
    const monitors = attachRuntimeMonitors(page);

    const backendHealth = await request.get(`${API_BASE_URL}/health`);
    expect(backendHealth.status()).toBe(200);

    const aiHealth = await request.get(`${AI_BASE_URL}/health`);
    expect(aiHealth.status()).toBe(200);

    await page.goto('/login');
    await expect(page.getByRole('heading', { name: /Sign In to Your Workspace/i })).toBeVisible();

    const probeField = encodeURIComponent(PRIMARY_FIELD_ID || 'probe-field');
    const protectedRoutes = [
      `/dashboard/fields/${probeField}/overview`,
      `/dashboard/fields/${probeField}/evaluation-history`,
      `/dashboard/fields/${probeField}/field-diagnostics`,
      `/dashboard/fields/${probeField}/field-activity-log`,
      `/farmer/fields/${probeField}/overview`,
      `/farmer/fields/${probeField}/evaluation-history`,
      `/farmer/fields/${probeField}/field-diagnostics`,
      `/farmer/fields/${probeField}/field-activity-log`,
    ];

    for (const route of protectedRoutes) {
      await page.goto(route);
      await expect(page).toHaveURL(/\/login$/);
    }

    const targetFarm = FARM_ID || 'farm-unauth-probe';
    const targetField = PRIMARY_FIELD_ID || 'field-unauth-probe';
    for (const suffix of [
      `/farms/${targetFarm}/fields/${targetField}/uploads`,
      `/farms/${targetFarm}/fields/${targetField}/disease-detections`,
      `/farms/${targetFarm}/fields/${targetField}/agricultural-analyses`,
      `/farms/${targetFarm}/fields/${targetField}/disease-availability`,
      `/farms/${targetFarm}/fields/${targetField}/images`,
      `/farms/${targetFarm}/fields/${targetField}/irrigation-plans`,
      `/farms/${targetFarm}/fields/${targetField}/history`,
    ]) {
      const resp = await request.get(`${API_BASE_URL}${suffix}`);
      expect(resp.status()).toBe(401);
    }

    expect(monitors.pageErrors).toEqual([]);
    expect(monitors.serverErrors).toEqual([]);
    expect(monitors.consoleErrors).toEqual([]);
  });

  test.describe('Authenticated Owner default Field Dashboard & on-demand overview E2E', () => {
    test.skip(
      !HAS_OWNER_ACCOUNT,
      'Owner live E2E requires E2E_OWNER_EMAIL and E2E_OWNER_PASSWORD in process environment.'
    );

    test('Owner default field page hides detailed dashboard until clicking View Field Dashboard; fetchers load on-demand', async ({
      page,
    }) => {
      const monitors = attachRuntimeMonitors(page);
      await signInWithRealFirebase(page, OWNER_EMAIL, OWNER_PASSWORD, '/dashboard');
      await switchToEnglishIfNeeded(page);

      const sidebar = page.locator('aside nav').first();
      await expect(sidebar.getByText('View Field Dashboard')).toHaveCount(0);
      await expect(sidebar.getByText('Evaluation History')).toHaveCount(0);
      await expect(sidebar.getByText(/Field Diagnostics/i)).toHaveCount(0);
      await expect(sidebar.getByText('Field Activity Log')).toHaveCount(0);

      const fieldId = PRIMARY_FIELD_ID;
      expect(fieldId).not.toBe('');
      monitors.clearRequests();
      await page.goto(`/dashboard/fields/${encodeURIComponent(fieldId)}`);

      const actionsBar = page.getByRole('navigation', { name: 'Field monitoring actions' });
      await expect(actionsBar).toBeVisible();

      const overviewBtn = actionsBar.locator(`a[href="/dashboard/fields/${encodeURIComponent(fieldId)}/overview"]`);
      await expect(overviewBtn).toBeVisible();

      // Detailed dashboard sections & fetchers must NOT execute on the default Field Dashboard
      await page.waitForTimeout(700);
      await expect(page.getByText('Upload History for This Field')).toHaveCount(0);
      expect(monitors.apiRequests.some((r) => r.includes('/uploads'))).toBe(false);
      expect(monitors.apiRequests.some((r) => r.includes('/disease-detections'))).toBe(false);
      expect(monitors.apiRequests.some((r) => r.includes('/intelligence'))).toBe(false);
      expect(monitors.apiRequests.some((r) => r.includes('/irrigation-plans'))).toBe(false);
      expect(monitors.apiRequests.some((r) => r.includes('/history'))).toBe(false);

      // Click View Field Dashboard -> opens dedicated overview page and loads detailed fetchers
      monitors.clearRequests();
      await overviewBtn.click();
      await expect(page).toHaveURL(new RegExp(`/dashboard/fields/${encodeURIComponent(fieldId)}/overview$`));
      await expect(page.getByText('Upload History for This Field')).toBeVisible({ timeout: 20_000 });
      await page.waitForTimeout(700);
      expect(monitors.apiRequests.some((r) => r.includes(`/fields/${fieldId}/uploads`))).toBe(true);
      expect(monitors.apiRequests.some((r) => r.includes(`/fields/${fieldId}/disease-detections`))).toBe(true);

      // Refresh works cleanly on /overview
      await page.reload();
      await expect(page.getByText('Upload History for This Field')).toBeVisible({ timeout: 20_000 });

      // Field switching isolation on /overview
      if (SECONDARY_FIELD_ID) {
        monitors.clearRequests();
        await page.locator('#field-history-switcher').selectOption(SECONDARY_FIELD_ID);
        await expect(page).toHaveURL(new RegExp(`/dashboard/fields/${encodeURIComponent(SECONDARY_FIELD_ID)}/overview$`));
        await page.waitForTimeout(700);
        expect(monitors.apiRequests.some((r) => r.includes(`/fields/${SECONDARY_FIELD_ID}/uploads`))).toBe(true);
      }

      // Unauthorized fieldId rejected on /overview
      await page.goto('/dashboard/fields/unauthorized-nonexistent-field/overview');
      await expect(page.getByText('Access Restricted')).toBeVisible();

      expect(monitors.pageErrors).toEqual([]);
      expect(monitors.serverErrors).toEqual([]);
      expect(monitors.consoleErrors).toEqual([]);
    });
  });

  test.describe('Authenticated Farmer default Field Dashboard & on-demand overview E2E', () => {
    test.skip(
      !HAS_FARMER_ACCOUNT,
      'Farmer live E2E requires E2E_FARMER_EMAIL and E2E_FARMER_PASSWORD in process environment.'
    );

    test('Farmer default field page hides detailed dashboard until clicking View Field Dashboard', async ({
      page,
    }) => {
      const monitors = attachRuntimeMonitors(page);
      await signInWithRealFirebase(page, FARMER_EMAIL, FARMER_PASSWORD, '/farmer');
      await switchToEnglishIfNeeded(page);

      const fieldId = PRIMARY_FIELD_ID;
      expect(fieldId).not.toBe('');
      monitors.clearRequests();
      await page.goto(`/farmer/fields/${encodeURIComponent(fieldId)}`);

      const actionsBar = page.getByRole('navigation', { name: 'Field monitoring actions' });
      await expect(actionsBar).toBeVisible();
      const overviewBtn = actionsBar.locator(`a[href="/farmer/fields/${encodeURIComponent(fieldId)}/overview"]`);
      await expect(overviewBtn).toBeVisible();

      await page.waitForTimeout(700);
      await expect(page.getByText('Upload History for This Field')).toHaveCount(0);
      expect(monitors.apiRequests.some((r) => r.includes('/uploads'))).toBe(false);
      expect(monitors.apiRequests.some((r) => r.includes('/disease-detections'))).toBe(false);

      await overviewBtn.click();
      await expect(page).toHaveURL(new RegExp(`/farmer/fields/${encodeURIComponent(fieldId)}/overview$`));
      await expect(page.getByText('Upload History for This Field')).toBeVisible({ timeout: 20_000 });

      await page.reload();
      await expect(page.getByText('Upload History for This Field')).toBeVisible({ timeout: 20_000 });

      expect(monitors.pageErrors).toEqual([]);
      expect(monitors.serverErrors).toEqual([]);
      expect(monitors.consoleErrors).toEqual([]);
    });
  });

  test.describe('Unauthorized outsider authorization verification', () => {
    test.skip(
      !HAS_UNAUTHORIZED_ACCOUNT,
      'Outsider authorization E2E requires E2E_UNAUTHORIZED_EMAIL, E2E_UNAUTHORIZED_PASSWORD, E2E_FARM_ID, and E2E_PRIMARY_FIELD_ID.'
    );

    test('unauthorized account cannot read another field overview dashboard via direct URL', async ({
      page,
    }) => {
      await signInWithRealFirebase(page, UNAUTHORIZED_EMAIL, UNAUTHORIZED_PASSWORD, '/');
      await page.goto(`/farmer/fields/${encodeURIComponent(PRIMARY_FIELD_ID)}/overview`);
      await expect(page.getByText('Access Restricted')).toBeVisible();
    });
  });
});
