'use strict';

async function safeAlter(db, sql) {
    try {
        await db.run(sql);
    } catch {
        // Column already exists
    }
}

async function initSqliteSchema(db) {
    if (!db) return;

    await db.exec(`
        PRAGMA journal_mode = WAL;
        PRAGMA busy_timeout = 5000;
        PRAGMA synchronous = NORMAL;
        PRAGMA foreign_keys = ON;
    `);

    await db.run(`CREATE TABLE IF NOT EXISTS teams (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        team_id TEXT UNIQUE,
        name TEXT UNIQUE,
        email TEXT UNIQUE,
        event TEXT,
        transaction_id TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        payment_proof TEXT,
        payment_proof_data TEXT,
        payment_verified INTEGER DEFAULT 0,
        rejection_reason TEXT,
        verified_by TEXT,
        verified_at DATETIME,
        amount_inr INTEGER DEFAULT 150,
        day TEXT,
        participation_type TEXT DEFAULT 'offline',
        terms_version TEXT DEFAULT 'v2027.1',
        terms_accepted_at DATETIME
    )`);

    await safeAlter(db, `ALTER TABLE teams ADD COLUMN payment_proof TEXT`);
    await safeAlter(db, `ALTER TABLE teams ADD COLUMN payment_proof_data TEXT`);
    await safeAlter(db, `ALTER TABLE teams ADD COLUMN payment_verified INTEGER DEFAULT 0`);
    await safeAlter(db, `ALTER TABLE teams ADD COLUMN rejection_reason TEXT`);
    await safeAlter(db, `ALTER TABLE teams ADD COLUMN verified_by TEXT`);
    await safeAlter(db, `ALTER TABLE teams ADD COLUMN verified_at DATETIME`);
    await safeAlter(db, `ALTER TABLE teams ADD COLUMN amount_inr INTEGER DEFAULT 150`);
    await safeAlter(db, `ALTER TABLE teams ADD COLUMN day TEXT`);
    await safeAlter(db, `ALTER TABLE teams ADD COLUMN participation_type TEXT DEFAULT 'offline'`);
    await safeAlter(db, `ALTER TABLE teams ADD COLUMN terms_version TEXT`);
    await safeAlter(db, `ALTER TABLE teams ADD COLUMN terms_accepted_at DATETIME`);

    await db.run(`CREATE TABLE IF NOT EXISTS members (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        team_db_id INTEGER,
        name TEXT,
        age INTEGER,
        email TEXT,
        phone TEXT,
        whatsapp TEXT,
        college TEXT,
        district TEXT,
        state TEXT,
        department TEXT,
        year TEXT,
        register_no TEXT,
        country TEXT DEFAULT 'India',
        role TEXT,
        attendance_status TEXT DEFAULT 'ABSENT',
        entry_time DATETIME,
        laptop_ack INTEGER DEFAULT 0,
        internet_ack INTEGER DEFAULT 0,
        tech_ack_timestamp TEXT,
        tech_ack_policy_version TEXT,
        FOREIGN KEY(team_db_id) REFERENCES teams(id) ON DELETE CASCADE
    )`);

    await safeAlter(db, `ALTER TABLE members ADD COLUMN state TEXT`);
    await safeAlter(db, `ALTER TABLE members ADD COLUMN department TEXT`);
    await safeAlter(db, `ALTER TABLE members ADD COLUMN year TEXT`);
    await safeAlter(db, `ALTER TABLE members ADD COLUMN register_no TEXT`);
    await safeAlter(db, `ALTER TABLE members ADD COLUMN country TEXT`);
    await safeAlter(db, `ALTER TABLE members ADD COLUMN attendance_status TEXT DEFAULT 'ABSENT'`);
    await safeAlter(db, `ALTER TABLE members ADD COLUMN entry_time DATETIME`);
    await safeAlter(db, `ALTER TABLE members ADD COLUMN laptop_ack INTEGER DEFAULT 0`);
    await safeAlter(db, `ALTER TABLE members ADD COLUMN internet_ack INTEGER DEFAULT 0`);
    await safeAlter(db, `ALTER TABLE members ADD COLUMN tech_ack_timestamp TEXT`);
    await safeAlter(db, `ALTER TABLE members ADD COLUMN tech_ack_policy_version TEXT`);

    await db.run(`CREATE TABLE IF NOT EXISTS technical_acknowledgements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        participant_id INTEGER,
        team_id TEXT NOT NULL,
        member_email TEXT,
        member_role TEXT,
        laptop_acknowledged INTEGER NOT NULL DEFAULT 0,
        internet_acknowledged INTEGER NOT NULL DEFAULT 0,
        accepted_at DATETIME NOT NULL,
        policy_version TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    await db.run(`CREATE TABLE IF NOT EXISTS attendance (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        team_id TEXT UNIQUE,
        team_name TEXT UNIQUE,
        team_leader_name TEXT,
        team_leader_phone TEXT,
        status TEXT DEFAULT 'ABSENT',
        entry_time DATETIME DEFAULT CURRENT_TIMESTAMP,
        marked_by TEXT
    )`);
    await safeAlter(db, `ALTER TABLE attendance ADD COLUMN marked_by TEXT`);

    await db.run(`CREATE TABLE IF NOT EXISTS otps (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        email TEXT NOT NULL,
        purpose TEXT NOT NULL DEFAULT 'registration',
        otp TEXT NOT NULL,
        expires_at DATETIME NOT NULL,
        attempts INTEGER DEFAULT 0,
        last_sent_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(email, purpose)
    )`);
    await safeAlter(db, `ALTER TABLE otps ADD COLUMN purpose TEXT DEFAULT 'registration'`);
    await safeAlter(db, `ALTER TABLE otps ADD COLUMN last_sent_at DATETIME`);

    await db.run(`CREATE TABLE IF NOT EXISTS phone_otps (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        phone TEXT NOT NULL,
        purpose TEXT NOT NULL DEFAULT 'registration',
        otp TEXT NOT NULL,
        expires_at DATETIME NOT NULL,
        attempts INTEGER DEFAULT 0,
        last_sent_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(phone, purpose)
    )`);
    await safeAlter(db, `ALTER TABLE phone_otps ADD COLUMN purpose TEXT DEFAULT 'registration'`);
    await safeAlter(db, `ALTER TABLE phone_otps ADD COLUMN last_sent_at DATETIME`);

    await db.run(`CREATE TABLE IF NOT EXISTS activity_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        timestamp TEXT,
        actor TEXT DEFAULT 'SYSTEM',
        actor_role TEXT DEFAULT 'system',
        ip TEXT DEFAULT '',
        action TEXT,
        details TEXT,
        formatted TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
    await safeAlter(db, `ALTER TABLE activity_logs ADD COLUMN actor TEXT DEFAULT 'SYSTEM'`);
    await safeAlter(db, `ALTER TABLE activity_logs ADD COLUMN actor_role TEXT DEFAULT 'system'`);
    await safeAlter(db, `ALTER TABLE activity_logs ADD COLUMN ip TEXT DEFAULT ''`);

    await db.run(`CREATE TABLE IF NOT EXISTS team_change_requests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        team_id TEXT NOT NULL,
        team_db_id INTEGER NOT NULL,
        requester_member_id INTEGER NOT NULL,
        requester_name TEXT NOT NULL,
        requester_email TEXT NOT NULL,
        requester_role TEXT NOT NULL,
        request_type TEXT NOT NULL,
        target_member_id INTEGER,
        target_member_name TEXT,
        requested_data TEXT NOT NULL,
        current_data TEXT,
        status TEXT DEFAULT 'PENDING',
        admin_notes TEXT,
        reviewed_by TEXT,
        reviewed_at DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    await db.run(`CREATE TABLE IF NOT EXISTS team_notifications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        team_id TEXT NOT NULL,
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        type TEXT DEFAULT 'INFO',
        is_read INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    await db.run(`CREATE TABLE IF NOT EXISTS team_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        team_id TEXT NOT NULL,
        sender_type TEXT NOT NULL,
        sender_name TEXT NOT NULL,
        sender_email TEXT,
        sender_role TEXT,
        message_text TEXT NOT NULL,
        category TEXT DEFAULT 'General',
        is_read INTEGER DEFAULT 0,
        idempotency_key TEXT UNIQUE,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    await db.run(`CREATE TABLE IF NOT EXISTS announcements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'General',
        target_audience TEXT DEFAULT 'ALL',
        author_name TEXT NOT NULL,
        is_urgent INTEGER DEFAULT 0,
        idempotency_key TEXT UNIQUE,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    await db.run(`CREATE TABLE IF NOT EXISTS announcement_reads (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        announcement_id INTEGER NOT NULL,
        team_id TEXT NOT NULL,
        read_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(announcement_id, team_id)
    )`);

    await db.run(`CREATE TABLE IF NOT EXISTS revoked_tokens (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        token_hash TEXT UNIQUE NOT NULL,
        expires_at DATETIME NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    await db.run(`CREATE TABLE IF NOT EXISTS od_letters (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        team_id TEXT NOT NULL,
        team_db_id INTEGER NOT NULL,
        reference_id TEXT UNIQUE NOT NULL,
        status TEXT NOT NULL DEFAULT 'PENDING',
        requested_by_member_id INTEGER,
        requested_by_name TEXT,
        requested_by_email TEXT,
        requested_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        reviewed_by TEXT,
        reviewed_at DATETIME,
        admin_notes TEXT,
        rejection_reason TEXT,
        revocation_reason TEXT,
        revoked_at DATETIME,
        roster_snapshot TEXT,
        verification_hash TEXT,
        download_count INTEGER DEFAULT 0,
        last_downloaded_at DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    await db.run(`CREATE TABLE IF NOT EXISTS registration_drafts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        draft_token TEXT UNIQUE NOT NULL,
        participation_type TEXT NOT NULL DEFAULT 'offline',
        step INTEGER DEFAULT 1,
        team_name TEXT,
        leader_email TEXT,
        leader_phone TEXT,
        email_verified INTEGER DEFAULT 0,
        phone_verified INTEGER DEFAULT 0,
        terms_version TEXT,
        terms_accepted_at DATETIME,
        team_size INTEGER DEFAULT 1,
        draft_data TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        expires_at DATETIME NOT NULL
    )`);

    await db.run(`CREATE TABLE IF NOT EXISTS counters (
        name TEXT PRIMARY KEY,
        seq INTEGER NOT NULL DEFAULT 0
    )`);

    await db.run(`CREATE TABLE IF NOT EXISTS admin_users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL,
        username_lower TEXT UNIQUE NOT NULL,
        email TEXT,
        role TEXT NOT NULL DEFAULT 'admin',
        password_hash TEXT NOT NULL,
        mfa_enabled INTEGER DEFAULT 0,
        mfa_secret TEXT,
        is_active INTEGER DEFAULT 1,
        failed_attempts INTEGER DEFAULT 0,
        locked_until DATETIME,
        last_login_at DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    await db.run(`CREATE TABLE IF NOT EXISTS payment_proof_blobs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        filename TEXT UNIQUE NOT NULL,
        team_id TEXT,
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        data_base64 TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    await db.run(`CREATE TABLE IF NOT EXISTS used_captchas (
        nonce TEXT UNIQUE NOT NULL,
        expires_at DATETIME NOT NULL
    )`);

    await db.run(`CREATE TABLE IF NOT EXISTS international_interests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        country TEXT NOT NULL,
        organization TEXT,
        role_type TEXT DEFAULT 'Student',
        track_interest TEXT DEFAULT 'International Online',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    // ==========================================
    // OPERATIONS & INTELLIGENCE DASHBOARD TABLES
    // ==========================================
    await db.run(`CREATE TABLE IF NOT EXISTS ops_sponsors (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sponsor_id TEXT UNIQUE NOT NULL,
        company_name TEXT NOT NULL,
        company_name_lower TEXT UNIQUE NOT NULL,
        website TEXT DEFAULT '',
        contact_person TEXT NOT NULL,
        designation TEXT DEFAULT '',
        email TEXT DEFAULT '',
        email_lower TEXT DEFAULT '',
        phone TEXT DEFAULT '',
        industry TEXT DEFAULT '',
        location TEXT DEFAULT '',
        country TEXT DEFAULT 'India',
        sponsorship_category TEXT DEFAULT 'General',
        expected_amount REAL DEFAULT 0,
        negotiated_amount REAL DEFAULT 0,
        committed_amount REAL DEFAULT 0,
        received_amount REAL DEFAULT 0,
        status TEXT DEFAULT 'Not Contacted',
        communication_method TEXT DEFAULT 'Initial Email',
        assigned_organizer TEXT DEFAULT '',
        contacted_by TEXT DEFAULT '',
        first_contact_at DATETIME,
        last_contact_at DATETIME,
        next_follow_up_at DATETIME,
        confirmed_at TEXT DEFAULT '',
        notes TEXT DEFAULT '',
        proposal_url TEXT DEFAULT '',
        created_by TEXT DEFAULT 'SYSTEM',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    await db.run(`CREATE TABLE IF NOT EXISTS ops_sponsor_activities (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        activity_id TEXT UNIQUE NOT NULL,
        sponsor_id TEXT NOT NULL,
        activity_type TEXT NOT NULL,
        activity_date DATETIME NOT NULL,
        performed_by TEXT NOT NULL,
        outcome TEXT DEFAULT '',
        notes TEXT DEFAULT '',
        next_action TEXT DEFAULT '',
        next_follow_up_at DATETIME,
        status_after TEXT DEFAULT '',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    await db.run(`CREATE TABLE IF NOT EXISTS ops_task_departments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        dept_id TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        name_lower TEXT UNIQUE NOT NULL,
        description TEXT DEFAULT '',
        lead_member_id TEXT DEFAULT '',
        is_active INTEGER DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    await db.run(`CREATE TABLE IF NOT EXISTS ops_organizer_members (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        member_id TEXT UNIQUE NOT NULL,
        admin_username TEXT DEFAULT '',
        full_name TEXT NOT NULL,
        email TEXT DEFAULT '',
        email_lower TEXT UNIQUE NOT NULL,
        phone TEXT DEFAULT '',
        department TEXT NOT NULL,
        designation TEXT DEFAULT 'Coordinator',
        reporting_manager TEXT DEFAULT '',
        joining_date TEXT DEFAULT '',
        responsibilities TEXT DEFAULT '',
        is_active INTEGER DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    await db.run(`CREATE TABLE IF NOT EXISTS ops_tasks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        task_id TEXT UNIQUE NOT NULL,
        title TEXT NOT NULL,
        description TEXT DEFAULT '',
        department TEXT NOT NULL,
        assigned_to TEXT DEFAULT '',
        assigned_to_name TEXT DEFAULT '',
        created_by TEXT NOT NULL,
        priority TEXT DEFAULT 'Medium',
        status TEXT DEFAULT 'Not Started',
        progress INTEGER DEFAULT 0,
        start_date DATETIME,
        due_date DATETIME,
        expected_completion_date DATETIME,
        completed_at DATETIME,
        dependencies TEXT DEFAULT '[]',
        blockers TEXT DEFAULT '',
        attachments TEXT DEFAULT '[]',
        comments TEXT DEFAULT '[]',
        completion_notes TEXT DEFAULT '',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    await db.run(`CREATE TABLE IF NOT EXISTS ops_daily_work_reports (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        report_id TEXT UNIQUE NOT NULL,
        report_date TEXT NOT NULL,
        member_id TEXT NOT NULL,
        member_name TEXT NOT NULL,
        department TEXT NOT NULL,
        tasks_worked_on TEXT DEFAULT '[]',
        completed_work TEXT NOT NULL,
        ongoing_work TEXT DEFAULT '',
        blockers TEXT DEFAULT '',
        support_required TEXT DEFAULT '',
        next_day_plan TEXT DEFAULT '',
        time_spent_hours REAL DEFAULT 0,
        attachments TEXT DEFAULT '[]',
        review_status TEXT DEFAULT 'PENDING',
        reviewed_by TEXT DEFAULT '',
        reviewed_at DATETIME,
        review_comments TEXT DEFAULT '',
        submitted_by TEXT NOT NULL,
        submitted_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    await db.run(`CREATE TABLE IF NOT EXISTS ops_operational_targets (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        target_id TEXT UNIQUE NOT NULL,
        metric TEXT NOT NULL,
        label TEXT NOT NULL,
        department TEXT DEFAULT 'ALL',
        target_value REAL NOT NULL,
        start_date TEXT NOT NULL,
        end_date TEXT DEFAULT '',
        created_by TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    await db.run(`CREATE TABLE IF NOT EXISTS ops_preparation_milestones (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        milestone_id TEXT UNIQUE NOT NULL,
        category TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT DEFAULT '',
        department TEXT DEFAULT 'Event Management',
        status TEXT DEFAULT 'Pending',
        target_value REAL DEFAULT 100,
        current_value REAL DEFAULT 0,
        unit TEXT DEFAULT '%',
        responsible_person TEXT DEFAULT '',
        due_date TEXT DEFAULT '',
        dependencies TEXT DEFAULT '[]',
        evidence TEXT DEFAULT '',
        notes TEXT DEFAULT '',
        updated_by TEXT DEFAULT 'SYSTEM',
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    await db.run(`CREATE TABLE IF NOT EXISTS ops_expenses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        expense_id TEXT UNIQUE NOT NULL,
        category TEXT NOT NULL,
        description TEXT NOT NULL,
        amount REAL NOT NULL,
        expense_date TEXT NOT NULL,
        department TEXT NOT NULL,
        recorded_by TEXT NOT NULL,
        payment_status TEXT DEFAULT 'UNPAID',
        approval_status TEXT DEFAULT 'PENDING',
        approved_by TEXT DEFAULT '',
        approved_at DATETIME,
        supporting_doc TEXT DEFAULT '',
        notes TEXT DEFAULT '',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    await db.run(`CREATE TABLE IF NOT EXISTS ops_notification_reads (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username_lower TEXT NOT NULL,
        notification_key TEXT NOT NULL,
        read_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(username_lower, notification_key)
    )`);

    await db.exec(`
        CREATE INDEX IF NOT EXISTS idx_members_team_db ON members(team_db_id);
        CREATE INDEX IF NOT EXISTS idx_members_email ON members(LOWER(email));
        CREATE INDEX IF NOT EXISTS idx_team_messages_team_created ON team_messages(team_id, created_at DESC, id DESC);
        CREATE INDEX IF NOT EXISTS idx_team_notifications_team ON team_notifications(team_id, is_read, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_od_letters_team ON od_letters(team_id, status);
        CREATE INDEX IF NOT EXISTS idx_ops_sponsors_status ON ops_sponsors(status, next_follow_up_at);
        CREATE INDEX IF NOT EXISTS idx_ops_sponsor_act_sponsor ON ops_sponsor_activities(sponsor_id, activity_date DESC);
        CREATE INDEX IF NOT EXISTS idx_ops_tasks_status_dept ON ops_tasks(status, department, due_date);
        CREATE INDEX IF NOT EXISTS idx_ops_work_reports_date ON ops_daily_work_reports(report_date DESC, member_id);
        CREATE INDEX IF NOT EXISTS idx_ops_expenses_status ON ops_expenses(approval_status, expense_date DESC);
    `);
    try { await db.run(`ALTER TABLE ops_sponsors ADD COLUMN confirmed_at TEXT DEFAULT ''`); } catch { /* column exists */ }
}

module.exports = {
    initSqliteSchema
};
