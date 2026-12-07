# Database Schema — XPLOITX 2027 Operations & Intelligence Dashboard

All operational collections are implemented identically in **MongoDB** (`backend/src/models/mongooseModels.js`) and **SQLite** (`backend/src/models/sqliteSchema.js`).

## Reused Existing Collections (Read-Only for Analytics)
- `Team` / `teams`
- `Member` / `members`
- `InternationalInterest` / `international_interests`
- `Attendance` / `attendance`
- `AdminUser` / `admin_users`
- `ActivityLog` / `activity_logs`

## New Operational Collections / Tables
1. **`Sponsor` / `ops_sponsors`**: `sponsor_id` (unique), `company_name`, `company_name_lower` (unique), `website`, `contact_person`, `designation`, `email`, `email_lower` (indexed), `phone`, `industry`, `location`, `country`, `sponsorship_category`, `expected_amount`, `negotiated_amount`, `committed_amount`, `received_amount`, `status`, `communication_method`, `assigned_organizer`, `contacted_by`, `first_contact_at`, `last_contact_at`, `next_follow_up_at`, `notes`, `proposal_url`, `created_by`, `created_at`, `updated_at`.
2. **`SponsorActivity` / `ops_sponsor_activities`**: `activity_id` (unique), `sponsor_id` (indexed), `activity_type`, `activity_date`, `performed_by`, `outcome`, `notes`, `next_action`, `next_follow_up_at`, `status_after`, `created_at`.
3. **`TaskDepartment` / `ops_task_departments`**: `dept_id` (unique), `name`, `name_lower` (unique), `description`, `lead_member_id`, `is_active`.
4. **`OrganizerMember` / `ops_organizer_members`**: `member_id` (unique), `admin_username`, `full_name`, `email`, `email_lower` (unique), `phone`, `department`, `designation`, `reporting_manager`, `joining_date`, `responsibilities`, `is_active`.
5. **`Task` / `ops_tasks`**: `task_id` (unique), `title`, `description`, `department`, `assigned_to`, `assigned_to_name`, `created_by`, `priority`, `status`, `progress`, `start_date`, `due_date`, `expected_completion_date`, `completed_at`, `dependencies`, `blockers`, `attachments`, `comments`, `completion_notes`.
6. **`DailyWorkReport` / `ops_daily_work_reports`**: `report_id` (unique), `report_date`, `member_id`, `member_name`, `department`, `tasks_worked_on`, `completed_work`, `ongoing_work`, `blockers`, `support_required`, `next_day_plan`, `time_spent_hours`, `attachments`, `review_status`, `reviewed_by`, `reviewed_at`, `review_comments`, `submitted_by`, `submitted_at`.
7. **`PreparationMilestone` / `ops_preparation_milestones`**: `milestone_id` (unique), `category`, `title`, `description`, `department`, `status`, `target_value`, `current_value`, `unit`, `responsible_person`, `due_date`, `dependencies`, `evidence`, `notes`.
8. **`Expense` / `ops_expenses`**: `expense_id` (unique), `category`, `description`, `amount`, `expense_date`, `department`, `recorded_by`, `payment_status`, `approval_status`, `approved_by`, `approved_at`, `supporting_doc`, `notes`.
9. **`OperationalTarget` / `ops_operational_targets`**: `target_id` (unique), `metric`, `label`, `department`, `target_value`, `start_date`, `end_date`, `created_by`.
10. **`OpsNotificationRead` / `ops_notification_reads`**: Composite unique `(username_lower, notification_key)`.
