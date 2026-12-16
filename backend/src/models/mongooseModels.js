'use strict';

const mongoose = require('mongoose');

const teamSchema = new mongoose.Schema({
    team_id: { type: String, unique: true, required: true, index: true },
    name: { type: String, required: true },
    name_lower: { type: String, index: true },
    email: { type: String, required: true },
    email_lower: { type: String, index: true },
    event: { type: String, default: 'XPLOITX 2027 National CTF' },
    participation_type: { type: String, default: 'offline' },
    day: { type: String, default: 'Day 1 & 2' },
    transaction_id: { type: String, index: true },
    payment_proof: String,
    payment_proof_data: String,
    payment_verified: { type: Number, default: 0, index: true },
    rejection_reason: String,
    verified_by: String,
    verified_at: Date,
    amount_inr: { type: Number, default: 150 },
    terms_version: { type: String, default: 'v2027.1' },
    terms_accepted_at: { type: Date, default: Date.now },
    created_at: { type: Date, default: Date.now, index: true }
});

const memberSchema = new mongoose.Schema({
    team_id: { type: String, required: true, index: true },
    name: { type: String, required: true },
    age: Number,
    email: { type: String, index: true },
    email_lower: { type: String, index: true },
    phone: { type: String, index: true },
    whatsapp: String,
    college: String,
    district: String,
    state: String,
    department: String,
    year: String,
    register_no: String,
    country: { type: String, default: 'India' },
    role: { type: String, enum: ['LEADER', 'MEMBER'], default: 'MEMBER' },
    attendance_status: { type: String, default: 'ABSENT' },
    entry_time: Date,
    laptop_ack: { type: Boolean, default: false },
    internet_ack: { type: Boolean, default: false },
    tech_ack_timestamp: Date,
    tech_ack_policy_version: String
});

const technicalAcknowledgementSchema = new mongoose.Schema({
    participant_id: { type: String, required: true, index: true },
    team_id: { type: String, required: true, index: true },
    member_email: String,
    member_role: String,
    laptop_acknowledged: { type: Boolean, required: true, default: false },
    internet_acknowledged: { type: Boolean, required: true, default: false },
    accepted_at: { type: Date, required: true, default: Date.now },
    policy_version: { type: String, required: true },
    created_at: { type: Date, default: Date.now }
});

const attendanceSchema = new mongoose.Schema({
    team_id: { type: String, unique: true, required: true, index: true },
    team_name: String,
    team_leader_name: String,
    team_leader_phone: String,
    status: { type: String, default: 'ABSENT' },
    entry_time: { type: Date, default: Date.now },
    marked_by: String
});

const otpSchema = new mongoose.Schema({
    email: { type: String, required: true, index: true },
    purpose: { type: String, default: 'registration', index: true },
    otp: { type: String, required: true },
    expires_at: { type: Date, required: true, index: { expires: 0 } },
    attempts: { type: Number, default: 0 },
    last_sent_at: { type: Date, default: Date.now },
    created_at: { type: Date, default: Date.now }
});

const phoneOtpSchema = new mongoose.Schema({
    phone: { type: String, required: true, index: true },
    purpose: { type: String, default: 'registration', index: true },
    otp: { type: String, required: true },
    expires_at: { type: Date, required: true, index: { expires: 0 } },
    attempts: { type: Number, default: 0 },
    last_sent_at: { type: Date, default: Date.now },
    created_at: { type: Date, default: Date.now }
});

const registrationDraftSchema = new mongoose.Schema({
    draft_token: { type: String, unique: true, required: true, index: true },
    participation_type: { type: String, default: 'offline' },
    step: { type: Number, default: 1 },
    team_name: String,
    leader_email: String,
    leader_phone: String,
    email_verified: { type: Number, default: 0 },
    phone_verified: { type: Number, default: 0 },
    terms_version: String,
    terms_accepted_at: Date,
    team_size: { type: Number, default: 1 },
    draft_data: String,
    created_at: { type: Date, default: Date.now },
    expires_at: { type: Date, required: true, index: { expires: 0 } }
});

const teamChangeRequestSchema = new mongoose.Schema({
    team_id: { type: String, required: true, index: true },
    team_db_id: { type: String },
    requester_member_id: { type: String, required: true },
    requester_name: { type: String, required: true },
    requester_email: { type: String, required: true },
    requester_role: { type: String, required: true },
    request_type: { type: String, required: true },
    target_member_id: String,
    target_member_name: String,
    requested_data: { type: String, required: true },
    current_data: String,
    status: { type: String, default: 'PENDING', enum: ['PENDING', 'APPROVED', 'REJECTED'], index: true },
    admin_notes: String,
    reviewed_by: String,
    reviewed_at: Date,
    created_at: { type: Date, default: Date.now, index: true }
});

