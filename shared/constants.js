'use strict';

/**
 * Shared authoritative domain constants for XPLOITX International 2027.
 * Used across backend services/validators and kept consistent with frontend rules.
 */

const EVENT_INFO = Object.freeze({
    NAME: 'XPLOITX INTERNATIONAL 2027',
    SHORT_NAME: 'XPLOITX 2027',
    HOST_INSTITUTION: 'Prathyusha Engineering College (Autonomous)',
    DEPARTMENT: 'Department of Cyber Security',
    DATES_DISPLAY: '10 - 11 February 2027',
    DURATION_HOURS: 24,
    FORMAT: 'Hybrid (24-Hour On-Campus National + Online International)',
    TERMS_VERSION: 'v2027.1',
    TECH_POLICY_VERSION: 'v2027.1',
    DEFAULT_APP_URL: 'https://xploitx-2027-sepia.vercel.app'
});

const TEAM_LIMITS = Object.freeze({
    MIN_MEMBERS: 1,
    MAX_MEMBERS: 4,
    MIN_AGE: 15,
    MAX_AGE: 65
});

const NATIONAL_PACKAGE_PRICING = Object.freeze({
    1: 150,
    2: 300,
    3: 450,
    4: 600
});

const PAYMENT_STATUS = Object.freeze({
    PENDING: 0,
    VERIFIED: 1,
    REJECTED: -1
});

const OD_STATUS = Object.freeze({
    PENDING: 'PENDING',
    APPROVED: 'APPROVED',
    REJECTED: 'REJECTED',
    REVOKED: 'REVOKED'
});

const ROLES = Object.freeze({
    SUPER_ADMIN: 'super_admin',
    ADMIN: 'admin',
    OPERATIONS_MANAGER: 'operations_manager',
    COORDINATOR: 'coordinator',
    SPONSORSHIP_LEAD: 'sponsorship_lead',
    REGISTRATION_MANAGER: 'registration_manager',
    TEAM_MEMBER: 'team_member',
    ATTENDANCE_MANAGER: 'attendance_manager',
    PARTICIPANT: 'participant'
});

const OPS_ADMIN_PERMISSIONS = [
    'ops:read', 'ops:overview', 'ops:registrations:read',
    'ops:sponsors:read', 'ops:sponsors:write',
    'ops:tasks:read', 'ops:tasks:write', 'ops:tasks:manage',
    'ops:reports:read', 'ops:reports:write', 'ops:reports:review',
    'ops:targets:manage', 'ops:organizers:manage', 'ops:milestones:manage',
    'ops:financials:read', 'ops:financials:write', 'ops:expenses:approve',
    'ops:attendance:read',
    'ops:export', 'ops:notifications:read'
];

const ROLE_PERMISSIONS = Object.freeze({
    [ROLES.SUPER_ADMIN]: ['*'],
    [ROLES.ADMIN]: [
        'teams:read', 'teams:update',
        'payments:verify', 'payments:reject', 'payments:restore',
        'od:read', 'od:approve', 'od:reject', 'od:revoke', 'od:download',
        'change_requests:review',
        'comms:read', 'comms:send', 'announcements:publish',
        'attendance:read', 'attendance:write',
        'logs:read', 'uploads:read',
        ...OPS_ADMIN_PERMISSIONS
    ],
    [ROLES.OPERATIONS_MANAGER]: [
        'teams:read', 'logs:read',
        'ops:read', 'ops:overview', 'ops:registrations:read',
        'ops:sponsors:read',
        'ops:tasks:read', 'ops:tasks:write', 'ops:tasks:manage',
        'ops:reports:read', 'ops:reports:write', 'ops:reports:review',
        'ops:targets:manage', 'ops:organizers:manage', 'ops:milestones:manage',
        'ops:financials:read', 'ops:financials:write', 'ops:attendance:read',
        'ops:export', 'ops:notifications:read'
    ],
    [ROLES.COORDINATOR]: [
        'teams:read',
        'od:read', 'od:approve', 'od:reject', 'od:revoke', 'od:download',
        'change_requests:review',
        'comms:read', 'comms:send', 'announcements:publish',
        'attendance:read', 'logs:read', 'uploads:read',
        'ops:read', 'ops:overview', 'ops:registrations:read',
        'ops:sponsors:read',
        'ops:tasks:read', 'ops:tasks:write', 'ops:tasks:manage',
        'ops:reports:read', 'ops:reports:write', 'ops:reports:review',
        'ops:milestones:manage', 'ops:financials:read', 'ops:attendance:read',
        'ops:export', 'ops:notifications:read'
    ],
    [ROLES.SPONSORSHIP_LEAD]: [
        'ops:read', 'ops:overview',
        'ops:sponsors:read', 'ops:sponsors:write',
        'ops:financials:read',
        'ops:reports:read', 'ops:reports:write',
        'ops:export', 'ops:notifications:read'
    ],
    [ROLES.REGISTRATION_MANAGER]: [
        'teams:read', 'teams:update',
        'payments:verify', 'payments:reject', 'payments:restore',
        'od:read', 'change_requests:review',
        'comms:read', 'comms:send',
        'uploads:read',
        'ops:read', 'ops:overview', 'ops:registrations:read',
        'ops:reports:read', 'ops:export', 'ops:notifications:read'
    ],
    [ROLES.TEAM_MEMBER]: [
        'ops:read', 'ops:overview',
        'ops:tasks:read', 'ops:tasks:write',
        'ops:reports:read', 'ops:reports:write',
        'ops:notifications:read'
    ],
    [ROLES.ATTENDANCE_MANAGER]: [
        'attendance:read', 'attendance:write', 'teams:read_summary'
    ],
    [ROLES.PARTICIPANT]: [
        'portal:self_read', 'portal:self_request', 'portal:od_request', 'portal:od_download', 'portal:messages'
    ]
});

