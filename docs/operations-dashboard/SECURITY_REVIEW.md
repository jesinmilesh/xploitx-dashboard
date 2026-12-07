# Security Review — XPLOITX 2027 Operations Dashboard

1. **Authentication & MFA**: Reuses `/api/admin/login` and `/api/admin/mfa/verify` (HMAC/JWT in `HttpOnly` cookie `xploitx_admin_session` + Bearer token). No duplicate auth system.
2. **Backend RBAC & IDOR Prevention**: Every `/api/operations/*` endpoint checks `verifyAdmin` + `requirePermission(...)`. `team_member` is restricted server-side to updating only tasks assigned to their `OrganizerMember` profile and submitting reports only for their own `member_id`. Expense approvals (`APPROVED` / `REJECTED`) are restricted to `super_admin` and `admin`.
3. **Input Validation & Sanitization**: All request bodies are validated with Zod (`backend/src/validators/operationsSchemas.js`) with explicit update schemas (preventing default-value overwrites on `PATCH`). `requestSanitizerMiddleware` strips `$` operators, dot-notation keys, and `__proto__`.
4. **XSS & CSV Injection Prevention**: Frontend escapes all dynamic HTML via `OpsApp.esc()`. CSV exports neutralize formula prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`).
5. **Audit Trail**: Sponsor creation/updates/activities, organizer & department changes, task creation/completion, work report submissions/reviews, expense creation/approvals, targets, and exports are logged via `logActivity(...)`.
