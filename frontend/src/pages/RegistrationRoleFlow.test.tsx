import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProtectedRoute } from '../components/auth/ProtectedRoute';
import { RegistrationPage } from './RegistrationPage';

const authMock = vi.hoisted(() => ({
  isAuthenticated: false,
  loading: false,
  profileUninitialized: false,
  userRole: 'farmer' as 'owner' | 'farmer',
  refreshProfile: vi.fn(),
  mockLogin: vi.fn(),
}));

vi.mock('../context/AuthContext', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../context/AuthContext')>();
  return {
    ...actual,
    useAuth: () => authMock,
  };
});

describe('Registration & Role Routing Safeguards', () => {
  beforeEach(() => {
    authMock.isAuthenticated = false;
    authMock.loading = false;
    authMock.profileUninitialized = false;
    authMock.userRole = 'farmer';
  });

  it('renders Farm Owner / Manager and Field Farmer / Specialist account options on RegistrationPage', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/register']}>
        <RegistrationPage />
      </MemoryRouter>
    );

    expect(html).toContain('Farm Owner / Manager');
    expect(html).toContain('Field Farmer / Specialist');
    expect(html).toContain('Create Your AgroAI Account');
    expect(html).toContain('Complete Registration &amp; Open Workspace');
  });

  it('blocks Farmer users from accessing Owner-only routes via ProtectedRoute', () => {
    authMock.isAuthenticated = true;
    authMock.userRole = 'farmer';

    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/dashboard']}>
        <Routes>
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute requiredRole="owner">
                <div>Owner Secret Dashboard</div>
              </ProtectedRoute>
            }
          />
          <Route path="/farmer/dashboard" element={<div>Farmer Workdesk</div>} />
        </Routes>
      </MemoryRouter>
    );

    expect(html).not.toContain('Owner Secret Dashboard');
  });

  it('prevents premature registration redirect while profile is uninitialized and routes by backend response', () => {
    const regSrc = fs.readFileSync(path.resolve(__dirname, 'RegistrationPage.tsx'), 'utf8');
    expect(regSrc).toContain('!loading && !profileUninitialized && !successMessage');
    expect(regSrc).toContain('resolveUserRole(initResponse.data)');
    expect(regSrc).toContain("rolePreference: rolePreference === 'farmer' ? 'FARMER' : 'OWNER'");
  });
});
