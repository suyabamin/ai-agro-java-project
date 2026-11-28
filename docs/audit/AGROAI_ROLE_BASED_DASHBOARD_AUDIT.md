# AgroAI Role-Based Dashboard Audit

**Date:** 2026-11-29
**Scope:** M10 Role-Based Dashboard & Active Notification Fetcher

## 1. Findings Before Fix
1. **`AuthContext.tsx`:** Maintained a client-mutable `perspective` state (`'owner' | 'farmer'`) persisted in `localStorage.getItem('agroai_perspective')` and exposed `setPerspective()`.
2. **`DashboardLayout.tsx`:** Rendered a "Owner View / Farmer View" switcher in both the mobile drawer and desktop header, allowing any authenticated user—including Owners and Farmers—to switch views regardless of backend role.
3. **`ProtectedRoute.tsx` & `App.tsx`:** Only checked `isAuthenticated` without enforcing `requiredRole` on `/dashboard/*` vs `/farmer/*`.
4. **`UserService.java`:** `attachContextualRoles()` populated `FARM_OWNER`, `FARM_MANAGER`, and `GENERAL_USER` from `farm_members`, but did not attach `FARMER` for users registered as farmers or assigned to fields.

## 2. Implemented Remediation
1. **Authoritative Backend Role Resolution (`UserService.java`, `InitializeProfileRequest.java`, `FirestoreUserRepository.java`):**
   - Added optional `rolePreference` (`OWNER` | `FARMER`) on profile initialization, stored in `authorizationMetadata.primaryRole`.
   - `UserService.attachContextualRoles()` attaches `FARMER` when the user is not an owner/manager and either declared `FARMER` on registration or holds active field assignments.
2. **Read-Only Role Derivation (`AuthContext.tsx`):**
   - Removed `setPerspective` and cleared legacy `agroai_perspective` storage.
   - Added `resolveUserRole(user)` deriving `userRole` strictly from `activeRoles` (`FARM_OWNER`/`FARM_MANAGER` -> `owner`, `FARMER` -> `farmer`).
3. **Route Guard Enforcement (`ProtectedRoute.tsx`, `App.tsx`, `LoginPage.tsx`, `RegistrationPage.tsx`, `DashboardPage.tsx`):**
   - Added `requiredRole` prop to `ProtectedRoute` (`/dashboard/*` requires `owner`, `/farmer/*` requires `farmer`).
   - Removed the Owner/Farmer perspective switcher from `DashboardLayout.tsx` and replaced it with a read-only role badge.
   - Updated profile/settings dropdown links to route Farmers to `/farmer/profile`.
