'use strict';

const { isDbMongo, getSqliteDb } = require('../config/database');
const {
    Counter,
    Team,
    Member,
    Attendance,
    ActivityLog,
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
    OpsNotificationRead,
    AdminUser
} = require('../models/mongooseModels');

async function nextSequenceId(counterName, prefix, padLength = 4) {
    if (isDbMongo()) {
        const doc = await Counter.findOneAndUpdate(
            { _id: counterName },
            { $inc: { seq: 1 } },
            { new: true, upsert: true }
        ).lean();
        const seq = doc ? doc.seq : 1;
        return `${prefix}-${String(seq).padStart(padLength, '0')}`;
    }

    const db = getSqliteDb();
    if (!db) throw new Error('Database unavailable');
    await db.run(
        `CREATE TABLE IF NOT EXISTS ops_counters (name TEXT PRIMARY KEY, seq INTEGER NOT NULL DEFAULT 0)`
    );
    await db.run(
        `INSERT INTO ops_counters (name, seq) VALUES (?, 1)
         ON CONFLICT(name) DO UPDATE SET seq = seq + 1`,
        [counterName]
    );
    const row = await db.get('SELECT seq FROM ops_counters WHERE name = ?', [counterName]);
    return `${prefix}-${String(row ? row.seq : 1).padStart(padLength, '0')}`;
}

function safeJsonParse(val, fallback) {
    if (val === null || val === undefined) return fallback;
    if (typeof val === 'object') return val;
    try {
        return JSON.parse(val);
    } catch {
        return fallback;
    }
}

function cleanDoc(doc) {
    if (!doc) return null;
    const obj = { ...doc };
    if (obj._id !== undefined && obj.id === undefined) {
        obj.id = String(obj._id);
    }
    delete obj._id;
    delete obj.__v;
    return obj;
}

async function fetchAllTeamsAndMembers() {
    if (isDbMongo()) {
        const [teams, members, intlInterests, attendance] = await Promise.all([
            Team.find({}).lean(),
            Member.find({}).lean(),
            InternationalInterest.find({}).lean(),
            Attendance.find({}).lean()
        ]);
        return {
            teams: teams.map(cleanDoc),
            members: members.map(cleanDoc),
            intlInterests: intlInterests.map(cleanDoc),
            attendance: attendance.map(cleanDoc)
        };
    }
    const db = getSqliteDb();
    const [teams, members, intlInterests, attendance] = await Promise.all([
        db.all('SELECT * FROM teams'),
        db.all(`SELECT m.*, t.team_id AS resolved_team_id
                FROM members m
                LEFT JOIN teams t ON m.team_db_id = t.id`),
        db.all('SELECT * FROM international_interests'),
        db.all('SELECT * FROM attendance')
    ]);
    return {
        teams: teams.map((t) => ({ ...t, id: String(t.id) })),
        members: members.map((m) => ({
            ...m,
            id: String(m.id),
            team_id: m.resolved_team_id || String(m.team_db_id || '')
        })),
        intlInterests: intlInterests.map((i) => ({ ...i, id: String(i.id) })),
        attendance: attendance.map((a) => ({ ...a, id: String(a.id) }))
    };
}

module.exports = {
    nextSequenceId,
    safeJsonParse,
    cleanDoc,
    fetchAllTeamsAndMembers,
    models: {
        ActivityLog,
        Sponsor,
        SponsorActivity,
        TaskDepartment,
        OrganizerMember,
        Task,
        DailyWorkReport,
        OperationalTarget,
        PreparationMilestone,
        Expense,
        OpsNotificationRead,
        AdminUser
    }
};
