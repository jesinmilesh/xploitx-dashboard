'use strict';

const { z } = require('zod');
const {
    SPONSOR_STATUSES,
    SPONSOR_ACTIVITY_TYPES,
    TASK_STATUSES,
    TASK_PRIORITIES
} = require('../../../shared/constants');

const dateKeySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD');
const optionalDateStr = z.union([z.string().trim().max(40), z.null(), z.undefined()]).optional();

const sponsorCreateSchema = z.object({
    company_name: z.string().trim().min(2, 'Company name must be at least 2 characters').max(140),
    website: z.string().trim().max(250).optional().default(''),
    contact_person: z.string().trim().min(2, 'Contact person is required').max(120),
    designation: z.string().trim().max(100).optional().default(''),
    email: z.string().trim().email('Invalid email address').optional().or(z.literal('')).default(''),
    phone: z.string().trim().max(30).optional().default(''),
    industry: z.string().trim().max(100).optional().default(''),
    location: z.string().trim().max(120).optional().default(''),
    country: z.string().trim().max(80).optional().default('India'),
    sponsorship_category: z.string().trim().max(80).optional().default('General'),
    expected_amount: z.coerce.number().min(0).max(100000000).optional().default(0),
    negotiated_amount: z.coerce.number().min(0).max(100000000).optional().default(0),
    committed_amount: z.coerce.number().min(0).max(100000000).optional().default(0),
    received_amount: z.coerce.number().min(0).max(100000000).optional().default(0),
    status: z.enum(SPONSOR_STATUSES).optional().default('Not Contacted'),
    communication_method: z.string().trim().max(50).optional().default('Initial Email'),
    assigned_organizer: z.string().trim().max(120).optional().default(''),
    contacted_by: z.string().trim().max(120).optional().default(''),
    first_contact_at: optionalDateStr,
    last_contact_at: optionalDateStr,
    next_follow_up_at: optionalDateStr,
    confirmed_at: optionalDateStr,
    notes: z.string().trim().max(3000).optional().default(''),
    proposal_url: z.string().trim().max(400).optional().default('')
});

const sponsorUpdateSchema = z.object({
    company_name: z.string().trim().min(2).max(140).optional(),
    website: z.string().trim().max(250).optional(),
    contact_person: z.string().trim().min(2).max(120).optional(),
    designation: z.string().trim().max(100).optional(),
    email: z.string().trim().email('Invalid email address').optional().or(z.literal('')),
    phone: z.string().trim().max(30).optional(),
    industry: z.string().trim().max(100).optional(),
    location: z.string().trim().max(120).optional(),
    country: z.string().trim().max(80).optional(),
    sponsorship_category: z.string().trim().max(80).optional(),
    expected_amount: z.coerce.number().min(0).max(100000000).optional(),
    negotiated_amount: z.coerce.number().min(0).max(100000000).optional(),
    committed_amount: z.coerce.number().min(0).max(100000000).optional(),
    received_amount: z.coerce.number().min(0).max(100000000).optional(),
    status: z.enum(SPONSOR_STATUSES).optional(),
    communication_method: z.string().trim().max(50).optional(),
    assigned_organizer: z.string().trim().max(120).optional(),
    contacted_by: z.string().trim().max(120).optional(),
    first_contact_at: optionalDateStr,
    last_contact_at: optionalDateStr,
    next_follow_up_at: optionalDateStr,
    confirmed_at: optionalDateStr,
    notes: z.string().trim().max(3000).optional(),
    proposal_url: z.string().trim().max(400).optional()
});

const sponsorActivitySchema = z.object({
    activity_type: z.enum(SPONSOR_ACTIVITY_TYPES),
    activity_date: optionalDateStr,
    performed_by: z.string().trim().min(1).max(120).optional(),
    outcome: z.string().trim().max(400).optional().default(''),
    notes: z.string().trim().max(2000).optional().default(''),
    next_action: z.string().trim().max(400).optional().default(''),
    next_follow_up_at: optionalDateStr,
    status_after: z.enum(SPONSOR_STATUSES).optional()
});

const departmentCreateSchema = z.object({
    name: z.string().trim().min(2, 'Department name required').max(80),
    description: z.string().trim().max(400).optional().default(''),
    lead_member_id: z.string().trim().max(50).optional().default('')
});

