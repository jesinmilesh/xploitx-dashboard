'use strict';

const PDFDocument = require('pdfkit');
const { ROLES, REPORTING_TIMEZONE } = require('../../../shared/constants');
const { isDbMongo, getSqliteDb } = require('../config/database');
const { logActivity } = require('../utils/logger');
const { getKolkataTimestamp } = require('../utils/time');
const { extractClientIp } = require('../middleware/rateLimiters');
const { transformRecordForRole, transformDatasetForRole, signPayloadIntegrity } = require('../security/dataTransform');
const opsService = require('../services/operationsService');
const {
    sponsorCreateSchema,
    sponsorUpdateSchema,
    sponsorActivitySchema,
    departmentCreateSchema,
    departmentUpdateSchema,
    organizerCreateSchema,
    organizerUpdateSchema,
    taskCreateSchema,
    taskUpdateSchema,
    workReportCreateSchema,
    workReportReviewSchema,
    operationalTargetSchema,
    preparationMilestoneSchema,
    preparationMilestoneUpdateSchema,
    expenseCreateSchema,
    expenseUpdateSchema
} = require('../validators/operationsSchemas');

function ensureDb(res) {
    if (!isDbMongo() && !getSqliteDb()) {
        res.status(503).json({ error: 'Database unavailable.' });
        return false;
    }
    return true;
}

function handleErr(res, err, fallbackMsg = 'Operation failed.') {
    const status = err.statusCode || 500;
    if (status >= 500) console.error('[OperationsController Error]:', err);
    return res.status(status).json({ error: status < 500 ? err.message : fallbackMsg });
}

function actorInfo(req) {
    return {
        actor: (req.user && req.user.username) || 'ADMIN',
        actorRole: (req.user && req.user.role) || 'admin',
        ip: extractClientIp(req)
    };
}

async function getOverview(req, res) {
    if (!ensureDb(res)) return;
    try {
        const data = await opsService.getOperationsOverview(req.query, req.user && req.user.username);
        return res.json({ success: true, ...data });
    } catch (err) { return handleErr(res, err, 'Failed to load operations overview.'); }
}

async function globalSearch(req, res) {
    if (!ensureDb(res)) return;
    try {
        const results = await opsService.globalSearch(req.query.q);
        return res.json({ success: true, results });
    } catch (err) { return handleErr(res, err, 'Search failed.'); }
}

async function getRegistrationAnalytics(req, res) {
    if (!ensureDb(res)) return;
    try {
        const data = await opsService.getRegistrationAnalytics(req.query);
        const role = req.user && req.user.role;
        if (data && data.table && Array.isArray(data.table.rows)) {
            data.table.rows = transformDatasetForRole(data.table.rows, role);
        }
        return res.json({ success: true, ...data });
    } catch (err) { return handleErr(res, err, 'Failed to load registration analytics.'); }
}

async function getTeamDetails(req, res) {
    if (!ensureDb(res)) return;
    try {
        const data = await opsService.getRegistrationAnalytics({ search: req.params.id, limit: 50 });
        const rawTeam = data.table.rows.find((r) => r.team_id === req.params.id || r.registration_id === req.params.id);
        if (!rawTeam) return res.status(404).json({ error: 'Team not found.' });
        const team = transformRecordForRole(rawTeam, req.user && req.user.role);
        return res.json({ success: true, team });
    } catch (err) { return handleErr(res, err, 'Failed to load team details.'); }
}

async function getSponsorshipAnalytics(req, res) {
    if (!ensureDb(res)) return;
    try {
        const data = await opsService.getSponsorshipAnalytics(req.query);
        return res.json({ success: true, ...data });
    } catch (err) { return handleErr(res, err, 'Failed to load sponsorship analytics.'); }
}

async function listSponsors(req, res) {
    if (!ensureDb(res)) return;
    try {
        const data = await opsService.listSponsors(req.query);
        if (data && Array.isArray(data.rows)) {
            data.rows = transformDatasetForRole(data.rows, req.user && req.user.role);
        }
        return res.json({ success: true, ...data });
    } catch (err) { return handleErr(res, err, 'Failed to load sponsors.'); }
}

async function getSponsorDetails(req, res) {
    if (!ensureDb(res)) return;
    try {
        const rawSponsor = await opsService.getSponsorById(req.params.id);
        if (!rawSponsor) return res.status(404).json({ error: 'Sponsor not found.' });
        const sponsor = transformRecordForRole(rawSponsor, req.user && req.user.role);
        return res.json({ success: true, sponsor });
    } catch (err) { return handleErr(res, err, 'Failed to load sponsor.'); }
}