const REPORTING_TIMEZONE = 'Asia/Kolkata';

const SPONSOR_STATUSES = Object.freeze([
    'Not Contacted',
    'Contacted',
    'Proposal Sent',
    'Follow-up Required',
    'Interested',
    'Negotiation',
    'Confirmed',
    'Amount Received',
    'Rejected',
    'Not Interested',
    'No Response',
    'On Hold'
]);

const SPONSOR_POSITIVE_STATUSES = Object.freeze([
    'Interested',
    'Negotiation',
    'Confirmed',
    'Amount Received'
]);

const SPONSOR_ACTIVITY_TYPES = Object.freeze([
    'Initial Email',
    'Phone Call',
    'WhatsApp Contact',
    'Meeting',
    'Proposal Sent',
    'Follow-up',
    'Negotiation',
    'Confirmation',
    'Payment Received',
    'Other Communication'
]);

const TASK_STATUSES = Object.freeze([
    'Not Started',
    'Assigned',
    'In Progress',
    'Under Review',
    'Completed',
    'On Hold',
    'Blocked',
    'Overdue'
]);

const TASK_PRIORITIES = Object.freeze([
    'Critical',
    'High',
    'Medium',
    'Low'
]);

const DEFAULT_TASK_DEPARTMENTS = Object.freeze([
    'Technical',
    'Web Development',
    'Cyber Security',
    'Sponsorship',
    'Marketing',
    'Design',
    'Content',
    'Registration',
    'Event Management',
    'Finance',
    'Logistics',
    'Documentation',
    'Media and Public Relations'
]);

const EXPENSE_CATEGORIES = Object.freeze([
    'Infrastructure & Cloud',
    'Marketing & Promotions',
    'Venue & Logistics',
    'Food & Hospitality',
    'Prizes & Swag',
    'Printing & Stationery',
    'Speaker & Guest Travel',
    'Other'
]);

const ALLOWED_PROOF_MIME_TYPES = Object.freeze([
    'image/png',
    'image/jpeg',
    'image/webp',
    'application/pdf'
]);

const ALLOWED_PROOF_EXTENSIONS = Object.freeze(['.png', '.jpg', '.jpeg', '.webp', '.pdf']);

const COOKIE_NAMES = Object.freeze({
    ADMIN: 'xploitx_admin_session',
    PORTAL: 'xploitx_portal_session',
    ATTENDANCE: 'xploitx_attendance_session'
});

module.exports = {
    EVENT_INFO,
    TEAM_LIMITS,
    NATIONAL_PACKAGE_PRICING,
    PAYMENT_STATUS,
    OD_STATUS,
    ROLES,
    ROLE_PERMISSIONS,
    ALLOWED_PROOF_MIME_TYPES,
    ALLOWED_PROOF_EXTENSIONS,
    COOKIE_NAMES,
    REPORTING_TIMEZONE,
    SPONSOR_STATUSES,
    SPONSOR_POSITIVE_STATUSES,
    SPONSOR_ACTIVITY_TYPES,
    TASK_STATUSES,
    TASK_PRIORITIES,
    DEFAULT_TASK_DEPARTMENTS,
    EXPENSE_CATEGORIES
};