const departmentUpdateSchema = z.object({
    name: z.string().trim().min(2).max(80).optional(),
    description: z.string().trim().max(400).optional(),
    lead_member_id: z.string().trim().max(50).optional(),
    is_active: z.boolean().optional()
});

const organizerCreateSchema = z.object({
    full_name: z.string().trim().min(2, 'Full name is required').max(120),
    email: z.string().trim().email('Valid email required').optional().or(z.literal('')).default(''),
    phone: z.string().trim().max(30).optional().default(''),
    department: z.string().trim().min(2, 'Domain is required').max(80),
    designation: z.string().trim().max(80).optional().default('Coordinator'),
    reporting_manager: z.string().trim().max(120).optional().default(''),
    joining_date: z.union([dateKeySchema, z.literal('')]).optional().default(''),
    responsibilities: z.string().trim().max(1000).optional().default(''),
    admin_username: z.string().trim().max(60).optional().default(''),
    is_active: z.boolean().optional().default(true)
});

const organizerUpdateSchema = z.object({
    full_name: z.string().trim().min(2).max(120).optional(),
    email: z.string().trim().email('Valid email required').optional(),
    phone: z.string().trim().max(30).optional(),
    department: z.string().trim().min(2).max(80).optional(),
    designation: z.string().trim().max(80).optional(),
    reporting_manager: z.string().trim().max(120).optional(),
    joining_date: z.union([dateKeySchema, z.literal('')]).optional(),
    responsibilities: z.string().trim().max(1000).optional(),
    admin_username: z.string().trim().max(60).optional(),
    is_active: z.boolean().optional()
});

const taskCreateSchema = z.object({
    title: z.string().trim().min(3, 'Task title must be at least 3 characters').max(180),
    description: z.string().trim().max(3000).optional().default(''),
    department: z.string().trim().min(2, 'Department is required').max(80),
    assigned_to: z.string().trim().max(50).optional().default(''),
    priority: z.enum(TASK_PRIORITIES).optional().default('Medium'),
    status: z.enum(TASK_STATUSES).optional().default('Not Started'),
    progress: z.coerce.number().int().min(0).max(100).optional().default(0),
    start_date: optionalDateStr,
    due_date: optionalDateStr,
    expected_completion_date: optionalDateStr,
    dependencies: z.array(z.string().trim().max(50)).max(20).optional().default([]),
    blockers: z.string().trim().max(1000).optional().default(''),
    attachments: z.array(z.string().trim().max(300)).max(15).optional().default([]),
    completion_notes: z.string().trim().max(1500).optional().default('')
});

const taskUpdateSchema = z.object({
    title: z.string().trim().min(3).max(180).optional(),
    description: z.string().trim().max(3000).optional(),
    department: z.string().trim().min(2).max(80).optional(),
    assigned_to: z.string().trim().max(50).optional(),
    priority: z.enum(TASK_PRIORITIES).optional(),
    status: z.enum(TASK_STATUSES).optional(),
    progress: z.coerce.number().int().min(0).max(100).optional(),
    start_date: optionalDateStr,
    due_date: optionalDateStr,
    expected_completion_date: optionalDateStr,
    dependencies: z.array(z.string().trim().max(50)).max(20).optional(),
    blockers: z.string().trim().max(1000).optional(),
    attachments: z.array(z.string().trim().max(300)).max(15).optional(),
    completion_notes: z.string().trim().max(1500).optional(),
    comment: z.string().trim().min(1).max(1000).optional()
});

const workReportCreateSchema = z.object({
    report_date: dateKeySchema,
    member_id: z.string().trim().min(2, 'Member ID is required').max(50),
    department: z.string().trim().min(2).max(80).optional(),
    tasks_worked_on: z.array(z.string().trim().max(100)).max(30).optional().default([]),
    completed_work: z.string().trim().min(3, 'Completed work summary is required').max(3000),
    ongoing_work: z.string().trim().max(2000).optional().default(''),
    blockers: z.string().trim().max(2000).optional().default(''),
    support_required: z.string().trim().max(1000).optional().default(''),
    next_day_plan: z.string().trim().max(2000).optional().default(''),
    time_spent_hours: z.coerce.number().min(0).max(24).optional().default(0),
    attachments: z.array(z.string().trim().max(300)).max(15).optional().default([])
});

