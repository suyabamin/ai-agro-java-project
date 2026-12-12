import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env.E2E_BASE_URL || 'http://localhost:5173';

/**
 * Live Firebase-backed E2E configuration (NO page.route() API mocks).
 * Targets an already-running frontend + backend + AI service + agroai-dev Firebase instance.
 */
export default defineConfig({
  testDir: './e2e',
  testMatch: ['field-history-live.spec.ts', 'separated-monitoring-live.spec.ts'],
  outputDir: './test-results-live',
  fullyParallel: false,
  reporter: 'list',
  preserveOutput: 'always',
  timeout: 150_000,
  expect: { timeout: 15_000 },
  use: {
    ...devices['Desktop Chrome'],
    channel: process.env.PW_CHANNEL || 'chrome',
    baseURL,
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
});
