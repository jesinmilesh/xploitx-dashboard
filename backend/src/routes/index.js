'use strict';

const express = require('express');
const fs = require('fs');
const path = require('path');

const { verifyAdmin, requireRole, requirePermission, responseIntegrityMiddleware } = require('../middleware/authMiddleware');
const { adminLoginLimiter, operationsWriteLimiter } = require('../middleware/rateLimiters');
const { ROLES } = require('../../../shared/constants');

const healthController = require('../controllers/healthController');
const adminController = require('../controllers/adminController');
const operationsController = require('../controllers/operationsController');

const FRONTEND_DIR = path.resolve(__dirname, '../../../frontend');

function sendDashboardPage(res) {
    const target = path.join(FRONTEND_DIR, 'dashboard/index.html');
    if (fs.existsSync(target)) return res.sendFile(target);
    return res.status(404).send('Dashboard not found.');
}

function createRouter() {
    const router = express.Router();

    // ==========================================
    // DASHBOARD ENTRY POINT
    // ==========================================
    router.get(['/', '/dashboard', '/dashboard.html'], (req, res) => sendDashboardPage(res));
    router.get('/favicon.ico', (req, res) => {
        const iconPath = path.join(FRONTEND_DIR, 'assets/brand/Favicon.jpeg');
        if (fs.existsSync(iconPath)) return res.sendFile(iconPath);
        return res.status(204).end();
    });

    // ==========================================
    // HEALTH & OPERATOR AUTHENTICATION (RBAC + MFA)
    // ==========================================
    router.get('/api/health', healthController.getHealth);
    router.post('/api/admin/login', adminLoginLimiter, adminController.adminLogin);
    router.post('/api/admin/mfa/verify', adminLoginLimiter, adminController.adminVerifyMfa);
    router.post('/api/admin/mfa/setup', verifyAdmin, adminController.setupAdminMfa);
    router.post('/api/admin/logout', verifyAdmin, adminController.adminLogout);
    router.get('/api/admin/verify-session', verifyAdmin, adminController.verifyAdminSession);

    router.get('/api/admin/operators', verifyAdmin, requireRole(ROLES.SUPER_ADMIN), adminController.listOperators);
    router.post('/api/admin/operators', verifyAdmin, requireRole(ROLES.SUPER_ADMIN), adminController.createOperator);
    router.get('/api/admin/activity-log', verifyAdmin, requirePermission('logs:read'), adminController.getActivityLogsAdmin);
    router.get('/api/admin/security/status', verifyAdmin, adminController.getSecurityStatus);

    // ==========================================
    // OPERATIONS & INTELLIGENCE DASHBOARD API
    // ==========================================
    router.use('/api/operations', responseIntegrityMiddleware, (req, res, next) => {
        if (['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method)) {
            return operationsWriteLimiter(req, res, next);
        }
        return next();
    });
    router.get('/api/operations/overview', verifyAdmin, requirePermission('ops:overview'), operationsController.getOverview);
    router.get('/api/operations/search', verifyAdmin, requirePermission('ops:read'), operationsController.globalSearch);

    router.get('/api/operations/analytics/registrations', verifyAdmin, requirePermission('ops:registrations:read'), operationsController.getRegistrationAnalytics);
    router.get('/api/operations/teams/:id', verifyAdmin, requirePermission('ops:registrations:read'), operationsController.getTeamDetails);

    router.get('/api/operations/analytics/sponsorships', verifyAdmin, requirePermission('ops:sponsors:read'), operationsController.getSponsorshipAnalytics);
    router.get('/api/operations/sponsors', verifyAdmin, requirePermission('ops:sponsors:read'), operationsController.listSponsors);
    router.post('/api/operations/sponsors', verifyAdmin, requirePermission('ops:sponsors:write'), operationsController.createSponsor);
    router.get('/api/operations/sponsors/:id', verifyAdmin, requirePermission('ops:sponsors:read'), operationsController.getSponsorDetails);
    router.patch('/api/operations/sponsors/:id', verifyAdmin, requirePermission('ops:sponsors:write'), operationsController.updateSponsor);
    router.post('/api/operations/sponsors/:id/activities', verifyAdmin, requirePermission('ops:sponsors:write'), operationsController.addSponsorActivity);

    router.get('/api/operations/departments', verifyAdmin, requirePermission('ops:tasks:read'), operationsController.listDepartments);
    router.post('/api/operations/departments', verifyAdmin, requirePermission('ops:tasks:manage'), operationsController.createDepartment);
    router.patch('/api/operations/departments/:id', verifyAdmin, requirePermission('ops:tasks:manage'), operationsController.updateDepartment);

    router.get('/api/operations/organizers', verifyAdmin, requirePermission('ops:tasks:read'), operationsController.listOrganizers);
    router.post('/api/operations/organizers', verifyAdmin, requirePermission('ops:organizers:manage'), operationsController.createOrganizer);
    router.patch('/api/operations/organizers/:id', verifyAdmin, requirePermission('ops:organizers:manage'), operationsController.updateOrganizer);
    router.get('/api/operations/analytics/organizers', verifyAdmin, requirePermission('ops:tasks:read'), operationsController.getOrganizerAndTaskAnalytics);

    router.get('/api/operations/analytics/tasks', verifyAdmin, requirePermission('ops:tasks:read'), operationsController.getOrganizerAndTaskAnalytics);
    router.get('/api/operations/tasks', verifyAdmin, requirePermission('ops:tasks:read'), operationsController.listTasks);
    router.post('/api/operations/tasks', verifyAdmin, requirePermission('ops:tasks:manage'), operationsController.createTask);
    router.patch('/api/operations/tasks/:id', verifyAdmin, requirePermission('ops:tasks:write'), operationsController.updateTask);

    router.get('/api/operations/daily-reports', verifyAdmin, requirePermission('ops:reports:read'), operationsController.listWorkReports);
    router.post('/api/operations/daily-reports', verifyAdmin, requirePermission('ops:reports:write'), operationsController.createWorkReport);
    router.patch('/api/operations/daily-reports/:id/review', verifyAdmin, requirePermission('ops:reports:review'), operationsController.reviewWorkReport);

    router.get('/api/operations/analytics/readiness', verifyAdmin, requirePermission('ops:overview'), operationsController.getReadinessAnalytics);
    router.get('/api/operations/milestones', verifyAdmin, requirePermission('ops:overview'), operationsController.listMilestones);
    router.post('/api/operations/milestones', verifyAdmin, requirePermission('ops:milestones:manage'), operationsController.createMilestone);
    router.patch('/api/operations/milestones/:id', verifyAdmin, requirePermission('ops:milestones:manage'), operationsController.updateMilestone);

    router.get('/api/operations/financials', verifyAdmin, requirePermission('ops:financials:read'), operationsController.getFinancials);
    router.get('/api/operations/expenses', verifyAdmin, requirePermission('ops:financials:read'), operationsController.listExpenses);
    router.post('/api/operations/expenses', verifyAdmin, requirePermission('ops:financials:write'), operationsController.createExpense);
    router.patch('/api/operations/expenses/:id', verifyAdmin, requirePermission('ops:financials:write'), operationsController.updateExpense);

    router.get('/api/operations/attendance', verifyAdmin, requirePermission('ops:attendance:read'), operationsController.getAttendanceAnalytics);

    router.get('/api/operations/notifications', verifyAdmin, requirePermission('ops:notifications:read'), operationsController.getNotifications);
    router.post('/api/operations/notifications/read', verifyAdmin, requirePermission('ops:notifications:read'), operationsController.markNotificationRead);

    router.get('/api/operations/targets', verifyAdmin, requirePermission('ops:overview'), operationsController.listTargets);
    router.post('/api/operations/targets', verifyAdmin, requirePermission('ops:targets:manage'), operationsController.createTarget);
    router.delete('/api/operations/targets/:id', verifyAdmin, requirePermission('ops:targets:manage'), operationsController.deleteTarget);

    router.get('/api/operations/reports/export/:type', verifyAdmin, requirePermission('ops:export'), operationsController.exportReport);

    return router;
}

module.exports = {
    createRouter
};
