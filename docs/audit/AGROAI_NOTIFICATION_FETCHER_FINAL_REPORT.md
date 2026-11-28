# AgroAI Role-Based Dashboard & Notification Fetcher — Final Report

**Date:** 2026-11-29
**Status:** CONDITIONALLY ACCEPTED (Automated backend & frontend suites pass; live authenticated browser QA requires user-supplied Firebase credentials for Owner and Farmer accounts).

## 1. Summary of Changes
- **Role-Based Dashboard Isolation:**
  - Owners are routed to `/dashboard/*` and cannot switch to Farmer View.
  - Farmers are routed to `/farmer/dashboard` and cannot access `/dashboard/*` routes.
  - `UserService.attachContextualRoles()` resolves `FARM_OWNER`, `FARM_MANAGER`, and `FARMER` authoritatively from backend state.
- **Active Notification Fetcher:**
  - Real backend API at `/api/v1/users/me/notifications` backed by Firestore `notifications` collection.
  - Event-driven notifications for job application submission, application status transitions, and field assignment creation.
  - Frontend `NotificationBell` + `NotificationPanel` with real unread counts, mark-read, mark-all-read, cursor pagination, and visibility-aware refresh.
- **Firebase Config Prepared (Not Deployed):**
  - `firestore.rules` and `firestore.indexes.json` updated locally; not deployed per project rules.

## 2. Verification Scope
- Frontend unit tests (`vitest`) and production TypeScript/Vite build (`npm run build`).
- Backend unit and MockMvc integration tests (`.\mvnw.cmd test`).
- Authenticated browser QA with live Firebase credentials: **NOT TESTED (AUTH_REQUIRED)**.