async function createSponsor(req, res) {
    if (!ensureDb(res)) return;
    try {
        const parsed = sponsorCreateSchema.safeParse(req.body || {});
        if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
        const { actor, actorRole, ip } = actorInfo(req);
        const sponsor = await opsService.createSponsor(parsed.data, actor);
        await logActivity('OPS SPONSOR CREATED', `Added sponsor "${sponsor.company_name}" (${sponsor.sponsor_id})`, { actor, actorRole, ip });
        return res.status(201).json({ success: true, sponsor });
    } catch (err) { return handleErr(res, err, 'Failed to create sponsor.'); }
}

async function updateSponsor(req, res) {
    if (!ensureDb(res)) return;
    try {
        const parsed = sponsorUpdateSchema.safeParse(req.body || {});
        if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
        const { actor, actorRole, ip } = actorInfo(req);
        const sponsor = await opsService.updateSponsor(req.params.id, parsed.data);
        await logActivity('OPS SPONSOR UPDATED', `Updated sponsor "${sponsor.company_name}" (${sponsor.sponsor_id})`, { actor, actorRole, ip });
        return res.json({ success: true, sponsor });
    } catch (err) { return handleErr(res, err, 'Failed to update sponsor.'); }
}

async function addSponsorActivity(req, res) {
    if (!ensureDb(res)) return;
    try {
        const parsed = sponsorActivitySchema.safeParse(req.body || {});
        if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
        const { actor, actorRole, ip } = actorInfo(req);
        const activity = await opsService.addSponsorActivity(req.params.id, parsed.data, actor);
        await logActivity('OPS SPONSOR ACTIVITY', `Logged "${activity.activity_type}" for sponsor ${req.params.id}`, { actor, actorRole, ip });
        const sponsor = await opsService.getSponsorById(req.params.id);
        return res.status(201).json({ success: true, activity, sponsor });
    } catch (err) { return handleErr(res, err, 'Failed to log sponsor activity.'); }
}

async function listDepartments(req, res) {
    if (!ensureDb(res)) return;
    try {
        const departments = await opsService.ensureDefaultDepartments();
        return res.json({ success: true, departments });
    } catch (err) { return handleErr(res, err, 'Failed to load departments.'); }
}

async function createDepartment(req, res) {
    if (!ensureDb(res)) return;
    try {
        const parsed = departmentCreateSchema.safeParse(req.body || {});
        if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
        const { actor, actorRole, ip } = actorInfo(req);
        const department = await opsService.createDepartment(parsed.data);
        await logActivity('OPS DEPARTMENT CREATED', `Created department "${department.name}"`, { actor, actorRole, ip });
        return res.status(201).json({ success: true, department });
    } catch (err) { return handleErr(res, err, 'Failed to create department.'); }
}

async function updateDepartment(req, res) {
    if (!ensureDb(res)) return;
    try {
        const parsed = departmentUpdateSchema.safeParse(req.body || {});
        if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
        const { actor, actorRole, ip } = actorInfo(req);
        const department = await opsService.updateDepartment(req.params.id, parsed.data);
        await logActivity('OPS DEPARTMENT UPDATED', `Updated department ${req.params.id}`, { actor, actorRole, ip });
        return res.json({ success: true, department });
    } catch (err) { return handleErr(res, err, 'Failed to update department.'); }
}

async function listOrganizers(req, res) {
    if (!ensureDb(res)) return;
    try {
        const data = await opsService.listOrganizers(req.query);
        return res.json({ success: true, ...data });
    } catch (err) { return handleErr(res, err, 'Failed to load organizers.'); }
}

async function createOrganizer(req, res) {
    if (!ensureDb(res)) return;
    try {
        const parsed = organizerCreateSchema.safeParse(req.body || {});
        if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
        const { actor, actorRole, ip } = actorInfo(req);
        const organizer = await opsService.createOrganizer(parsed.data);
        await logActivity('OPS ORGANIZER CREATED', `Added organizer "${organizer.full_name}" (${organizer.department})`, { actor, actorRole, ip });
        return res.status(201).json({ success: true, organizer });
    } catch (err) { return handleErr(res, err, 'Failed to create organizer.'); }
}

