# Initial Architecture Audit — XPLOITX 2027 Operations Dashboard

> **Repository:** `xploitx-2027` (`v3.0.0`)
> **Reporting Timezone:** `Asia/Kolkata` (`IST`, UTC+05:30)
> **Audit Date:** 2026-12-07

---

## 1. Existing Stack & Architecture Overview

| Layer | Technology / Pattern | Key Files |
|---|---|---|
| **Runtime & Server** | Node.js + Express `5.2.1` | `backend/server.js`, `backend/src/app.js`, `api/index.js` |
| **Database (Dual-Adapter)** | MongoDB (`mongoose ^9.9.4`) primary in production + SQLite (`sqlite ^5.1.1` / `sqlite3 ^6.0.1`) local/test fallback | `backend/src/config/database.js`, `backend/src/models/mongooseModels.js`, `backend/src/models/sqliteSchema.js`, `backend/src/services/dataAccess.js` |
| **Frontend** | Vanilla HTML5 + TailwindCSS (`/js/tailwind.min.js`) + FontAwesome 6.4 + custom CSS (`/css/styles.css`) | `frontend/pages/a1109a6e893d27842e1a57a5f5c9d9749d424e2e6605714b301221fce68d799d.html` (Admin Console) |
| **Authentication & MFA** | Signed session tokens (`HMAC-SHA256` / JWT) in `HttpOnly` cookies (`xploitx_admin_session`) + Bearer header + TOTP RFC 6238 MFA + API key service auth | `backend/src/middleware/authMiddleware.js`, `backend/src/services/authService.js`, `backend/src/security/mfa.js`, `backend/src/security/secrets.js` |
| **Authorization (RBAC)** | Role-to-permission matrix enforced via `verifyAdmin`, `requireRole`, `requirePermission` | `shared/constants.js`, `backend/src/security/rbac.js` |
| **Validation & Security** | Zod `^4.5.4`, Helmet `^8.3.0`, CORS origin validation, `express-rate-limit ^8.7.0`, in-place NoSQL sanitizer (`$`, `.`, `__proto__`), CSRF origin checks, AES-256-GCM message encryption | `backend/src/validators/schemas.js`, `shared/validators.js`, `backend/src/security/sanitize.js`, `backend/src/security/crypto.js` |
| **Audit Logging** | Persistent `ActivityLog` / `activity_logs` with `Asia/Kolkata` IST timestamps | `backend/src/utils/logger.js`, `backend/src/utils/time.js` |
| **Testing & Verification** | `node --test` (unit + integration), `playwright-core` (E2E + responsive), `scripts/verify-build.js`, `scripts/verify-syntax.js` | `tests/unit/`, `tests/integration/`, `tests/e2e/`, `scripts/` |

---

## 2. Existing Database Models & Registration Data Model

### Reused Existing Collections / Tables (Read-Only for Operations Metrics)
1. **`Team` / `teams`**:
   - Stores registered teams (`team_id`, `name`, `email`, `event`, `participation_type` [`offline` / `online`], `day`, `transaction_id`, `payment_verified` [`0` pending, `1` verified, `-1` rejected], `amount_inr`, `created_at`).
2. **`Member` / `members`**:
   - Stores individual team members linked via `team_id` (MongoDB) or `team_db_id` (SQLite), with `role` (`LEADER` | `MEMBER`), `country` (default `'India'`), `college`, `state`, `district`, `department`, `year`, `attendance_status`, `entry_time`.
3. **`InternationalInterest` / `international_interests`**:
   - Stores individual international online registrations/waitlist entries (`name`, `email`, `country`, `organization`, `role_type`, `track_interest`, `created_at`).
   - **Critical Finding:** International entries in `InternationalInterest` are individual participant records (not teams), while `Team`/`Member` may also contain `online` / non-India entries. Operations registration metrics must distinguish clearly between:
     - **Teams** (`Team` records),
     - **Team Members** (`Member` records),
     - **International Individual Registrations** (`InternationalInterest` records), and
     - **Total Individual Participants** (`Member` count + `InternationalInterest` count, avoiding double-counting).
