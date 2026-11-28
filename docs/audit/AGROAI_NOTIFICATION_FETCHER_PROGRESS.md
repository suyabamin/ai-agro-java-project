# AgroAI Role-Based Dashboard & Notification Fetcher — Progress Log

- **M1 Audit:** Audited `AuthContext.tsx`, `ProtectedRoute.tsx`, `DashboardLayout.tsx`, `App.tsx`, `LoginPage.tsx`, `RegistrationPage.tsx`, `UserService.java`, `JobApplicationService.java`, `FieldAssignmentService.java`, `firestore.rules`, and `firestore.indexes.json`.
- **M2 Role-Based Routing:** Removed `setPerspective` switcher, derived `userRole` from `activeRoles`, added `requiredRole` guards on `/dashboard/*` and `/farmer/*`, and updated `UserService.attachContextualRoles` to resolve `FARMER` role.
- **M3 Notification Backend:** Created `Notification`, `NotificationResponseDTO`, `UnreadCountDTO`, `NotificationRepository`, `FirestoreNotificationRepository`, `NotificationService`, and `NotificationController`; wired best-effort dispatch into `JobApplicationService` and `FieldAssignmentService`.
- **M4 Notification Frontend:** Created `notificationService.ts`, `useNotifications.ts`, `NotificationBell.tsx`, `NotificationPanel.tsx`, and integrated into `DashboardLayout.tsx`.
- **M5 Verification:** Added backend unit/integration tests and frontend unit tests.
- **M8 Implementation (Local):** Implemented indexed notification queries behind `agroai.notifications.indexed-queries.enabled`, transactional outbox (`notification_outbox`, lease fencing, backoff, `DEAD_LETTER`), atomic event producer integration, and 8 new repository/outbox tests (321/321 backend, 136/136 frontend).
