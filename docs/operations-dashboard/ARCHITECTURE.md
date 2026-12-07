# Architecture — XPLOITX 2027 Operations & Intelligence Dashboard

> **Repository:** `xploitx-2027`
> **Entry Point:** `/dashboard` (`frontend/dashboard/index.html`)
> **API Prefix:** `/api/operations/*`
> **Reporting Timezone:** `Asia/Kolkata` (`IST`, UTC+05:30)

## 1. High-Level Architecture

The XPLOITX 2027 Operations & Intelligence Dashboard is a standalone dark-mode SaaS intelligence application hosted alongside the existing public site, participant portal, and admin console within `xploitx-2027`:

- **Frontend (`frontend/dashboard/`):**
  - Independent HTML5 entry point (`index.html`), dark glassmorphic CSS (`css/dashboard.css`), authenticated API client (`js/api.js`), zero-CDN interactive SVG chart engine (`js/charts.js`), modular view controllers (`js/modules-core.js`, `js/modules-ops.js`), and shell router (`js/app.js`).
- **Backend (`backend/src/`):**
  - Routes mounted in `backend/src/routes/index.js` under `/api/operations/*`.
  - Controller (`controllers/operationsController.js`) enforcing `verifyAdmin`, `requirePermission(...)`, Zod validation (`validators/operationsSchemas.js`), and `logActivity(...)` audit logging.
  - Service layer (`services/operationsService.js` + `services/opsDbHelper.js`) supporting both MongoDB (`mongooseModels.js`) and SQLite (`sqliteSchema.js`) transparently.
- **Authentication:** Reuses `/api/admin/login`, `/api/admin/mfa/verify`, `/api/admin/verify-session`, and `/api/admin/logout` — zero duplicate auth systems.