const teamNotificationSchema = new mongoose.Schema({
    team_id: { type: String, required: true, index: true },
    title: { type: String, required: true },
    message: { type: String, required: true },
    type: { type: String, default: 'INFO' },
    is_read: { type: Number, default: 0 },
    created_at: { type: Date, default: Date.now, index: true }
});

const teamMessageSchema = new mongoose.Schema({
    team_id: { type: String, required: true, index: true },
    sender_type: { type: String, required: true, enum: ['TEAM', 'ADMIN'] },
    sender_name: { type: String, required: true },
    sender_email: String,
    sender_role: String,
    message_text: { type: String, required: true },
    category: { type: String, default: 'General' },
    is_read: { type: Number, default: 0, index: true },
    idempotency_key: { type: String, sparse: true, unique: true },
    created_at: { type: Date, default: Date.now, index: true }
});

const announcementSchema = new mongoose.Schema({
    title: { type: String, required: true },
    content: { type: String, required: true },
    category: { type: String, required: true, default: 'General' },
    target_audience: { type: String, default: 'ALL', index: true },
    author_name: { type: String, required: true },
    is_urgent: { type: Number, default: 0, index: true },
    idempotency_key: { type: String, sparse: true, unique: true },
    created_at: { type: Date, default: Date.now, index: true }
});

const announcementReadSchema = new mongoose.Schema({
    announcement_id: { type: String, required: true, index: true },
    team_id: { type: String, required: true, index: true },
    read_at: { type: Date, default: Date.now }
});
announcementReadSchema.index({ announcement_id: 1, team_id: 1 }, { unique: true });

const odLetterSchema = new mongoose.Schema({
    team_id: { type: String, required: true, index: true },
    team_db_id: { type: String },
    reference_id: { type: String, unique: true, required: true, index: true },
    status: { type: String, required: true, default: 'PENDING', enum: ['PENDING', 'APPROVED', 'REJECTED', 'REVOKED'], index: true },
    requested_by_member_id: String,
    requested_by_name: String,
    requested_by_email: String,
    requested_at: { type: Date, default: Date.now },
    reviewed_by: String,
    reviewed_at: Date,
    admin_notes: String,
    rejection_reason: String,
    revocation_reason: String,
    revoked_at: Date,
    roster_snapshot: String,
    verification_hash: String,
    download_count: { type: Number, default: 0 },
    last_downloaded_at: Date,
    created_at: { type: Date, default: Date.now, index: true }
});

const revokedTokenSchema = new mongoose.Schema({
    token_hash: { type: String, unique: true, required: true, index: true },
    expires_at: { type: Date, required: true, index: { expires: 0 } },
    created_at: { type: Date, default: Date.now }
});

const activityLogSchema = new mongoose.Schema({
    timestamp: { type: String, required: true },
    actor: { type: String, default: 'SYSTEM' },
    actor_role: { type: String, default: 'system' },
    ip: { type: String, default: '' },
    action: { type: String, required: true, index: true },
    details: { type: String, default: '' },
    formatted: { type: String, required: true },
    created_at: { type: Date, default: Date.now, index: true }
});

const counterSchema = new mongoose.Schema({
    _id: { type: String, required: true },
    seq: { type: Number, default: 0 }
});

const adminUserSchema = new mongoose.Schema({
    username: { type: String, required: true },
    username_lower: { type: String, unique: true, required: true, index: true },
    email: String,
    role: {
        type: String,
        required: true,
        enum: ['super_admin', 'admin', 'operations_manager', 'coordinator', 'sponsorship_lead', 'registration_manager', 'team_member', 'attendance_manager'],
        default: 'admin'
    },
    password_hash: { type: String, required: true },
    mfa_enabled: { type: Boolean, default: false },
    mfa_secret: String,
    is_active: { type: Boolean, default: true },
    failed_attempts: { type: Number, default: 0 },
    locked_until: Date,
    last_login_at: Date,
    created_at: { type: Date, default: Date.now }
});

