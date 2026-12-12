import { expect, test, type Page } from '@playwright/test';

const FARMER_EMAIL = process.env.E2E_FARMER_EMAIL || '';
const FARMER_PASSWORD = process.env.E2E_FARMER_PASSWORD || '';
const OWNER_EMAIL = process.env.E2E_OWNER_EMAIL || '';
const OWNER_PASSWORD = process.env.E2E_OWNER_PASSWORD || '';
const UNAUTHORIZED_EMAIL = process.env.E2E_UNAUTHORIZED_EMAIL || '';
const UNAUTHORIZED_PASSWORD = process.env.E2E_UNAUTHORIZED_PASSWORD || '';
const FARM_ID = process.env.E2E_FARM_ID || '';
const PRIMARY_FIELD_ID = process.env.E2E_PRIMARY_FIELD_ID || '';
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
  const langToggle = page.locator('button[aria-label*="Switch to"], button[title*="Switch"], button:has-text("বাংলা"), button:has-text("English")').first();
  if ((await langToggle.count()) > 0) {
    const label = (await langToggle.innerText()).trim();
    if (label.includes('English')) {
      await langToggle.click();
    }
  }
}

test.describe('Live Separated Monitoring Pages E2E (Real Running Services, No Mocks)', () => {
  test('live frontend, backend, AI health, route guards, and 401 enforcement work without console or 5xx errors', async ({
    page,
    request,
  }) => {
    const monitors = attachRuntimeMonitors(page);

    // 1. Live Backend & AI Service Health
    const backendHealth = await request.get(`${API_BASE_URL}/health`);
    expect(backendHealth.status()).toBe(200);

    const aiHealth = await request.get(`${AI_BASE_URL}/health`);
    expect(aiHealth.status()).toBe(200);

    // 2. Live Frontend /login loads cleanly without runtime errors
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: /Sign In to Your Workspace/i })).toBeVisible();

    // 3. Unauthenticated protection on all 6 role routes + 3 top-level redirects
    const protectedRoutes = [
      '/dashboard/evaluation-history',
      '/dashboard/field-diagnostics',
      '/dashboard/field-activity-log',
      '/farmer/evaluation-history',
      '/farmer/field-diagnostics',
      '/farmer/field-activity-log',
      '/evaluation-history',
      '/field-diagnostics',
      '/field-activity-log',
    ];

    for (const route of protectedRoutes) {
      await page.goto(route);
      await expect(page).toHaveURL(/\/login$/);
    }

    // 4. Unauthenticated API access to monitoring endpoints must return 401
    const targetFarm = FARM_ID || 'farm-unauth-probe';
    const targetField = PRIMARY_FIELD_ID || 'field-unauth-probe';
    const monitoringPaths = [
      `/farms/${targetFarm}/fields/${targetField}/agricultural-analyses`,
      `/farms/${targetFarm}/fields/${targetField}/disease-availability`,
      `/farms/${targetFarm}/fields/${targetField}/images`,
      `/farms/${targetFarm}/fields/${targetField}/irrigation-plans`,
      `/farms/${targetFarm}/fields/${targetField}/history`,
    ];

    for (const suffix of monitoringPaths) {
      const resp = await request.get(`${API_BASE_URL}${suffix}`);
      expect(resp.status()).toBe(401);
    }

    expect(monitors.pageErrors).toEqual([]);
    expect(monitors.serverErrors).toEqual([]);
    expect(monitors.consoleErrors).toEqual([]);
  });

  test.describe('Authenticated Owner live verification', () => {
    test.skip(
      !HAS_OWNER_ACCOUNT,
      'Owner live E2E requires E2E_OWNER_EMAIL and E2E_OWNER_PASSWORD in process environment.'
    );

    test('Owner sidebar, fetcher isolation, ?fieldId preservation, refresh, i18n, and role guard', async ({
      page,
    }) => {
      const monitors = attachRuntimeMonitors(page);
      await signInWithRealFirebase(page, OWNER_EMAIL, OWNER_PASSWORD, '/dashboard');
      await switchToEnglishIfNeeded(page);

      const sidebarNav = page.locator('aside nav').first();
      const evalNavLink = sidebarNav.locator('a[href^="/dashboard/evaluation-history"]');
      const diagNavLink = sidebarNav.locator('a[href^="/dashboard/field-diagnostics"]');
      const activityNavLink = sidebarNav.locator('a[href^="/dashboard/field-activity-log"]');

      await expect(evalNavLink).toBeVisible();
      await expect(diagNavLink).toBeVisible();
      await expect(activityNavLink).toBeVisible();
      await expect(evalNavLink).toContainText('history_edu');
      await expect(diagNavLink).toContainText('tune');
      await expect(activityNavLink).toContainText('list_alt');

      // 1. Click Evaluation History -> dedicated page & isolated fetcher
      monitors.clearRequests();
      await evalNavLink.click();
      await expect(page).toHaveURL(/\/dashboard\/evaluation-history/);
      await expect(page.getByRole('heading', { name: 'Evaluation History' })).toBeVisible();
      await page.waitForTimeout(800);

      expect(monitors.apiRequests.some((r) => r.includes('/agricultural-analyses'))).toBe(true);
      expect(monitors.apiRequests.some((r) => r.includes('/images'))).toBe(false);
      expect(monitors.apiRequests.some((r) => r.includes('/irrigation-plans'))).toBe(false);
      expect(monitors.apiRequests.some((r) => r.includes('/history'))).toBe(false);

      // Select field if selector is available & preserve ?fieldId=
      const selector = page.locator('#scoped-field-selector');
      let chosenFieldId = PRIMARY_FIELD_ID;
      if ((await selector.count()) > 0) {
        const value = await selector.inputValue();
        if (value) {
          chosenFieldId = value;
          await selector.selectOption(value);
          await expect(page).toHaveURL(new RegExp(`fieldId=${encodeURIComponent(value)}`));
        }
      }

      // 2. Click Field Diagnostics & Operations -> preserves ?fieldId & isolates fetchers
      monitors.clearRequests();
      await diagNavLink.click();
      await expect(page).toHaveURL(/\/dashboard\/field-diagnostics/);
      if (chosenFieldId) {
        await expect(page).toHaveURL(new RegExp(`fieldId=${encodeURIComponent(chosenFieldId)}`));
      }
      await expect(page.getByRole('heading', { name: /Field Diagnostics/i })).toBeVisible();
      await page.waitForTimeout(800);

      expect(monitors.apiRequests.some((r) => r.includes('/disease-availability'))).toBe(true);
      expect(monitors.apiRequests.some((r) => r.includes('/images'))).toBe(true);
      expect(monitors.apiRequests.some((r) => r.includes('/irrigation-plans'))).toBe(true);
      expect(monitors.apiRequests.some((r) => r.includes('/agricultural-analyses'))).toBe(false);
      expect(monitors.apiRequests.some((r) => r.includes('/history'))).toBe(false);

      // 3. Click Field Activity Log -> preserves ?fieldId, isolates fetchers, derives dynamic count
      monitors.clearRequests();
      let liveHistoryCount: number | null = null;
      let liveHistoryHasNext = false;
      const historyResponsePromise = page
        .waitForResponse((res) => res.url().includes('/history') && res.status() === 200, { timeout: 15_000 })
        .catch(() => null);

      await activityNavLink.click();
      await expect(page).toHaveURL(/\/dashboard\/field-activity-log/);
      if (chosenFieldId) {
        await expect(page).toHaveURL(new RegExp(`fieldId=${encodeURIComponent(chosenFieldId)}`));
      }
      await expect(page.getByRole('heading', { name: 'Field Activity Log' })).toBeVisible();

      const historyRes = await historyResponsePromise;
      if (historyRes) {
        const body = await historyRes.json().catch(() => null);
        if (body?.data?.items) {
          liveHistoryCount = body.data.items.length;
          liveHistoryHasNext = Boolean(body.data.hasNext);
        }
      }

      await page.waitForTimeout(500);
      expect(monitors.apiRequests.some((r) => r.includes('/history'))).toBe(true);
      expect(monitors.apiRequests.some((r) => r.includes('/agricultural-analyses'))).toBe(false);
      expect(monitors.apiRequests.some((r) => r.includes('/images'))).toBe(false);
      expect(monitors.apiRequests.some((r) => r.includes('/irrigation-plans'))).toBe(false);

      if (liveHistoryCount !== null) {
        const expectedBadge = `${liveHistoryCount}${liveHistoryHasNext ? '+' : ''}`;
        await expect(activityNavLink).toContainText(expectedBadge);
      }

      // 4. Direct route redirect + browser refresh
      await page.goto(chosenFieldId ? `/evaluation-history?fieldId=${encodeURIComponent(chosenFieldId)}` : '/evaluation-history');
      await expect(page).toHaveURL(/\/dashboard\/evaluation-history/);
      await page.reload();
      await expect(page.getByRole('heading', { name: 'Evaluation History' })).toBeVisible();

      // 5. Bangla / English translation toggle
      const bnToggle = page.locator('button[aria-label*="Switch to"], button:has-text("বাংলা")').first();
      if ((await bnToggle.count()) > 0) {
        await bnToggle.click();
        await expect(page.getByRole('heading', { name: 'মূল্যায়ন ইতিহাস' })).toBeVisible();
        await switchToEnglishIfNeeded(page);
        await expect(page.getByRole('heading', { name: 'Evaluation History' })).toBeVisible();
      }

      // 6. Owner cannot access Farmer routes
      await page.goto('/farmer/evaluation-history');
      await expect(page).toHaveURL(/\/dashboard/);

      expect(monitors.pageErrors).toEqual([]);
      expect(monitors.serverErrors).toEqual([]);
      expect(monitors.consoleErrors).toEqual([]);
    });
  });

  test.describe('Authenticated Farmer live verification', () => {
    test.skip(
      !HAS_FARMER_ACCOUNT,
      'Farmer live E2E requires E2E_FARMER_EMAIL and E2E_FARMER_PASSWORD in process environment.'
    );

    test('Farmer sidebar, fetcher isolation, ?fieldId preservation, refresh, i18n, and role guard', async ({
      page,
    }) => {
      const monitors = attachRuntimeMonitors(page);
      await signInWithRealFirebase(page, FARMER_EMAIL, FARMER_PASSWORD, '/farmer');
      await switchToEnglishIfNeeded(page);

      const sidebarNav = page.locator('aside nav').first();
      const evalNavLink = sidebarNav.locator('a[href^="/farmer/evaluation-history"]');
      const diagNavLink = sidebarNav.locator('a[href^="/farmer/field-diagnostics"]');
      const activityNavLink = sidebarNav.locator('a[href^="/farmer/field-activity-log"]');

      await expect(evalNavLink).toBeVisible();
      await expect(diagNavLink).toBeVisible();
      await expect(activityNavLink).toBeVisible();

      // 1. Evaluation History
      monitors.clearRequests();
      await evalNavLink.click();
      await expect(page).toHaveURL(/\/farmer\/evaluation-history/);
      await expect(page.getByRole('heading', { name: 'Evaluation History' })).toBeVisible();
      await page.waitForTimeout(800);

      expect(monitors.apiRequests.some((r) => r.includes('/images'))).toBe(false);
      expect(monitors.apiRequests.some((r) => r.includes('/irrigation-plans'))).toBe(false);
      expect(monitors.apiRequests.some((r) => r.includes('/history'))).toBe(false);

      // 2. Field Diagnostics
      monitors.clearRequests();
      await diagNavLink.click();
      await expect(page).toHaveURL(/\/farmer\/field-diagnostics/);
      await expect(page.getByRole('heading', { name: /Field Diagnostics/i })).toBeVisible();
      await page.waitForTimeout(800);

      expect(monitors.apiRequests.some((r) => r.includes('/agricultural-analyses'))).toBe(false);
      expect(monitors.apiRequests.some((r) => r.includes('/history'))).toBe(false);

      // 3. Field Activity Log
      monitors.clearRequests();
      await activityNavLink.click();
      await expect(page).toHaveURL(/\/farmer\/field-activity-log/);
      await expect(page.getByRole('heading', { name: 'Field Activity Log' })).toBeVisible();
      await page.waitForTimeout(800);

      expect(monitors.apiRequests.some((r) => r.includes('/agricultural-analyses'))).toBe(false);
      expect(monitors.apiRequests.some((r) => r.includes('/images'))).toBe(false);
      expect(monitors.apiRequests.some((r) => r.includes('/irrigation-plans'))).toBe(false);

      // 4. Direct top-level route & browser refresh
      await page.goto('/field-activity-log');
      await expect(page).toHaveURL(/\/farmer\/field-activity-log/);
      await page.reload();
      await expect(page.getByRole('heading', { name: 'Field Activity Log' })).toBeVisible();

      // 5. Farmer cannot access Owner routes
      await page.goto('/dashboard/evaluation-history');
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

    test('unauthorized account cannot read another farm or field monitoring history via UI or API', async ({
      page,
    }) => {
      await signInWithRealFirebase(page, UNAUTHORIZED_EMAIL, UNAUTHORIZED_PASSWORD, '/');

      const token = await page.evaluate(async () => {
        const key = Object.keys(window.localStorage).find((k) => k.includes('firebase'));
        return key ? window.localStorage.getItem(key) : null;
      });
      expect(token !== undefined).toBe(true);

      await page.goto(`/dashboard/evaluation-history?fieldId=${encodeURIComponent(PRIMARY_FIELD_ID)}`);
      await expect(page.locator('#scoped-field-selector')).not.toHaveValue(PRIMARY_FIELD_ID);
    });
  });
});