const workReportReviewSchema = z.object({
    review_status: z.enum(['PENDING', 'ACKNOWLEDGED', 'NEEDS_FOLLOWUP']),
    review_comments: z.string().trim().max(1000).optional().default('')
});

const operationalTargetSchema = z.object({
    metric: z.string().trim().min(2).max(80),
    label: z.string().trim().min(2).max(120),
    department: z.string().trim().max(80).optional().default('ALL'),
    target_value: z.coerce.number().min(0).max(100000000),
    start_date: dateKeySchema,
    end_date: z.union([dateKeySchema, z.literal('')]).optional().default('')
});

const preparationMilestoneSchema = z.object({
    category: z.string().trim().min(2).max(80),
    title: z.string().trim().min(2).max(150),
    description: z.string().trim().max(1500).optional().default(''),
    department: z.string().trim().max(80).optional().default('Event Management'),
    status: z.enum(['Pending', 'In Progress', 'Completed', 'Blocked']).optional().default('Pending'),
    target_value: z.coerce.number().min(1).max(1000000).optional().default(100),
    current_value: z.coerce.number().min(0).max(1000000).optional().default(0),
    unit: z.string().trim().max(20).optional().default('%'),
    responsible_person: z.string().trim().max(120).optional().default(''),
    due_date: z.union([dateKeySchema, z.literal('')]).optional().default(''),
    dependencies: z.array(z.string().trim().max(50)).max(15).optional().default([]),
    evidence: z.string().trim().max(400).optional().default(''),
    notes: z.string().trim().max(1000).optional().default('')
});

const preparationMilestoneUpdateSchema = z.object({
    category: z.string().trim().min(2).max(80).optional(),
    title: z.string().trim().min(2).max(150).optional(),
    description: z.string().trim().max(1500).optional(),
    department: z.string().trim().max(80).optional(),
    status: z.enum(['Pending', 'In Progress', 'Completed', 'Blocked']).optional(),
    target_value: z.coerce.number().min(1).max(1000000).optional(),
    current_value: z.coerce.number().min(0).max(1000000).optional(),
    unit: z.string().trim().max(20).optional(),
    responsible_person: z.string().trim().max(120).optional(),
    due_date: z.union([dateKeySchema, z.literal('')]).optional(),
    dependencies: z.array(z.string().trim().max(50)).max(15).optional(),
    evidence: z.string().trim().max(400).optional(),
    notes: z.string().trim().max(1000).optional()
});

const supportingDocSchema = z.string().trim().max(5500000, 'Bill proof image is too large (max 4MB).')
    .refine((v) => !v || /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(v) || /^https?:\/\//i.test(v), {
        message: 'Bill proof must be a valid image (PNG, JPG, WEBP, GIF) or HTTP(S) link.'
    });

const expenseCreateSchema = z.object({
    category: z.string().trim().min(2).max(80),
    description: z.string().trim().min(2, 'Item / thing name is required.').max(500),
    amount: z.coerce.number().positive('Amount must be positive').max(100000000),
    expense_date: dateKeySchema,
    department: z.string().trim().min(2).max(80),
    payment_status: z.enum(['PAID', 'UNPAID', 'REIMBURSED']).optional().default('UNPAID'),
    supporting_doc: supportingDocSchema.optional().default(''),
    notes: z.string().trim().max(1000).optional().default('')
});

const expenseUpdateSchema = z.object({
    category: z.string().trim().min(2).max(80).optional(),
    description: z.string().trim().min(2).max(500).optional(),
    amount: z.coerce.number().positive().max(100000000).optional(),
    expense_date: dateKeySchema.optional(),
    department: z.string().trim().min(2).max(80).optional(),
    payment_status: z.enum(['PAID', 'UNPAID', 'REIMBURSED']).optional(),
    approval_status: z.enum(['PENDING', 'APPROVED', 'REJECTED']).optional(),
    supporting_doc: supportingDocSchema.optional(),
    notes: z.string().trim().max(1000).optional()
});

module.exports = {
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
};