async function updateOrganizer(req, res) {
    if (!ensureDb(res)) return;
    try {
        const parsed = organizerUpdateSchema.safeParse(req.body || {});
        if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
        const { actor, actorRole, ip } = actorInfo(req);
        const organizer = await opsService.updateOrganizer(req.params.id, parsed.data);
        await logActivity('OPS ORGANIZER UPDATED', `Updated organizer ${req.params.id}`, { actor, actorRole, ip });
        return res.json({ success: true, organizer });
    } catch (err) { return handleErr(res, err, 'Failed to update organizer.'); }
}

async function getOrganizerAndTaskAnalytics(req, res) {
    if (!ensureDb(res)) return;
    try {
        const data = await opsService.getTaskAndOrganizerAnalytics(req.query);
        return res.json({ success: true, ...data });
    } catch (err) { return handleErr(res, err, 'Failed to load organizer & task analytics.'); }
}

async function listTasks(req, res) {
    if (!ensureDb(res)) return;
    try {
        const data = await opsService.listTasks(req.query);
        return res.json({ success: true, ...data });
    } catch (err) { return handleErr(res, err, 'Failed to load tasks.'); }
}

async function createTask(req, res) {
    if (!ensureDb(res)) return;
    try {
        const parsed = taskCreateSchema.safeParse(req.body || {});
        if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
        const { actor, actorRole, ip } = actorInfo(req);
        const task = await opsService.createTask(parsed.data, actor);
        await logActivity('OPS TASK CREATED', `Created task "${task.title}" (${task.task_id})`, { actor, actorRole, ip });
        return res.status(201).json({ success: true, task });
    } catch (err) { return handleErr(res, err, 'Failed to create task.'); }
}

async function updateTask(req, res) {
    if (!ensureDb(res)) return;
    try {
        const parsed = taskUpdateSchema.safeParse(req.body || {});
        if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
        const { actor, actorRole, ip } = actorInfo(req);

        if (actorRole === ROLES.TEAM_MEMBER) {
            const { rows: tasks } = await opsService.listTasks({ limit: 500 });
            const target = tasks.find((t) => t.task_id === req.params.id);
            if (!target) return res.status(404).json({ error: 'Task not found.' });
            const { members } = await opsService.listOrganizers({});
            const myProfile = members.find((m) => m.admin_username && m.admin_username.toLowerCase() === actor.toLowerCase());
            if (!myProfile || target.assigned_to !== myProfile.member_id) {
                return res.status(403).json({ error: 'Forbidden: Organizers can only update their own assigned tasks.' });
            }
        }

        const task = await opsService.updateTask(req.params.id, parsed.data, actor);
        await logActivity(task.status === 'Completed' ? 'OPS TASK COMPLETED' : 'OPS TASK UPDATED', `Updated task ${task.task_id} (${task.status}, ${task.progress}%)`, { actor, actorRole, ip });
        return res.json({ success: true, task });
    } catch (err) { return handleErr(res, err, 'Failed to update task.'); }
}

async function listWorkReports(req, res) {
    if (!ensureDb(res)) return;
    try {
        const data = await opsService.listWorkReports(req.query);
        return res.json({ success: true, ...data });
    } catch (err) { return handleErr(res, err, 'Failed to load daily work reports.'); }
}

async function createWorkReport(req, res) {
    if (!ensureDb(res)) return;
    try {
        const parsed = workReportCreateSchema.safeParse(req.body || {});
        if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
        const { actor, actorRole, ip } = actorInfo(req);
        if (actorRole === ROLES.TEAM_MEMBER) {
            const { members } = await opsService.listOrganizers({});
            const myProfile = members.find((m) => m.admin_username && m.admin_username.toLowerCase() === actor.toLowerCase());
            if (!myProfile || myProfile.member_id !== parsed.data.member_id) {
                return res.status(403).json({ error: 'Forbidden: Organizers can only submit daily reports for their own profile.' });
            }
        }
        const report = await opsService.createWorkReport(parsed.data, actor);
        await logActivity('OPS WORK REPORT SUBMITTED', `Submitted daily report ${report.report_id} (${report.report_date})`, { actor, actorRole, ip });
        return res.status(201).json({ success: true, report });
    } catch (err) { return handleErr(res, err, 'Failed to submit work report.'); }
}

async function reviewWorkReport(req, res) {
    if (!ensureDb(res)) return;
    try {
        const parsed = workReportReviewSchema.safeParse(req.body || {});
        if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
        const { actor, actorRole, ip } = actorInfo(req);
        const report = await opsService.reviewWorkReport(req.params.id, parsed.data, actor);
        await logActivity('OPS WORK REPORT REVIEWED', `Reviewed daily report ${req.params.id} (${parsed.data.review_status})`, { actor, actorRole, ip });
        return res.json({ success: true, report });
    } catch (err) { return handleErr(res, err, 'Failed to review work report.'); }
}

