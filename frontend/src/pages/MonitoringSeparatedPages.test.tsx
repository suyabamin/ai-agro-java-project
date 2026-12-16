import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '../context/LanguageContext';
import { DashboardLayout } from '../components/layout/DashboardLayout';
import { FieldMonitoringActionsBar } from '../components/monitoring/FieldMonitoringActionsBar';
import { FieldDashboardOverviewPage } from './FieldDashboardOverviewPage';
import { EvaluationHistoryPage } from './EvaluationHistoryPage';
import { FieldDiagnosticsPage } from './FieldDiagnosticsPage';
import { FieldActivityLogPage } from './FieldActivityLogPage';
import {
  clearFieldActivityCountCache,
  getFieldActivityCount,
  setFieldActivityCount,
} from '../hooks/useScopedFieldSelection';

const mockState = vi.hoisted(() => ({
  userRole: 'owner' as 'owner' | 'farmer',
  activeFarm: { farmId: 'farm-1', name: 'Green Valley Farm' },
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: { uid: 'u-1', email: 'owner@agro.ai', displayName: 'Agro User', photoURL: null },
    userRole: mockState.userRole,
    isAuthenticated: true,
    logout: vi.fn(),
  }),
}));

vi.mock('../context/FarmContext', () => ({
  useFarm: () => ({
    activeFarm: mockState.activeFarm,
    farms: [mockState.activeFarm],
    setActiveFarmId: vi.fn(),
  }),
}));

vi.mock('../context/ThemeContext', () => ({
  useTheme: () => ({ theme: 'light', toggleTheme: vi.fn(), setTheme: vi.fn() }),
}));

vi.mock('../hooks/useNotifications', () => ({
  useNotifications: () => ({
    items: [],
    unreadCount: 0,
    loading: false,
    markRead: vi.fn(),
    markAllRead: vi.fn(),
  }),
}));

