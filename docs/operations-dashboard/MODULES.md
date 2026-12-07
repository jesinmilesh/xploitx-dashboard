# Dashboard Modules — XPLOITX 2027

1. **Overview (`overview`)**: Real-time Registration, Sponsorship, Organizing Team, and Preparation KPIs with sparklines, 8 interactive overview charts, and chronological Recent Activity feed.
2. **Registration Analytics (`registrations`)**: Daily/weekly/monthly/cumulative registration trends, National vs International separation (Teams vs individual `InternationalInterest`), team-size distribution, searchable/filterable table, and CSV export.
3. **Team Management (`teams`)**: Registered team roster, member details modal, leader info, payment/verification status, and scope classification.
4. **Sponsorship Intelligence & CRM (`sponsors`)**: 12-stage pipeline, unique sponsors vs interaction count, 15 KPIs, conversion funnel, industry & organizer distribution, CRM table, Add/Edit Sponsor modal, Activity Timeline modal, and follow-up alerts.
5. **Organizer Management (`organizers`)**: Directory of organizing team members, 13 configurable departments, workload & completion visibility, and daily report submission trends.
6. **Task Management (`tasks`)**: List, Kanban board, Calendar, and My Tasks views, 8 statuses, 4 priorities, due/overdue indicators, and Create/Update Task modal.
7. **Daily Work Reports (`work-reports`)**: Daily work submission form (completed work, blockers, support needed, next-day plan, hours) + manager review/acknowledgement workflow.
8. **Event Preparation (`preparation`)**: Milestone tracking across event categories with documented overall readiness score (`avg(task %, milestone %)`).
9. **Financial Overview (`financials`)**: Committed/received/outstanding sponsorship, verified registration income, expense ledger, and Super Admin/Admin expense approval workflow.
10. **Attendance & Activity (`attendance`)**: Reads existing `Attendance` and `Member.attendance_status` records without duplicating or contradicting attendance state.
11. **Notifications (`notifications`)**: Real-time operational alerts (overdue/due sponsor follow-ups, overdue tasks, missing daily reports, overdue milestones, pending expenses) with per-user mark-as-read persistence.
12. **Reports & Exports (`reports`)**: Branded PDF (`pdfkit`) and formula-safe CSV exports across Registrations, Sponsorships, Tasks, Daily Work Reports, Preparation, and Financials.
13. **Settings (`settings`)**: Operational targets configuration, configured departments list, and `Asia/Kolkata` timezone indicator.
