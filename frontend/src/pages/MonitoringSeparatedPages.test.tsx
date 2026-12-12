import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '../context/LanguageContext';
import { DashboardLayout } from '../components/layout/DashboardLayout';
import { FieldMonitoringActionsBar } from '../components/monitoring/FieldMonitoringActionsBar';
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

describe('Field-Context Monitoring Navigation (Action Bar, Sidebar Removal, Field Isolation)', () => {
  beforeEach(() => {
    mockState.userRole = 'owner';
    clearFieldActivityCountCache();
  });

  it('removes Evaluation History, Field Diagnostics, and Field Activity Log from Owner and Farmer global sidebars', () => {
    const ownerHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/dashboard']}>
        <LanguageProvider>
          <DashboardLayout />
        </LanguageProvider>
      </MemoryRouter>
    );
    expect(ownerHtml).not.toContain('Evaluation History');
    expect(ownerHtml).not.toContain('Field Diagnostics');
    expect(ownerHtml).not.toContain('Field Activity Log');
    expect(ownerHtml).toContain('/dashboard/fields');

    mockState.userRole = 'farmer';
    const farmerHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/farmer/dashboard']}>
        <LanguageProvider>
          <DashboardLayout />
        </LanguageProvider>
      </MemoryRouter>
    );
    expect(farmerHtml).not.toContain('Evaluation History');
    expect(farmerHtml).not.toContain('Field Diagnostics');
    expect(farmerHtml).not.toContain('Field Activity Log');
    expect(farmerHtml).toContain('/farmer/fields');
  });

  it('renders 3 field-scoped action buttons with active state and field-isolated count badge', () => {
    setFieldActivityCount('farm-1', 'potato-field', { count: 14, hasMore: false });
    setFieldActivityCount('farm-1', 'tomato-field', { count: 3, hasMore: true });

    const potatoHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/dashboard/fields/potato-field/evaluation-history']}>
        <LanguageProvider>
          <FieldMonitoringActionsBar role="owner" fieldId="potato-field" farmId="farm-1" />
        </LanguageProvider>
      </MemoryRouter>
    );

    expect(potatoHtml).toContain('/dashboard/fields/potato-field/evaluation-history');
    expect(potatoHtml).toContain('/dashboard/fields/potato-field/field-diagnostics');
    expect(potatoHtml).toContain('/dashboard/fields/potato-field/field-activity-log');
    expect(potatoHtml).toContain('aria-current="page"');
    expect(potatoHtml).toContain('history_edu');
    expect(potatoHtml).toContain('tune');
    expect(potatoHtml).toContain('list_alt');
    expect(potatoHtml).toContain('>14<');
    expect(potatoHtml).not.toContain('>3+<');
    expect(potatoHtml).not.toContain('>22<');

    const tomatoHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/farmer/fields/tomato-field']}>
        <LanguageProvider>
          <FieldMonitoringActionsBar role="farmer" fieldId="tomato-field" farmId="farm-1" />
        </LanguageProvider>
      </MemoryRouter>
    );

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

  it('renders dedicated monitoring pages independently', () => {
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

  it('enforces field-scoped routes, clears stale state, and places action bar at top of both Field Dashboards', () => {
    const fieldDetailsSrc = fs.readFileSync(path.resolve(__dirname, 'FieldDetailsPage.tsx'), 'utf8');
    const farmerDetailsSrc = fs.readFileSync(path.resolve(__dirname, 'FarmerFieldDetailsPage.tsx'), 'utf8');
    expect(fieldDetailsSrc).toContain('FieldMonitoringActionsBar');
    expect(fieldDetailsSrc).not.toContain('/dashboard/evaluation-history');
    expect(farmerDetailsSrc).toContain('FieldMonitoringActionsBar');

    const hookSrc = fs.readFileSync(path.resolve(__dirname, '../hooks/useScopedFieldSelection.ts'), 'utf8');
    expect(hookSrc).toContain('useParams');
    expect(hookSrc).toContain('accessDenied');
    expect(hookSrc).not.toContain('fields[0]');

    const evalSrc = fs.readFileSync(path.resolve(__dirname, 'EvaluationHistoryPage.tsx'), 'utf8');
    expect(evalSrc).toContain('setRecords([])');
    expect(evalSrc).toContain('listAgriculturalAnalyses');
    expect(evalSrc).not.toContain('irrigationPlans');

    const diagSrc = fs.readFileSync(path.resolve(__dirname, 'FieldDiagnosticsPage.tsx'), 'utf8');
    expect(diagSrc).toContain('setImagesList([])');
    expect(diagSrc).toContain('setIrrigationPlans([])');
    expect(diagSrc).not.toContain('listAgriculturalAnalyses');

    const logSrc = fs.readFileSync(path.resolve(__dirname, 'FieldActivityLogPage.tsx'), 'utf8');
    expect(logSrc).toContain('setEvents([])');
    expect(logSrc).toContain('monitoringService.history');

    const appSrc = fs.readFileSync(path.resolve(__dirname, '../App.tsx'), 'utf8');
    expect(appSrc).toContain('path="fields/:fieldId/evaluation-history"');
    expect(appSrc).toContain('path="fields/:fieldId/field-diagnostics"');
    expect(appSrc).toContain('path="fields/:fieldId/field-activity-log"');
    expect(appSrc).not.toContain('path="/evaluation-history"');
    expect(appSrc).not.toContain('path="evaluation-history"');
  });
});