async function getReadinessAnalytics(req, res) {
    if (!ensureDb(res)) return;
    try {
        const data = await opsService.getReadinessAnalytics();
        return res.json({ success: true, ...data });
    } catch (err) { return handleErr(res, err, 'Failed to load readiness analytics.'); }
}

async function listMilestones(req, res) {
    if (!ensureDb(res)) return;
    try {
        const milestones = await opsService.listMilestones();
        return res.json({ success: true, milestones });
    } catch (err) { return handleErr(res, err, 'Failed to load milestones.'); }
}

async function createMilestone(req, res) {
    if (!ensureDb(res)) return;
    try {
        const parsed = preparationMilestoneSchema.safeParse(req.body || {});
        if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
        const { actor, actorRole, ip } = actorInfo(req);
        const milestone = await opsService.createOrUpdateMilestone(parsed.data, actor);
        await logActivity('OPS MILESTONE CREATED', `Created milestone "${milestone.title}"`, { actor, actorRole, ip });
        return res.status(201).json({ success: true, milestone });
    } catch (err) { return handleErr(res, err, 'Failed to create milestone.'); }
}

async function updateMilestone(req, res) {
    if (!ensureDb(res)) return;
    try {
        const parsed = preparationMilestoneUpdateSchema.safeParse(req.body || {});
        if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
        const { actor, actorRole, ip } = actorInfo(req);
        const milestone = await opsService.createOrUpdateMilestone(parsed.data, actor, req.params.id);
        await logActivity('OPS MILESTONE UPDATED', `Updated milestone ${req.params.id}`, { actor, actorRole, ip });
        return res.json({ success: true, milestone });
    } catch (err) { return handleErr(res, err, 'Failed to update milestone.'); }
}

async function getFinancials(req, res) {
    if (!ensureDb(res)) return;
    try {
        const data = await opsService.getFinancialOverview(req.query);
        return res.json({ success: true, ...data });
    } catch (err) { return handleErr(res, err, 'Failed to load financial overview.'); }
}

async function listExpenses(req, res) {
    if (!ensureDb(res)) return;
    try {
        const expenses = await opsService.listExpenses(req.query);
        return res.json({ success: true, expenses });
    } catch (err) { return handleErr(res, err, 'Failed to load expenses.'); }
}

async function createExpense(req, res) {
    if (!ensureDb(res)) return;
    try {
        const parsed = expenseCreateSchema.safeParse(req.body || {});
        if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
        const { actor, actorRole, ip } = actorInfo(req);
        const expense = await opsService.createExpense(parsed.data, actor);
        await logActivity('OPS EXPENSE RECORDED', `Recorded expense "${expense.description}" (INR ${expense.amount})`, { actor, actorRole, ip });
        return res.status(201).json({ success: true, expense });
    } catch (err) { return handleErr(res, err, 'Failed to record expense.'); }
}

async function updateExpense(req, res) {
    if (!ensureDb(res)) return;
    try {
        const parsed = expenseUpdateSchema.safeParse(req.body || {});
        if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
        const { actor, actorRole, ip } = actorInfo(req);
        if (parsed.data.approval_status && ![ROLES.SUPER_ADMIN, ROLES.ADMIN].includes(actorRole)) {
            return res.status(403).json({ error: 'Forbidden: Only Super Admin or Admin can approve/reject expenses.' });
        }
        const expense = await opsService.updateExpense(req.params.id, parsed.data, actor);
        await logActivity('OPS EXPENSE UPDATED', `Updated expense ${req.params.id} (${expense.approval_status})`, { actor, actorRole, ip });
        return res.json({ success: true, expense });
    } catch (err) { return handleErr(res, err, 'Failed to update expense.'); }
}

async function getAttendanceAnalytics(req, res) {
    if (!ensureDb(res)) return;
    try {
        const data = await opsService.getAttendanceAnalytics();
        return res.json({ success: true, ...data });
    } catch (err) { return handleErr(res, err, 'Failed to load attendance analytics.'); }
}

async function getNotifications(req, res) {
    if (!ensureDb(res)) return;
    try {
        const notifications = await opsService.getOperationalNotifications(req.user && req.user.username);
        return res.json({ success: true, notifications });
    } catch (err) { return handleErr(res, err, 'Failed to load notifications.'); }
}

