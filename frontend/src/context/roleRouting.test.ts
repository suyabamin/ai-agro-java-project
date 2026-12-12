import { describe, it, expect } from 'vitest';
import { resolveUserRole } from './AuthContext';
import type { UserProfile } from '../types/api';

describe('Role-Based Dashboard Resolution', () => {
  const baseUser: UserProfile = {
    uid: 'user-1',
    email: 'test@agroai.org',
    fullName: 'Test User',
  };

  it('resolves FARM_OWNER and FARM_MANAGER to owner', () => {
    expect(
      resolveUserRole({ ...baseUser, activeRoles: ['FARM_OWNER', 'GENERAL_USER'] })
    ).toBe('owner');
    expect(
      resolveUserRole({ ...baseUser, activeRoles: ['FARM_MANAGER', 'GENERAL_USER'] })
    ).toBe('owner');
  });

  it('resolves FARMER, FIELD_FARMER, and SPECIALIST to farmer', () => {
    expect(
      resolveUserRole({ ...baseUser, activeRoles: ['FARMER', 'GENERAL_USER'] })
    ).toBe('farmer');
    expect(
      resolveUserRole({ ...baseUser, activeRoles: ['SPECIALIST', 'FARMER', 'GENERAL_USER'] })
    ).toBe('farmer');
    expect(
      resolveUserRole({
        ...baseUser,
        activeRoles: ['GENERAL_USER'],
        contextualPermissions: { primaryRole: 'FIELD_FARMER' },
      })
    ).toBe('farmer');
    expect(
      resolveUserRole({
        ...baseUser,
        activeRoles: ['GENERAL_USER'],
        contextualPermissions: { primaryRole: 'SPECIALIST' },
      })
    ).toBe('farmer');
  });

  it('resolves declared OWNER account before first farm creation via authoritative primaryRole', () => {
    expect(
      resolveUserRole({
        ...baseUser,
        activeRoles: ['GENERAL_USER'],
        contextualPermissions: { primaryRole: 'OWNER' },
      })
    ).toBe('owner');
  });

  it('never defaults missing, uninitialized, or invalid roles to owner', () => {
    expect(resolveUserRole({ ...baseUser, activeRoles: ['GENERAL_USER'] })).toBe('farmer');
    expect(
      resolveUserRole({
        ...baseUser,
        activeRoles: ['GENERAL_USER'],
        contextualPermissions: { primaryRole: 'ADMIN' },
      })
    ).toBe('farmer');
    expect(resolveUserRole({ ...baseUser, activeRoles: [] })).toBe('farmer');
    expect(resolveUserRole(null)).toBe('farmer');
  });
});
