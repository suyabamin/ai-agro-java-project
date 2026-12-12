import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '../context/LanguageContext';
import { DashboardLayout } from '../components/layout/DashboardLayout';
import { EvaluationHistoryPage } from './EvaluationHistoryPage';
import { FieldDiagnosticsPage } from './FieldDiagnosticsPage';
import { FieldActivityLogPage } from './FieldActivityLogPage';
import {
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

describe('Separated Monitoring Features (Pages, Sidebar, Routes & Count Badge)', () => {
  beforeEach(() => {
    mockState.userRole = 'owner';
  });

  it('derives Field Activity Log count dynamically instead of hardcoding 22', () => {
    expect(getFieldActivityCount('farm-dyn', 'field-dyn')).toBeNull();
    setFieldActivityCount('farm-dyn', 'field-dyn', { count: 7, hasMore: false });
    expect(getFieldActivityCount('farm-dyn', 'field-dyn')).toEqual({ count: 7, hasMore: false });
    expect(getFieldActivityCount(null, 'field-dyn')).toEqual({ count: 7, hasMore: false });

    setFieldActivityCount('farm-dyn', 'field-dyn', { count: 25, hasMore: true });
    expect(getFieldActivityCount('farm-dyn', 'field-dyn')).toEqual({ count: 25, hasMore: true });
  });

  it('renders 3 separate sidebar buttons with exact icons and real badge for Owner', () => {
    setFieldActivityCount('farm-1', 'field-9', { count: 14, hasMore: false });
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/dashboard/field-activity-log?fieldId=field-9']}>
        <LanguageProvider>
          <DashboardLayout />
        </LanguageProvider>
      </MemoryRouter>
    );

    expect(html).toContain('Evaluation History');
    expect(html).toContain('history_edu');
    expect(html).toContain('/dashboard/evaluation-history?fieldId=field-9');

    expect(html).toContain('Field Diagnostics &amp; Operations');
    expect(html).toContain('tune');
    expect(html).toContain('/dashboard/field-diagnostics?fieldId=field-9');

    expect(html).toContain('Field Activity Log');
    expect(html).toContain('list_alt');
    expect(html).toContain('/dashboard/field-activity-log?fieldId=field-9');
    expect(html).toContain('>14<');
    expect(html).not.toContain('>22<');
  });

  it('renders 3 separate sidebar buttons for Farmer without hardcoded 22 badge', () => {
    mockState.userRole = 'farmer';
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/farmer/evaluation-history']}>
        <LanguageProvider>
          <DashboardLayout />
        </LanguageProvider>
      </MemoryRouter>
    );

    expect(html).toContain('/farmer/evaluation-history');
    expect(html).toContain('/farmer/field-diagnostics');
    expect(html).toContain('/farmer/field-activity-log');
    expect(html).toContain('history_edu');
    expect(html).toContain('tune');
    expect(html).toContain('list_alt');
    expect(html).not.toContain('>22<');
  });

  it('renders EvaluationHistoryPage, FieldDiagnosticsPage, and FieldActivityLogPage independently', () => {
    const evalHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/dashboard/evaluation-history']}>
        <LanguageProvider>
          <EvaluationHistoryPage />
        </LanguageProvider>
      </MemoryRouter>
    );
    expect(evalHtml).toContain('Evaluation History');
    expect(evalHtml).toContain('history_edu');

    const diagHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/dashboard/field-diagnostics']}>
        <LanguageProvider>
          <FieldDiagnosticsPage />
        </LanguageProvider>
      </MemoryRouter>
    );
    expect(diagHtml).toContain('Field Diagnostics &amp; Operations');
    expect(diagHtml).toContain('tune');

    const logHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/dashboard/field-activity-log']}>
        <LanguageProvider>
          <FieldActivityLogPage />
        </LanguageProvider>
      </MemoryRouter>
    );
    expect(logHtml).toContain('Field Activity Log');
    expect(logHtml).toContain('list_alt');
  });

  it('keeps each dedicated page isolated to its own monitoringService APIs and preserves FieldDetailsPage links', () => {
    const evalSrc = fs.readFileSync(path.resolve(__dirname, 'EvaluationHistoryPage.tsx'), 'utf8');
    expect(evalSrc).toContain('listAgriculturalAnalyses');
    expect(evalSrc).not.toContain('irrigationPlans');
    expect(evalSrc).not.toContain('monitoringService.history');

    const diagSrc = fs.readFileSync(path.resolve(__dirname, 'FieldDiagnosticsPage.tsx'), 'utf8');
    expect(diagSrc).toContain('diseaseAvailability');
    expect(diagSrc).toContain('listImages');
    expect(diagSrc).toContain('irrigationPlans');
    expect(diagSrc).not.toContain('listAgriculturalAnalyses');
    expect(diagSrc).not.toContain('monitoringService.history');

    const logSrc = fs.readFileSync(path.resolve(__dirname, 'FieldActivityLogPage.tsx'), 'utf8');
    expect(logSrc).toContain('monitoringService.history');
    expect(logSrc).not.toContain('listAgriculturalAnalyses');
    expect(logSrc).not.toContain('irrigationPlans');

    const fieldDetailsSrc = fs.readFileSync(path.resolve(__dirname, 'FieldDetailsPage.tsx'), 'utf8');
    expect(fieldDetailsSrc).not.toContain('setActiveTab');
    expect(fieldDetailsSrc).toContain('/dashboard/evaluation-history');
    expect(fieldDetailsSrc).toContain('/dashboard/field-diagnostics');
    expect(fieldDetailsSrc).toContain('/dashboard/field-activity-log');

    const appSrc = fs.readFileSync(path.resolve(__dirname, '../App.tsx'), 'utf8');
    expect(appSrc).toContain('path="/evaluation-history"');
    expect(appSrc).toContain('path="/field-diagnostics"');
    expect(appSrc).toContain('path="/field-activity-log"');
    expect(appSrc).toContain('path="evaluation-history"');
    expect(appSrc).toContain('path="field-diagnostics"');
    expect(appSrc).toContain('path="field-activity-log"');
  });
});