async function markNotificationRead(req, res) {
    if (!ensureDb(res)) return;
    try {
        const key = String((req.body && req.body.key) || '').trim();
        if (!key) return res.status(400).json({ error: 'Notification key is required.' });
        await opsService.markNotificationRead(req.user && req.user.username, key);
        return res.json({ success: true });
    } catch (err) { return handleErr(res, err, 'Failed to mark notification read.'); }
}

async function listTargets(req, res) {
    if (!ensureDb(res)) return;
    try {
        const targets = await opsService.listTargets();
        return res.json({ success: true, targets });
    } catch (err) { return handleErr(res, err, 'Failed to load targets.'); }
}

async function createTarget(req, res) {
    if (!ensureDb(res)) return;
    try {
        const parsed = operationalTargetSchema.safeParse(req.body || {});
        if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
        const { actor, actorRole, ip } = actorInfo(req);
        const target = await opsService.createTarget(parsed.data, actor);
        await logActivity('OPS TARGET CREATED', `Created target "${target.label}" (${target.target_value})`, { actor, actorRole, ip });
        return res.status(201).json({ success: true, target });
    } catch (err) { return handleErr(res, err, 'Failed to create target.'); }
}

async function deleteTarget(req, res) {
    if (!ensureDb(res)) return;
    try {
        const { actor, actorRole, ip } = actorInfo(req);
        const result = await opsService.deleteTarget(req.params.id);
        await logActivity('OPS TARGET DELETED', `Deleted target ${req.params.id}`, { actor, actorRole, ip });
        return res.json({ success: true, ...result });
    } catch (err) { return handleErr(res, err, 'Failed to delete target.'); }
}

