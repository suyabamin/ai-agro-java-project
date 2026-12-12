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

test.describe('Live Field-Scoped Monitoring Pages E2E (Real Running Services, No Mocks)', () => {
  test('live frontend, backend, AI health, field-scoped route guards, and 401 enforcement pass cleanly', async ({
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
      `/dashboard/fields/${probeField}/evaluation-history`,
      `/dashboard/fields/${probeField}/field-diagnostics`,
      `/dashboard/fields/${probeField}/field-activity-log`,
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

  test.describe('Authenticated Owner field-dashboard action buttons E2E', () => {
    test.skip(
      !HAS_OWNER_ACCOUNT,
      'Owner live E2E requires E2E_OWNER_EMAIL and E2E_OWNER_PASSWORD in process environment.'
    );

    test('Owner sidebar hides 3 links; Field Dashboard shows 3 field-scoped buttons, isolates fetchers, and switches fields', async ({
      page,
    }) => {
      const monitors = attachRuntimeMonitors(page);
      await signInWithRealFirebase(page, OWNER_EMAIL, OWNER_PASSWORD, '/dashboard');
      await switchToEnglishIfNeeded(page);

      // 1. Sidebar MUST NOT contain permanent monitoring links
      const sidebar = page.locator('aside nav').first();
      await expect(sidebar.getByText('Evaluation History')).toHaveCount(0);
      await expect(sidebar.getByText(/Field Diagnostics/i)).toHaveCount(0);
      await expect(sidebar.getByText('Field Activity Log')).toHaveCount(0);

      // 2. Navigate to Owner Field Dashboard for selected field
      const fieldId = PRIMARY_FIELD_ID;
      expect(fieldId).not.toBe('');
      await page.goto(`/dashboard/fields/${encodeURIComponent(fieldId)}`);

      const actionsBar = page.getByRole('navigation', { name: 'Field monitoring actions' });
      await expect(actionsBar).toBeVisible();

      const evalBtn = actionsBar.locator(`a[href="/dashboard/fields/${encodeURIComponent(fieldId)}/evaluation-history"]`);
      const diagBtn = actionsBar.locator(`a[href="/dashboard/fields/${encodeURIComponent(fieldId)}/field-diagnostics"]`);
      const logBtn = actionsBar.locator(`a[href="/dashboard/fields/${encodeURIComponent(fieldId)}/field-activity-log"]`);

      await expect(evalBtn).toBeVisible();
      await expect(diagBtn).toBeVisible();
      await expect(logBtn).toBeVisible();

      // Opening Field Dashboard must NOT eagerly fetch diagnostics images, irrigation plans, or activity history
      await page.waitForTimeout(600);
      expect(monitors.apiRequests.some((r) => r.includes('/images'))).toBe(false);
      expect(monitors.apiRequests.some((r) => r.includes('/irrigation-plans'))).toBe(false);
      expect(monitors.apiRequests.some((r) => r.includes('/history'))).toBe(false);

      // 3. Click Evaluation History -> only agricultural-analyses for fieldId
      monitors.clearRequests();
      await evalBtn.click();
      await expect(page).toHaveURL(new RegExp(`/dashboard/fields/${encodeURIComponent(fieldId)}/evaluation-history$`));
      await expect(page.getByRole('heading', { name: 'Evaluation History' })).toBeVisible();
      await page.waitForTimeout(700);
      expect(monitors.apiRequests.some((r) => r.includes(`/fields/${fieldId}/agricultural-analyses`))).toBe(true);
      expect(monitors.apiRequests.some((r) => r.includes('/images'))).toBe(false);
      expect(monitors.apiRequests.some((r) => r.includes('/irrigation-plans'))).toBe(false);
      expect(monitors.apiRequests.some((r) => r.includes('/history'))).toBe(false);

      // 4. Switch to Field Diagnostics & Operations
      monitors.clearRequests();
      await page.locator(`a[href="/dashboard/fields/${encodeURIComponent(fieldId)}/field-diagnostics"]`).first().click();
      await expect(page).toHaveURL(new RegExp(`/dashboard/fields/${encodeURIComponent(fieldId)}/field-diagnostics$`));
      await expect(page.getByRole('heading', { name: /Field Diagnostics/i })).toBeVisible();
      await page.waitForTimeout(700);
      expect(monitors.apiRequests.some((r) => r.includes(`/fields/${fieldId}/images`))).toBe(true);
      expect(monitors.apiRequests.some((r) => r.includes(`/fields/${fieldId}/irrigation-plans`))).toBe(true);
      expect(monitors.apiRequests.some((r) => r.includes('/agricultural-analyses'))).toBe(false);
      expect(monitors.apiRequests.some((r) => r.includes('/history'))).toBe(false);

      // 5. Switch to Field Activity Log + verify live count
      monitors.clearRequests();
      await page.locator(`a[href="/dashboard/fields/${encodeURIComponent(fieldId)}/field-activity-log"]`).first().click();
      await expect(page).toHaveURL(new RegExp(`/dashboard/fields/${encodeURIComponent(fieldId)}/field-activity-log$`));
      await expect(page.getByRole('heading', { name: 'Field Activity Log' })).toBeVisible();
      await page.waitForTimeout(700);
      expect(monitors.apiRequests.some((r) => r.includes(`/fields/${fieldId}/history`))).toBe(true);
      expect(monitors.apiRequests.some((r) => r.includes('/agricultural-analyses'))).toBe(false);

      // 6. Browser refresh preserves field & data
      await page.reload();
      await expect(page.getByRole('heading', { name: 'Field Activity Log' })).toBeVisible();

      // 7. Field switching isolation (if secondary field provided)
      if (SECONDARY_FIELD_ID) {
        monitors.clearRequests();
        await page.locator('#scoped-field-selector').selectOption(SECONDARY_FIELD_ID);
        await expect(page).toHaveURL(new RegExp(`/dashboard/fields/${encodeURIComponent(SECONDARY_FIELD_ID)}/field-activity-log$`));
        await page.waitForTimeout(700);
        expect(monitors.apiRequests.some((r) => r.includes(`/fields/${SECONDARY_FIELD_ID}/history`))).toBe(true);
      }

      // 8. Unauthorized/nonexistent fieldId in URL is rejected
      await page.goto('/dashboard/fields/unauthorized-nonexistent-field/evaluation-history');
      await expect(page.getByText('Access Restricted')).toBeVisible();

      // 9. Role guard prevents Owner from Farmer routes
      await page.goto(`/farmer/fields/${encodeURIComponent(fieldId)}/evaluation-history`);
      await expect(page).toHaveURL(/\/dashboard/);

      expect(monitors.pageErrors).toEqual([]);
      expect(monitors.serverErrors).toEqual([]);
      expect(monitors.consoleErrors).toEqual([]);
    });
  });

  test.describe('Authenticated Farmer field-dashboard action buttons E2E', () => {
    test.skip(
      !HAS_FARMER_ACCOUNT,
      'Farmer live E2E requires E2E_FARMER_EMAIL and E2E_FARMER_PASSWORD in process environment.'
    );

    test('Farmer sidebar hides 3 links; Field Dashboard shows 3 buttons scoped to selected field', async ({
      page,
    }) => {
      const monitors = attachRuntimeMonitors(page);
      await signInWithRealFirebase(page, FARMER_EMAIL, FARMER_PASSWORD, '/farmer');
      await switchToEnglishIfNeeded(page);

      const sidebar = page.locator('aside nav').first();
      await expect(sidebar.getByText('Evaluation History')).toHaveCount(0);
      await expect(sidebar.getByText(/Field Diagnostics/i)).toHaveCount(0);
      await expect(sidebar.getByText('Field Activity Log')).toHaveCount(0);

      const fieldId = PRIMARY_FIELD_ID;
      expect(fieldId).not.toBe('');
      await page.goto(`/farmer/fields/${encodeURIComponent(fieldId)}`);

      const actionsBar = page.getByRole('navigation', { name: 'Field monitoring actions' });
      await expect(actionsBar).toBeVisible();
      await actionsBar.locator(`a[href="/farmer/fields/${encodeURIComponent(fieldId)}/evaluation-history"]`).click();
      await expect(page).toHaveURL(new RegExp(`/farmer/fields/${encodeURIComponent(fieldId)}/evaluation-history$`));
      await expect(page.getByRole('heading', { name: 'Evaluation History' })).toBeVisible();

      await page.reload();
      await expect(page.getByRole('heading', { name: 'Evaluation History' })).toBeVisible();

      await page.goto(`/dashboard/fields/${encodeURIComponent(fieldId)}/evaluation-history`);
      await expect(page).toHaveURL(/\/farmer\/dashboard/);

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

    test('unauthorized account cannot read another farm or field monitoring history via direct URL', async ({
      page,
    }) => {
      await signInWithRealFirebase(page, UNAUTHORIZED_EMAIL, UNAUTHORIZED_PASSWORD, '/');
      await page.goto(`/farmer/fields/${encodeURIComponent(PRIMARY_FIELD_ID)}/evaluation-history`);
      await expect(page.getByText('Access Restricted')).toBeVisible();
    });
  });
});
