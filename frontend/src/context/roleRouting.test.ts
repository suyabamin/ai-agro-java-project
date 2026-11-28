import { describe, it, expect } from 'vitest';
import { resolveUserRole } from './AuthContext';
import type { UserProfile } from '../types/api';

describe('Role-Based Dashboard Resolution', () => {
  const baseUser: UserProfile = {
    uid: 'user-1',
    email: 'test@agroai.org',
    fullName: 'Test User',
  };

  it('resolves FARM_OWNER to owner', () => {
    expect(
      resolveUserRole({ ...baseUser, activeRoles: ['FARM_OWNER', 'GENERAL_USER'] })
    ).toBe('owner');
  });

  it('resolves FARM_MANAGER to owner', () => {
    expect(
      resolveUserRole({ ...baseUser, activeRoles: ['FARM_MANAGER', 'GENERAL_USER'] })
    ).toBe('owner');
  });

  it('resolves FARMER to farmer', () => {
    expect(
      resolveUserRole({ ...baseUser, activeRoles: ['FARMER', 'GENERAL_USER'] })
    ).toBe('farmer');
  });

  it('defaults to owner when no FARMER role is present', () => {
    expect(resolveUserRole({ ...baseUser, activeRoles: ['GENERAL_USER'] })).toBe('owner');
    expect(resolveUserRole(null)).toBe('owner');
  });
});