async function exportReport(req, res) {
    if (!ensureDb(res)) return;
    try {
        const type = String(req.params.type || '').toLowerCase();
        const format = String(req.query.format || 'csv').toLowerCase();
        const { actor, actorRole, ip } = actorInfo(req);

        if (format === 'pdf') {
            await logActivity('OPS REPORT EXPORTED', `Exported PDF (${type})`, { actor, actorRole, ip });
            res.setHeader('Content-Type', 'application/pdf');
            res.setHeader('Content-Disposition', `attachment; filename="XPLOITX-2027-${type}-report.pdf"`);
            const doc = new PDFDocument({ margin: 45, size: 'A4' });
            doc.pipe(res);
            doc.fontSize(18).fillColor('#0f172a').text(`XPLOITX 2027 — ${type.toUpperCase()} Intelligence Report`);
            doc.fontSize(10).fillColor('#475569').text(`Generated: ${getKolkataTimestamp()} (${REPORTING_TIMEZONE}) | Exported by: ${actor}`);
            doc.moveDown();

            const ov = await opsService.getOperationsOverview(req.query, actor);
            doc.fontSize(12).fillColor('#0f172a').text('Executive Summary', { underline: true });
            doc.moveDown(0.4);
            doc.fontSize(10).fillColor('#334155');
            doc.text(`• Total Teams: ${ov.kpis.registration.totalTeams} | Total Participants: ${ov.kpis.registration.totalParticipants}`);
            doc.text(`• Unique Sponsors: ${ov.kpis.sponsorship.totalSponsorsInDb} | Confirmed: ${ov.kpis.sponsorship.confirmedSponsors}`);
            doc.text(`• Sponsorship Committed: INR ${ov.kpis.sponsorship.committedAmount.toLocaleString('en-IN')} | Received: INR ${ov.kpis.sponsorship.receivedAmount.toLocaleString('en-IN')}`);
            doc.text(`• Tasks Completed: ${ov.kpis.organizing.completedTotal}/${ov.kpis.organizing.totalTasks} (${ov.kpis.organizing.completionPct}%) | Overdue: ${ov.kpis.organizing.overdueTasks}`);
            doc.text(`• Overall Event Readiness: ${ov.kpis.preparation.overallReadinessPct}%`);
            doc.end();
            return;
        }

        let csv = '';
        if (type === 'registrations') {
            const data = await opsService.getRegistrationAnalytics({ ...req.query, limit: 10000, page: 1 });
            csv = opsService.buildCsvDocument({
                headers: ['ID', 'Type', 'Team / Entity', 'Leader', 'Members', 'Scope', 'Country', 'Date (IST)', 'Payment', 'Verification'],
                rows: data.table.rows.map((r) => [r.registration_id, r.record_type, r.team_name, r.leader_name, r.member_count, r.scope, r.country, r.registration_date, r.payment_status, r.verification_status]),
                metadata: { dateRange: `${data.range.startKey} to ${data.range.endKey}`, exportedBy: actor }
            });
        } else if (type === 'sponsors') {
            const data = await opsService.listSponsors({ ...req.query, limit: 10000, page: 1 });
            const safeRows = transformDatasetForRole(data.rows, actorRole);
            csv = opsService.buildCsvDocument({
                headers: ['Sponsor ID', 'Company', 'Industry', 'Contact', 'Email', 'Phone', 'Status', 'Expected', 'Committed', 'Received', 'Organizer'],
                rows: safeRows.map((s) => [s.sponsor_id, s.company_name, s.industry, s.contact_person, s.email, s.phone, s.status, s.expected_amount, s.committed_amount, s.received_amount, s.assigned_organizer]),
                metadata: { exportedBy: actor }
            });
        } else if (type === 'organizers' || type === 'tasks') {
            const data = await opsService.listTasks({ ...req.query, limit: 10000, page: 1 });
            csv = opsService.buildCsvDocument({
                headers: ['Task ID', 'Title', 'Department', 'Assignee', 'Priority', 'Status', 'Progress %', 'Due Date'],
                rows: data.rows.map((t) => [t.task_id, t.title, t.department, t.assigned_to_name || 'Unassigned', t.priority, t.effective_status, t.progress, t.due_date || '']),
                metadata: { exportedBy: actor }
            });
        } else if (type === 'work-reports') {
            const data = await opsService.listWorkReports({ ...req.query, limit: 10000, page: 1 });
            csv = opsService.buildCsvDocument({
                headers: ['Report ID', 'Date', 'Organizer', 'Department', 'Completed Work', 'Blockers', 'Hours', 'Review Status'],
                rows: data.rows.map((r) => [r.report_id, r.report_date, r.member_name, r.department, r.completed_work, r.blockers, r.time_spent_hours, r.review_status]),
                metadata: { exportedBy: actor }
            });
        } else if (type === 'financials') {
            const fin = await opsService.getFinancialOverview(req.query);
            csv = opsService.buildCsvDocument({
                headers: ['Expense ID', 'Date', 'Category', 'Description', 'Department', 'Amount (INR)', 'Payment Status', 'Approval Status'],
                rows: fin.expenses.map((e) => [e.expense_id, e.expense_date, e.category, e.description, e.department, e.amount, e.payment_status, e.approval_status]),
                metadata: { exportedBy: actor }
            });
        } else if (type === 'preparation') {
            const ms = await opsService.listMilestones();
            csv = opsService.buildCsvDocument({
                headers: ['Milestone ID', 'Category', 'Title', 'Department', 'Status', 'Progress', 'Target', 'Owner', 'Due Date'],
                rows: ms.map((m) => [m.milestone_id, m.category, m.title, m.department, m.status, m.current_value, m.target_value, m.responsible_person, m.due_date]),
                metadata: { exportedBy: actor }
            });
        } else {
            return res.status(400).json({ error: 'Unsupported report export type.' });
        }

        await logActivity('OPS REPORT EXPORTED', `Exported CSV (${type})`, { actor, actorRole, ip });
        const { digest, signature } = signPayloadIntegrity(csv);
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="xploitx-2027-${type}.csv"`);
        res.setHeader('X-Payload-Digest', digest);
        res.setHeader('X-Payload-Signature', signature);
        return res.send(csv);
    } catch (err) { return handleErr(res, err, 'Failed to export report.'); }
}

module.exports = {
    getOverview,
    globalSearch,
    getRegistrationAnalytics,
    getTeamDetails,
    getSponsorshipAnalytics,
    listSponsors,
    getSponsorDetails,
    createSponsor,
    updateSponsor,
    addSponsorActivity,
    listDepartments,
    createDepartment,
    updateDepartment,
    listOrganizers,
    createOrganizer,
    updateOrganizer,
    getOrganizerAndTaskAnalytics,
    listTasks,
    createTask,
    updateTask,
    listWorkReports,
    createWorkReport,
    reviewWorkReport,
    getReadinessAnalytics,
    listMilestones,
    createMilestone,
    updateMilestone,
    getFinancials,
    listExpenses,
    createExpense,
    updateExpense,
    getAttendanceAnalytics,
    getNotifications,
    markNotificationRead,
    listTargets,
    createTarget,
    deleteTarget,
    exportReport
};