const paymentProofBlobSchema = new mongoose.Schema({
    filename: { type: String, unique: true, required: true, index: true },
    team_id: { type: String, index: true },
    mime_type: { type: String, required: true },
    size_bytes: { type: Number, required: true },
    data_base64: { type: String, required: true },
    created_at: { type: Date, default: Date.now }
});

const usedCaptchaSchema = new mongoose.Schema({
    nonce: { type: String, unique: true, required: true, index: true },
    expires_at: { type: Date, required: true, index: { expires: 0 } }
});

const internationalInterestSchema = new mongoose.Schema({
    name: { type: String, required: true },
    email: { type: String, unique: true, required: true, index: true },
    country: { type: String, required: true },
    organization: String,
    role_type: { type: String, default: 'Student' },
    track_interest: { type: String, default: 'International Online' },
    created_at: { type: Date, default: Date.now }
});

// ==========================================
// OPERATIONS & INTELLIGENCE DASHBOARD SCHEMAS
// ==========================================
const sponsorSchema = new mongoose.Schema({
    sponsor_id: { type: String, unique: true, required: true, index: true },
    company_name: { type: String, required: true },
    company_name_lower: { type: String, unique: true, required: true, index: true },
    website: { type: String, default: '' },
    contact_person: { type: String, required: true },
    designation: { type: String, default: '' },
    email: { type: String, default: '' },
    email_lower: { type: String, index: true, default: '' },
    phone: { type: String, default: '' },
    industry: { type: String, default: '' },
    location: { type: String, default: '' },
    country: { type: String, default: 'India' },
    sponsorship_category: { type: String, default: 'General' },
    expected_amount: { type: Number, default: 0, min: 0 },
    negotiated_amount: { type: Number, default: 0, min: 0 },
    committed_amount: { type: Number, default: 0, min: 0 },
    received_amount: { type: Number, default: 0, min: 0 },
    status: { type: String, default: 'Not Contacted', index: true },
    communication_method: { type: String, default: 'Initial Email' },
    assigned_organizer: { type: String, default: '' },
    contacted_by: { type: String, default: '' },
    first_contact_at: Date,
    last_contact_at: Date,
    next_follow_up_at: { type: Date, index: true },
    confirmed_at: { type: String, default: '' },
    notes: { type: String, default: '' },
    proposal_url: { type: String, default: '' },
    created_by: { type: String, default: 'SYSTEM' },
    created_at: { type: Date, default: Date.now, index: true },
    updated_at: { type: Date, default: Date.now }
});

const sponsorActivitySchema = new mongoose.Schema({
    activity_id: { type: String, unique: true, required: true, index: true },
    sponsor_id: { type: String, required: true, index: true },
    activity_type: { type: String, required: true, index: true },
    activity_date: { type: Date, required: true, default: Date.now, index: true },
    performed_by: { type: String, required: true },
    outcome: { type: String, default: '' },
    notes: { type: String, default: '' },
    next_action: { type: String, default: '' },
    next_follow_up_at: Date,
    status_after: { type: String, default: '' },
    created_at: { type: Date, default: Date.now }
});
sponsorActivitySchema.index({ sponsor_id: 1, activity_date: -1 });

const taskDepartmentSchema = new mongoose.Schema({
    dept_id: { type: String, unique: true, required: true, index: true },
    name: { type: String, required: true },
    name_lower: { type: String, unique: true, required: true, index: true },
    description: { type: String, default: '' },
    lead_member_id: { type: String, default: '' },
    is_active: { type: Boolean, default: true },
    created_at: { type: Date, default: Date.now },
    updated_at: { type: Date, default: Date.now }
});

const organizerMemberSchema = new mongoose.Schema({
    member_id: { type: String, unique: true, required: true, index: true },
    admin_username: { type: String, default: '', index: true },
    full_name: { type: String, required: true },
    email: { type: String, default: '' },
    email_lower: { type: String, unique: true, required: true, index: true },
    phone: { type: String, default: '' },
    department: { type: String, required: true, index: true },
    designation: { type: String, default: 'Coordinator' },
    reporting_manager: { type: String, default: '' },
    joining_date: { type: String, default: '' },
    responsibilities: { type: String, default: '' },
    is_active: { type: Boolean, default: true, index: true },
    created_at: { type: Date, default: Date.now },
    updated_at: { type: Date, default: Date.now }
});