describe('On-Demand Field Dashboard Overview & Field-Context Actions', () => {
  beforeEach(() => {
    mockState.userRole = 'owner';
    clearFieldActivityCountCache();
  });

  it('keeps View Field Dashboard and monitoring buttons out of Owner and Farmer global sidebars', () => {
    const ownerHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/dashboard']}>
        <LanguageProvider>
          <DashboardLayout />
        </LanguageProvider>
      </MemoryRouter>
    );
    expect(ownerHtml).not.toContain('View Field Dashboard');
    expect(ownerHtml).not.toContain('Evaluation History');
    expect(ownerHtml).not.toContain('Field Diagnostics');
    expect(ownerHtml).not.toContain('Field Activity Log');

    mockState.userRole = 'farmer';
    const farmerHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/farmer/dashboard']}>
        <LanguageProvider>
          <DashboardLayout />
        </LanguageProvider>
      </MemoryRouter>
    );
    expect(farmerHtml).not.toContain('View Field Dashboard');
    expect(farmerHtml).not.toContain('Evaluation History');
    expect(farmerHtml).not.toContain('Field Diagnostics');
    expect(farmerHtml).not.toContain('Field Activity Log');
  });

  it('renders View Field Dashboard and 3 field monitoring buttons with active state and field-isolated badge', () => {
    setFieldActivityCount('farm-1', 'potato-field', { count: 14, hasMore: false });
    setFieldActivityCount('farm-1', 'tomato-field', { count: 3, hasMore: true });

    const potatoOverviewHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/dashboard/fields/potato-field/overview']}>
        <LanguageProvider>
          <FieldMonitoringActionsBar role="owner" fieldId="potato-field" farmId="farm-1" />
        </LanguageProvider>
      </MemoryRouter>
    );

    expect(potatoOverviewHtml).toContain('/dashboard/fields/potato-field/overview');
    expect(potatoOverviewHtml).toContain('View Field Dashboard');
    expect(potatoOverviewHtml).toContain('dashboard');
    expect(potatoOverviewHtml).toContain('/dashboard/fields/potato-field/evaluation-history');
    expect(potatoOverviewHtml).toContain('/dashboard/fields/potato-field/field-diagnostics');
    expect(potatoOverviewHtml).toContain('/dashboard/fields/potato-field/field-activity-log');
    expect(potatoOverviewHtml).toContain('aria-current="page"');
    expect(potatoOverviewHtml).toContain('>14<');
    expect(potatoOverviewHtml).not.toContain('>3+<');
    expect(potatoOverviewHtml).not.toContain('>22<');

    const tomatoHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/farmer/fields/tomato-field']}>
        <LanguageProvider>
          <FieldMonitoringActionsBar role="farmer" fieldId="tomato-field" farmId="farm-1" />
        </LanguageProvider>
      </MemoryRouter>
    );

    expect(tomatoHtml).toContain('/farmer/fields/tomato-field/overview');
    expect(tomatoHtml).toContain('/farmer/fields/tomato-field/evaluation-history');
    expect(tomatoHtml).toContain('/farmer/fields/tomato-field/field-diagnostics');
    expect(tomatoHtml).toContain('/farmer/fields/tomato-field/field-activity-log');
    expect(tomatoHtml).toContain('>3+<');
    expect(tomatoHtml).not.toContain('>14<');
  });

  it('isolates cached activity count strictly per field', () => {
    expect(getFieldActivityCount('farm-1', 'potato-field')).toBeNull();
    setFieldActivityCount('farm-1', 'potato-field', { count: 7, hasMore: false });
    expect(getFieldActivityCount('farm-1', 'potato-field')).toEqual({ count: 7, hasMore: false });
    expect(getFieldActivityCount('farm-1', 'tomato-field')).toBeNull();
  });

  it('renders FieldDashboardOverviewPage and the 3 separated monitoring pages independently', () => {
    const overviewHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/dashboard/fields/field-1/overview']}>
        <LanguageProvider>
          <FieldDashboardOverviewPage />
        </LanguageProvider>
      </MemoryRouter>
    );
    expect(overviewHtml).toContain('Field Dashboard');

    const evalHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/dashboard/fields/field-1/evaluation-history']}>
        <LanguageProvider>
          <EvaluationHistoryPage />
        </LanguageProvider>
      </MemoryRouter>
    );
    expect(evalHtml).toContain('Evaluation History');

    const diagHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/dashboard/fields/field-1/field-diagnostics']}>
        <LanguageProvider>
          <FieldDiagnosticsPage />
        </LanguageProvider>
      </MemoryRouter>
    );
    expect(diagHtml).toContain('Field Diagnostics &amp; Operations');

    const logHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/dashboard/fields/field-1/field-activity-log']}>
        <LanguageProvider>
          <FieldActivityLogPage />
        </LanguageProvider>
      </MemoryRouter>
    );
    expect(logHtml).toContain('Field Activity Log');
  });

  it('moves detailed dashboard components out of default FieldDetailsPage and FarmerFieldDetailsPage into FieldDashboardOverviewPage', () => {
    const fieldDetailsSrc = fs.readFileSync(path.resolve(__dirname, 'FieldDetailsPage.tsx'), 'utf8');
    const farmerDetailsSrc = fs.readFileSync(path.resolve(__dirname, 'FarmerFieldDetailsPage.tsx'), 'utf8');
    const overviewSrc = fs.readFileSync(path.resolve(__dirname, 'FieldDashboardOverviewPage.tsx'), 'utf8');

    // Default Field Dashboards stay lightweight and keep Switch Field + top actions bar
    expect(fieldDetailsSrc).toContain('FieldMonitoringActionsBar');
    expect(fieldDetailsSrc).toContain('FieldDemoTelemetryPanel');
    expect(fieldDetailsSrc).toContain('FIELD TELEMETRY MATRIX (8 IN-SITU MEASUREMENTS; PERSISTED DATA ONLY)');
    expect(fieldDetailsSrc).toContain('monitoringService.telemetry(activeFarm.farmId, fieldId)');
    expect(fieldDetailsSrc).toContain('extractTelemetry8Parameters(telemetryReadings)');
    expect(fieldDetailsSrc).toContain('default-field-switcher');
    expect(fieldDetailsSrc).not.toContain('FieldHistoryDashboard');
    expect(fieldDetailsSrc).not.toContain('FieldHistoryTabs');
    expect(fieldDetailsSrc).not.toContain('UnifiedFieldIntelligencePanel');

    expect(farmerDetailsSrc).toContain('FieldMonitoringActionsBar');
    expect(farmerDetailsSrc).toContain('default-field-switcher');
    expect(farmerDetailsSrc).not.toContain('FieldHistoryDashboard');
    expect(farmerDetailsSrc).not.toContain('FieldHistoryTabs');
    expect(farmerDetailsSrc).not.toContain('UnifiedFieldIntelligencePanel');

    // On-demand overview page owns all detailed dashboard panels keyed per fieldId
    expect(overviewSrc).toContain('FieldHistoryDashboard');
    expect(overviewSrc).toContain('FieldDemoTelemetryPanel');
    expect(overviewSrc).toContain('UnifiedFieldIntelligencePanel');
    expect(overviewSrc).toContain('FieldHistoryTabs');
    expect(overviewSrc).toContain('key={`history-dash-${selectedField.fieldId}`}');

    const appSrc = fs.readFileSync(path.resolve(__dirname, '../App.tsx'), 'utf8');
    expect(appSrc).toContain('path="fields/:fieldId/overview"');
    expect(appSrc).toContain('path="fields/:fieldId/evaluation-history"');
    expect(appSrc).toContain('path="fields/:fieldId/field-diagnostics"');
    expect(appSrc).toContain('path="fields/:fieldId/field-activity-log"');
  });
});
