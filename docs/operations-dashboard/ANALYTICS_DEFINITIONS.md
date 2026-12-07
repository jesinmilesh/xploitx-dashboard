# Analytics Definitions & Metric Rules — XPLOITX 2027

All metrics are computed server-side from persistent database records using `Asia/Kolkata` (`IST`, UTC+05:30) day boundaries.

1. **Total Teams**: Count of unique `Team` records. Team members are never counted as teams.
2. **Total Participants**: Sum of `Member` records across all teams + individual `InternationalInterest` records (zero double-counting).
3. **National vs International**: National counts `Team` / `Member` records with `participation_type === 'offline'` / India; International counts `online` teams + `InternationalInterest` individual records.
4. **Percentage Change**: Computed as `((current - previous) / previous) * 100` only when `previous > 0`; otherwise returned as `null` (`No prior baseline`).
5. **Unique Sponsors vs Outreach Activities**: `totalSponsorsInDb` and `contactedToday` count unique `sponsor_id`s; `activitiesToday` and `totalOutreachActivities` count individual `SponsorActivity` records. Multiple follow-ups never inflate unique sponsor counts.
6. **Sponsorship Financials**: `expectedAmount` (pipeline estimate), `committedAmount` (authorized commitments), `receivedAmount` (verified receipts), `pendingAmount = max(0, committedAmount - receivedAmount)`.
7. **Task Completion**: `completedTotal / totalTasks * 100`. Overdue tasks are computed dynamically when `due_date < now` and `status !== 'Completed'`.
8. **Overall Event Readiness**: Average of available automatic `taskCompletionPct` and `milestoneAvgPct` (transparently documented; never arbitrary).
9. **Net Recorded Balance**: `receivedSponsorship + verifiedRegistrationIncome - approvedExpenses`. Pending/rejected expenses are excluded.