const taskSchema = new mongoose.Schema({
    task_id: { type: String, unique: true, required: true, index: true },
    title: { type: String, required: true },
    description: { type: String, default: '' },
    department: { type: String, required: true, index: true },
    assigned_to: { type: String, default: '', index: true },
    assigned_to_name: { type: String, default: '' },
    created_by: { type: String, required: true },
    priority: { type: String, default: 'Medium', index: true },
    status: { type: String, default: 'Not Started', index: true },
    progress: { type: Number, default: 0, min: 0, max: 100 },
    start_date: Date,
    due_date: { type: Date, index: true },
    expected_completion_date: Date,
    completed_at: { type: Date, index: true },
    dependencies: { type: [String], default: [] },
    blockers: { type: String, default: '' },
    attachments: { type: [String], default: [] },
    comments: { type: [{ author: String, text: String, created_at: Date }], default: [] },
    completion_notes: { type: String, default: '' },
    created_at: { type: Date, default: Date.now, index: true },
    updated_at: { type: Date, default: Date.now }
});

const dailyWorkReportSchema = new mongoose.Schema({
    report_id: { type: String, unique: true, required: true, index: true },
    report_date: { type: String, required: true, index: true },
    member_id: { type: String, required: true, index: true },
    member_name: { type: String, required: true },
    department: { type: String, required: true, index: true },
    tasks_worked_on: { type: [String], default: [] },
    completed_work: { type: String, required: true },
    ongoing_work: { type: String, default: '' },
    blockers: { type: String, default: '' },
    support_required: { type: String, default: '' },
    next_day_plan: { type: String, default: '' },
    time_spent_hours: { type: Number, default: 0, min: 0 },
    attachments: { type: [String], default: [] },
    review_status: { type: String, default: 'PENDING', enum: ['PENDING', 'ACKNOWLEDGED', 'NEEDS_FOLLOWUP'], index: true },
    reviewed_by: { type: String, default: '' },
    reviewed_at: Date,
    review_comments: { type: String, default: '' },
    submitted_by: { type: String, required: true },
    submitted_at: { type: Date, default: Date.now, index: true },
    updated_at: { type: Date, default: Date.now }
});
dailyWorkReportSchema.index({ report_date: -1, member_id: 1 });

const operationalTargetSchema = new mongoose.Schema({
    target_id: { type: String, unique: true, required: true, index: true },
    metric: { type: String, required: true, index: true },
    label: { type: String, required: true },
    department: { type: String, default: 'ALL', index: true },
    target_value: { type: Number, required: true, min: 0 },
    start_date: { type: String, required: true, index: true },
    end_date: { type: String, default: '' },
    created_by: { type: String, required: true },
    created_at: { type: Date, default: Date.now },
    updated_at: { type: Date, default: Date.now }
});

const preparationMilestoneSchema = new mongoose.Schema({
    milestone_id: { type: String, unique: true, required: true, index: true },
    category: { type: String, required: true, index: true },
    title: { type: String, required: true },
    description: { type: String, default: '' },
    department: { type: String, default: 'Event Management' },
    status: { type: String, default: 'Pending', enum: ['Pending', 'In Progress', 'Completed', 'Blocked'], index: true },
    target_value: { type: Number, default: 100, min: 1 },
    current_value: { type: Number, default: 0, min: 0 },
    unit: { type: String, default: '%' },
    responsible_person: { type: String, default: '' },
    due_date: { type: String, default: '' },
    dependencies: { type: [String], default: [] },
    evidence: { type: String, default: '' },
    notes: { type: String, default: '' },
    updated_by: { type: String, default: 'SYSTEM' },
    updated_at: { type: Date, default: Date.now },
    created_at: { type: Date, default: Date.now }
});

const expenseSchema = new mongoose.Schema({
    expense_id: { type: String, unique: true, required: true, index: true },
    category: { type: String, required: true, index: true },
    description: { type: String, required: true },
    amount: { type: Number, required: true, min: 0 },
    expense_date: { type: String, required: true, index: true },
    department: { type: String, required: true, index: true },
    recorded_by: { type: String, required: true },
    payment_status: { type: String, default: 'UNPAID', enum: ['PAID', 'UNPAID', 'REIMBURSED'] },
    approval_status: { type: String, default: 'PENDING', enum: ['PENDING', 'APPROVED', 'REJECTED'], index: true },
    approved_by: { type: String, default: '' },
    approved_at: Date,
    supporting_doc: { type: String, default: '' },
    notes: { type: String, default: '' },
    created_at: { type: Date, default: Date.now },
    updated_at: { type: Date, default: Date.now }
});

