# API Documentation — `/api/operations/*`

All endpoints require `verifyAdmin` (HttpOnly cookie `xploitx_admin_session` or `Authorization: Bearer <token>`) and enforce backend RBAC via `requirePermission(...)`.

| Method | Endpoint | Permission | Description |
|---|---|---|---|
| `GET` | `/api/operations/overview` | `ops:overview` | Aggregated KPIs, charts, targets, notifications, recent activity |
| `GET` | `/api/operations/search?q=` | `ops:read` | Cross-module global search |
| `GET` | `/api/operations/analytics/registrations` | `ops:registrations:read` | Registration metrics, National/Intl split, charts, paginated table |
| `GET` | `/api/operations/teams/:id` | `ops:registrations:read` | Team roster & member details |
| `GET` | `/api/operations/analytics/sponsorships` | `ops:sponsors:read` | Sponsorship KPIs, funnel, alerts, daily outreach |
| `GET/POST` | `/api/operations/sponsors` | `ops:sponsors:read` / `write` | List or create sponsor (duplicate company/email returns `409`) |
| `GET/PATCH` | `/api/operations/sponsors/:id` | `ops:sponsors:read` / `write` | Get sponsor + timeline, or update sponsor |
| `POST` | `/api/operations/sponsors/:id/activities` | `ops:sponsors:write` | Log outreach interaction & update follow-up/status |
| `GET/POST/PATCH` | `/api/operations/departments` | `ops:tasks:read` / `manage` | List, create, or rename/toggle departments |
| `GET/POST/PATCH` | `/api/operations/organizers` | `ops:tasks:read` / `ops:organizers:manage` | Organizer directory management |
| `GET` | `/api/operations/analytics/organizers` | `ops:tasks:read` | Organizer & department workload analytics |
| `GET` | `/api/operations/analytics/tasks` | `ops:tasks:read` | Task status/priority distributions & trends |
| `GET/POST/PATCH` | `/api/operations/tasks` | `ops:tasks:read` / `manage` / `write` | Task CRUD (organizers scoped to own tasks) |
| `GET/POST` | `/api/operations/daily-reports` | `ops:reports:read` / `write` | Daily work reports |
| `PATCH` | `/api/operations/daily-reports/:id/review` | `ops:reports:review` | Manager acknowledgement / review |
| `GET` | `/api/operations/analytics/readiness` | `ops:overview` | Event readiness score & milestone breakdown |
| `GET/POST/PATCH` | `/api/operations/milestones` | `ops:overview` / `ops:milestones:manage` | Milestone CRUD |
| `GET` | `/api/operations/financials` | `ops:financials:read` | Sponsorship income, verified reg income, expenses, net balance |
| `GET/POST/PATCH` | `/api/operations/expenses` | `ops:financials:read` / `write` | Expense CRUD (`approval_status` restricted to Admin/Super Admin) |
| `GET` | `/api/operations/attendance` | `ops:attendance:read` | Live attendance analytics from existing `Attendance` & `Member` |
| `GET/POST` | `/api/operations/notifications` | `ops:notifications:read` | Operational alerts & mark-as-read |
| `GET/POST/DELETE` | `/api/operations/targets` | `ops:overview` / `ops:targets:manage` | Operational targets |
| `GET` | `/api/operations/reports/export/:type` | `ops:export` | CSV (`format=csv`) or branded PDF (`format=pdf`) export |
