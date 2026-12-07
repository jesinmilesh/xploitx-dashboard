# Deployment Guide — XPLOITX 2027 Operations & Intelligence Dashboard

## Local / Node.js Deployment
1. Configure `.env` (see `backend/.env.example`): `MONGODB_URI`, `JWT_SECRET`, `OTP_SALT`, `CAPTCHA_SECRET`, `MESSAGE_ENCRYPTION_KEY`, `ADMIN_BOOTSTRAP_USERS_JSON` (never commit real secrets).
2. Install dependencies: `npm install`
3. Verify build & tests: `npm run build && npm test`
4. Start server: `npm start`
5. Access the Operations & Intelligence Dashboard at `http://localhost:3000/dashboard`.

## Vercel Deployment
- `vercel.json` serves `frontend/` as `outputDirectory` and rewrites `/dashboard` -> `/dashboard/index.html` and `/api/(.*)` -> `/api/index.js`.
- All new operational collections (`ops_sponsors`, `ops_sponsor_activities`, `ops_task_departments`, `ops_organizer_members`, `ops_tasks`, `ops_daily_work_reports`, `ops_preparation_milestones`, `ops_expenses`, `ops_operational_targets`, `ops_notification_reads`) are created automatically by Mongoose in MongoDB Atlas on first write.
- Optional custom subdomain (e.g. `dashboard.xploitx2027.com`) can point to the same Vercel project with a rewrite to `/dashboard/index.html`.