const opsNotificationReadSchema = new mongoose.Schema({
    username_lower: { type: String, required: true, index: true },
    notification_key: { type: String, required: true },
    read_at: { type: Date, default: Date.now }
});
opsNotificationReadSchema.index({ username_lower: 1, notification_key: 1 }, { unique: true });

const Team = mongoose.models.Team || mongoose.model('Team', teamSchema);
const Member = mongoose.models.Member || mongoose.model('Member', memberSchema);
const Attendance = mongoose.models.Attendance || mongoose.model('Attendance', attendanceSchema);
const Otp = mongoose.models.Otp || mongoose.model('Otp', otpSchema);
const PhoneOtp = mongoose.models.PhoneOtp || mongoose.model('PhoneOtp', phoneOtpSchema);
const ActivityLog = mongoose.models.ActivityLog || mongoose.model('ActivityLog', activityLogSchema);
const TechnicalAcknowledgement = mongoose.models.TechnicalAcknowledgement || mongoose.model('TechnicalAcknowledgement', technicalAcknowledgementSchema);
const RegistrationDraft = mongoose.models.RegistrationDraft || mongoose.model('RegistrationDraft', registrationDraftSchema);
const TeamChangeRequest = mongoose.models.TeamChangeRequest || mongoose.model('TeamChangeRequest', teamChangeRequestSchema);
const TeamNotification = mongoose.models.TeamNotification || mongoose.model('TeamNotification', teamNotificationSchema);
const TeamMessage = mongoose.models.TeamMessage || mongoose.model('TeamMessage', teamMessageSchema);
const Announcement = mongoose.models.Announcement || mongoose.model('Announcement', announcementSchema);
const AnnouncementRead = mongoose.models.AnnouncementRead || mongoose.model('AnnouncementRead', announcementReadSchema);
const OdLetter = mongoose.models.OdLetter || mongoose.model('OdLetter', odLetterSchema);
const RevokedToken = mongoose.models.RevokedToken || mongoose.model('RevokedToken', revokedTokenSchema);
const Counter = mongoose.models.Counter || mongoose.model('Counter', counterSchema);
const AdminUser = mongoose.models.AdminUser || mongoose.model('AdminUser', adminUserSchema);
const PaymentProofBlob = mongoose.models.PaymentProofBlob || mongoose.model('PaymentProofBlob', paymentProofBlobSchema);
const UsedCaptcha = mongoose.models.UsedCaptcha || mongoose.model('UsedCaptcha', usedCaptchaSchema);
const InternationalInterest = mongoose.models.InternationalInterest || mongoose.model('InternationalInterest', internationalInterestSchema);
const Sponsor = mongoose.models.Sponsor || mongoose.model('Sponsor', sponsorSchema);
const SponsorActivity = mongoose.models.SponsorActivity || mongoose.model('SponsorActivity', sponsorActivitySchema);
const TaskDepartment = mongoose.models.TaskDepartment || mongoose.model('TaskDepartment', taskDepartmentSchema);
const OrganizerMember = mongoose.models.OrganizerMember || mongoose.model('OrganizerMember', organizerMemberSchema);
const Task = mongoose.models.Task || mongoose.model('Task', taskSchema);
const DailyWorkReport = mongoose.models.DailyWorkReport || mongoose.model('DailyWorkReport', dailyWorkReportSchema);
const OperationalTarget = mongoose.models.OperationalTarget || mongoose.model('OperationalTarget', operationalTargetSchema);
const PreparationMilestone = mongoose.models.PreparationMilestone || mongoose.model('PreparationMilestone', preparationMilestoneSchema);
const Expense = mongoose.models.Expense || mongoose.model('Expense', expenseSchema);
const OpsNotificationRead = mongoose.models.OpsNotificationRead || mongoose.model('OpsNotificationRead', opsNotificationReadSchema);

module.exports = {
    Team,
    Member,
    Attendance,
    Otp,
    PhoneOtp,
    ActivityLog,
    TechnicalAcknowledgement,
    RegistrationDraft,
    TeamChangeRequest,
    TeamNotification,
    TeamMessage,
    Announcement,
    AnnouncementRead,
    OdLetter,
    RevokedToken,
    Counter,
    AdminUser,
    PaymentProofBlob,
    UsedCaptcha,
    InternationalInterest,
    Sponsor,
    SponsorActivity,
    TaskDepartment,
    OrganizerMember,
    Task,
    DailyWorkReport,
    OperationalTarget,
    PreparationMilestone,
    Expense,
    OpsNotificationRead
};