4. **`AdminUser` / `admin_users`** & **`ActivityLog` / `activity_logs`**:
   - Existing operator accounts (`super_admin`, `admin`, `coordinator`, `registration_manager`, `attendance_manager`) and audit trail.

### Gaps Identified (New Operational Models Required)
The existing database has no models for:
- **Sponsorship Pipeline & Activity History** (`Sponsor`, `SponsorActivity`)
- **Organizing Team Directory & Work Management** (`OrganizerMember`, `TaskDepartment`, `Task`, `DailyWorkReport`)
- **Daily Activity Snapshots / Event Preparation Milestones & Targets** (`DailyActivityReport`, `OperationalTarget`, `PreparationMilestone`, `OpsNotificationRead`)

All new models will be implemented in **both** `backend/src/models/mongooseModels.js` and `backend/src/models/sqliteSchema.js` so that MongoDB production and SQLite local/test environments work identically.

---

## 3. Existing Admin Panel UI & Navigation Structure

The Admin Console (`frontend/pages/a1109a6e893d27842e1a57a5f5c9d9749d424e2e6605714b301221fce68d799d.html`) uses:
- Sticky left desktop sidebar (`#portal-sidebar`) + slide-out mobile drawer (`#mobile-drawer`) with `.sb-nav-item` buttons calling `switchAdminTab(tabId)`.
- Existing 6 tabs: `dashboard`, `teams`, `announcements`, `messages`, `requests`, `audit`.
- Clean light-slate + dark-slate (`#0f172a`) + emerald (`#00D979`) design system with `Inter`, `Space Grotesk`, and `JetBrains Mono` typography.
- No third-party charting library is currently bundled locally (Chart.js / ApexCharts are not in `frontend/js/`). To guarantee zero external CDN dependency in offline/sandboxed tests and strict CSP compliance, we can build crisp, responsive, interactive **SVG/Canvas data visualizations** directly in vanilla JS (or bundle-free SVG charts with tooltips & responsive viewBox), matching the exact `#0f172a` / `#00D979` / `#2563eb` / `#f59e0b` palette.

---

## 4. RBAC Extension Plan

We will extend `ROLES` and `ROLE_PERMISSIONS` in `shared/constants.js` (and `AdminUser` enum) while preserving all existing roles:
- Existing roles (`super_admin`, `admin`, `coordinator`, `registration_manager`, `attendance_manager`, `participant`) remain intact.
- Add operational permissions (`ops:read`, `ops:overview`, `ops:registrations:read`, `ops:sponsors:read`, `ops:sponsors:write`, `ops:tasks:read`, `ops:tasks:write`, `ops:tasks:manage`, `ops:reports:read`, `ops:reports:write`, `ops:targets:manage`, `ops:organizers:manage`, `ops:export`) mapped cleanly to existing roles AND new specialized operational roles (`operations_manager`, `sponsorship_lead`, `team_member`) if needed.

---

## 5. Implementation Strategy

1. **Create Git checkpoint** before modifying source files.
2. **Extend RBAC & Constants** (`shared/constants.js`, `backend/src/security/rbac.js`).
3. **Add Operational Models** in both MongoDB (`mongooseModels.js`) and SQLite (`sqliteSchema.js`) with proper indexes and unique constraints.
4. **Build Operational Services & Controllers** (`backend/src/services/operationsService.js`, `backend/src/controllers/operationsController.js`, `backend/src/validators/operationsSchemas.js`) with `Asia/Kolkata` timezone-aware date range helpers, CSV/PDF export support, and audit logging.
5. **Mount `/api/admin/operations/*` routes** in `backend/src/routes/index.js` with `verifyAdmin` + `requirePermission(...)`.
6. **Integrate Operations Dashboard into Admin Console UI** (`frontend/pages/a1109a6e893d27842e1a57a5f5c9d9749d424e2e6605714b301221fce68d799d.html` + modular `frontend/js/operations-dashboard.js`) with sub-views for Daily Overview, Registration Monitoring, Sponsorship Tracking, Team Work Management, Daily Activity Reports, Analytics & Preparation Progress, and Targets/Settings.
7. **Automated Testing & Documentation**: Unit, integration, and Playwright E2E + mobile responsiveness tests, plus all 12 docs under `docs/operations-dashboard/`.
