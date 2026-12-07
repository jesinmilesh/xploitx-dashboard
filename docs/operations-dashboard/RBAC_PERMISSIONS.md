# RBAC Permission Matrix — XPLOITX 2027 Operations Dashboard

Permissions are defined in `shared/constants.js` and enforced on every `/api/operations/*` route via `verifyAdmin` + `requirePermission(...)`.

| Role | Overview & Readiness | Registrations & Teams | Sponsors CRM | Organizers & Tasks | Daily Reports | Financials & Expenses | Exports |
|---|---|---|---|---|---|---|---|
| `super_admin` | Full | Full | Full | Full | Full + Review | Full + Approve | CSV + PDF |
| `admin` | Full | Full | Full | Full | Full + Review | Full + Approve | CSV + PDF |
| `operations_manager` | Full | Read | Read | Full | Full + Review | Read + Record | CSV + PDF |
| `coordinator` | Full | Read | Read | Full | Full + Review | Read | CSV + PDF |
| `sponsorship_lead` | Read | — | Full | — | Read + Submit | Read | CSV + PDF |
| `registration_manager` | Read | Read | — | — | Read | — | CSV + PDF |
| `team_member` | Read | — | — | Own Tasks Only | Own Reports Only | — | — |
