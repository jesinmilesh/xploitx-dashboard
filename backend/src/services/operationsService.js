'use strict';

const { isDbMongo, getSqliteDb } = require('../config/database');
const { decryptAtRest } = require('../security/crypto');
const {
    REPORTING_TIMEZONE,
    NATIONAL_PACKAGE_PRICING,
    SPONSOR_STATUSES,
    SPONSOR_POSITIVE_STATUSES,
    TASK_STATUSES,
    TASK_PRIORITIES,
    DEFAULT_TASK_DEPARTMENTS
} = require('../../../shared/constants');
const {
    parseDbDate,
    getKolkataTimestamp,
    getIstDateKey,
    shiftIstDateKey,
    enumerateIstDateKeys,
    resolveDateRange
} = require('../utils/time');
const {
    nextSequenceId,
    safeJsonParse,
    cleanDoc,
    fetchAllTeamsAndMembers,
    models
} = require('./opsDbHelper');

const {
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
} = models;

function computePctChange(current, previous) {
    if (!previous || previous <= 0) return null;
    return Math.round(((current - previous) / previous) * 1000) / 10;
}

function isTeamInternational(team, teamMembers) {
    const pType = String(team.participation_type || '').toLowerCase();
    const evt = String(team.event || '').toLowerCase();
    if (pType === 'online' || evt.includes('international')) return true;
    if (teamMembers && teamMembers.length > 0) {
        const allNonIndia = teamMembers.every((m) => m.country && String(m.country).trim().toLowerCase() !== 'india');
        if (allNonIndia) return true;
    }
    return false;
}

function mapPaymentLabel(val) {
    const num = Number(val);
    if (num === 1) return 'Verified';
    if (num === -1) return 'Rejected';
    return 'Pending';
}

// ==========================================
// 1. REGISTRATION & TEAM ANALYTICS
// ==========================================
function isPrathyushaCollege(name) {
    const clean = String(name || '').trim().toLowerCase();
    if (!clean) return false;
    return clean.includes('prathyusha') || /^p\.?\s*e\.?\s*c\.?(\b|$)/i.test(clean);
}

function buildCollegeBreakdown(records) {
    const internalTeams = new Set();
    let internalMembers = 0;
    const externalTeamSet = new Set();
    let externalMembers = 0;
    const externalMap = new Map();

    for (const rec of records) {
        const teamKey = rec.team_id || rec.registration_id;
        const memberList = Array.isArray(rec.members) && rec.members.length
            ? rec.members
            : [{ college: rec.college || '' }];

        for (const m of memberList) {
            const rawCollege = String(m.college || rec.college || '').trim();
            if (isPrathyushaCollege(rawCollege)) {
                internalMembers += 1;
                internalTeams.add(teamKey);
            } else {
                const display = rawCollege || 'Unspecified';
                const normKey = display.toLowerCase().replace(/\s+/g, ' ');
                if (!externalMap.has(normKey)) {
                    externalMap.set(normKey, { college: display, teams: new Set(), members: 0 });
                }
                const entry = externalMap.get(normKey);
                entry.members += 1;
                entry.teams.add(teamKey);
                externalMembers += 1;
                externalTeamSet.add(teamKey);
            }
        }
    }

    const externalColleges = [...externalMap.values()]
        .map((c) => ({ college: c.college, teams: c.teams.size, members: c.members }))
        .sort((a, b) => b.members - a.members || b.teams - a.teams || a.college.localeCompare(b.college));

    return {
        internal: {
            college: 'Prathyusha Engineering College',
            teams: internalTeams.size,
            members: internalMembers
        },
        external: {
            totalColleges: externalColleges.length,
            totalTeams: externalTeamSet.size,
            totalMembers: externalMembers,
            colleges: externalColleges
        }
    };
}

async function getRegistrationAnalytics(query = {}) {
    const range = resolveDateRange({
        preset: query.preset || 'last30',
        startDate: query.startDate,
        endDate: query.endDate
    });
    const todayKey = range.todayKey;
    const yesterdayKey = shiftIstDateKey(todayKey, -1);
    const weekRange = resolveDateRange({ preset: 'this_week' });
    const monthRange = resolveDateRange({ preset: 'this_month' });

    const { teams, members, intlInterests } = await fetchAllTeamsAndMembers();

    const membersByTeam = new Map();
    for (const m of members) {
        const tid = String(m.team_id || '');
        if (!membersByTeam.has(tid)) membersByTeam.set(tid, []);
        membersByTeam.get(tid).push(m);
    }

    const enrichedTeams = teams.map((t) => {
        const tMembers = membersByTeam.get(String(t.team_id || '')) || [];
        const leader = tMembers.find((m) => String(m.role || '').toUpperCase() === 'LEADER') || tMembers[0] || null;
        const intl = isTeamInternational(t, tMembers);
        const createdKey = getIstDateKey(t.created_at) || todayKey;
        const country = (leader && leader.country) ? leader.country : (intl ? 'International' : 'India');
        const college = (leader && leader.college) ? leader.college : ((tMembers.find((m) => m.college) || {}).college || '');
        const memberCount = tMembers.length;
        const calculatedFee = intl ? 0 : (NATIONAL_PACKAGE_PRICING[memberCount] || (memberCount * 150));
        const effectiveFee = intl ? 0 : calculatedFee;
        return {
            registration_id: t.team_id,
            team_id: t.team_id,
            record_type: 'TEAM',
            team_name: t.name || t.team_id,
            leader_name: leader ? leader.name : (t.email || 'Team Leader'),
            leader_email: t.email || '',
            leader_phone: leader ? leader.phone : '',
            college,
            member_count: memberCount,
            members: tMembers.map((m) => ({
                name: m.name,
                email: m.email,
                role: m.role,
                college: m.college,
                country: m.country,
                attendance_status: m.attendance_status
            })),
            category: t.event || (intl ? 'International Online' : 'National CTF'),
            scope: intl ? 'International' : 'National',
            country,
            participation_type: t.participation_type || 'offline',
            registration_date: createdKey,
            created_at: parseDbDate(t.created_at) ? parseDbDate(t.created_at).toISOString() : null,
            payment_status: mapPaymentLabel(t.payment_verified),
            payment_verified: Number(t.payment_verified || 0),
            verification_status: Number(t.payment_verified) === 1 ? 'Approved' : (Number(t.payment_verified) === -1 ? 'Rejected' : 'Pending'),
            per_member_fee_inr: intl ? 0 : 150,
            calculated_fee_inr: calculatedFee,
            amount_inr: effectiveFee,
            transaction_id: decryptAtRest(t.transaction_id || ''),
            verified_by: t.verified_by || '',
            verified_at: t.verified_at || null
        };
    });

    const enrichedIntl = intlInterests.map((i, idx) => {
        const createdKey = getIstDateKey(i.created_at) || todayKey;
        return {
            registration_id: `INTL-${String(i.id || idx + 1).slice(-6).toUpperCase()}`,
            team_id: `INTL-${String(i.id || idx + 1).slice(-6).toUpperCase()}`,
            record_type: 'INDIVIDUAL',
            team_name: i.organization ? `${i.organization} (Individual)` : 'Individual Registration',
            leader_name: i.name,
            leader_email: i.email,
            leader_phone: '',
            college: i.organization || '',
            member_count: 1,
            members: [{ name: i.name, email: i.email, role: 'INDIVIDUAL', college: i.organization || '', country: i.country }],
            category: i.track_interest || 'International Online',
            scope: 'International',
            country: i.country || 'International',
            participation_type: 'online',
            registration_date: createdKey,
            created_at: parseDbDate(i.created_at) ? parseDbDate(i.created_at).toISOString() : null,
            payment_status: 'N/A (Online)',
            payment_verified: 1,
            verification_status: 'Approved',
            amount_inr: 0
        };
    });

    const countPeriod = (startK, endK, scopeFilter = 'ALL') => {
        const filteredTeams = enrichedTeams.filter((t) =>
            t.registration_date >= startK &&
            t.registration_date <= endK &&
            (scopeFilter === 'ALL' || t.scope === scopeFilter)
        );
        const filteredIntl = (scopeFilter === 'ALL' || scopeFilter === 'International')
            ? enrichedIntl.filter((i) => i.registration_date >= startK && i.registration_date <= endK)
            : [];
        const teamCount = filteredTeams.length;
        const teamMemberCount = filteredTeams.reduce((acc, t) => acc + t.member_count, 0);
        const intlIndividualCount = filteredIntl.length;
        return {
            teams: teamCount,
            teamMembers: teamMemberCount,
            intlIndividuals: intlIndividualCount,
            participants: teamMemberCount + intlIndividualCount,
            registrationRecords: teamCount + intlIndividualCount
        };
    };

    const todayStats = countPeriod(todayKey, todayKey);
    const yesterdayStats = countPeriod(yesterdayKey, yesterdayKey);
    const weekStats = countPeriod(weekRange.startKey, weekRange.endKey);
    const monthStats = countPeriod(monthRange.startKey, monthRange.endKey);
    const totalStats = countPeriod('1970-01-01', '2999-12-31');

    const nationalTotal = countPeriod('1970-01-01', '2999-12-31', 'National');
    const intlTotal = countPeriod('1970-01-01', '2999-12-31', 'International');

    const pendingTeams = enrichedTeams.filter((t) => t.payment_verified === 0).length;
    const approvedTeams = enrichedTeams.filter((t) => t.payment_verified === 1).length;
    const rejectedTeams = enrichedTeams.filter((t) => t.payment_verified === -1).length;

    // Team-size distribution (1..4)
    const teamSizeDist = { 1: 0, 2: 0, 3: 0, 4: 0 };
    for (const t of enrichedTeams) {
        const sz = Math.min(4, Math.max(1, t.member_count || 1));
        teamSizeDist[sz] = (teamSizeDist[sz] || 0) + 1;
    }

    const dateKeys = enumerateIstDateKeys(range.startKey, range.endKey, 90);
    let runningTeams = enrichedTeams.filter((t) => t.registration_date < range.startKey).length;
    let runningParticipants = enrichedTeams
        .filter((t) => t.registration_date < range.startKey)
        .reduce((a, t) => a + t.member_count, 0) +
        enrichedIntl.filter((i) => i.registration_date < range.startKey).length;

    const dailySeries = dateKeys.map((dk) => {
        const dayAll = countPeriod(dk, dk, 'ALL');
        const dayNat = countPeriod(dk, dk, 'National');
        const dayIntl = countPeriod(dk, dk, 'International');
        runningTeams += dayAll.teams;
        runningParticipants += dayAll.participants;
        return {
            date: dk,
            teams: dayAll.teams,
            participants: dayAll.participants,
            nationalTeams: dayNat.teams,
            nationalParticipants: dayNat.participants,
            internationalRegistrations: dayIntl.registrationRecords,
            internationalParticipants: dayIntl.participants,
            cumulativeTeams: runningTeams,
            cumulativeParticipants: runningParticipants
        };
    });

    const weeklyTrend = [];
    for (let w = 7; w >= 0; w--) {
        const wEnd = shiftIstDateKey(todayKey, -w * 7);
        const wStart = shiftIstDateKey(wEnd, -6);
        const c = countPeriod(wStart, wEnd);
        weeklyTrend.push({ label: `${wStart.slice(5)}..${wEnd.slice(5)}`, start: wStart, end: wEnd, ...c });
    }

    const monthlyTrend = [];
    const [curYear, curMonth] = todayKey.split('-').map(Number);
    for (let m = 5; m >= 0; m--) {
        const dt = new Date(Date.UTC(curYear, curMonth - 1 - m, 1));
        const ym = dt.toISOString().slice(0, 7);
        const c = countPeriod(`${ym}-01`, `${ym}-31`);
        monthlyTrend.push({ month: ym, ...c });
    }

    let allRecords = [...enrichedTeams, ...enrichedIntl];
    if (query.scope && query.scope !== 'ALL') {
        allRecords = allRecords.filter((r) => r.scope.toLowerCase() === String(query.scope).toLowerCase());
    }
    if (query.verificationStatus && query.verificationStatus !== 'ALL') {
        allRecords = allRecords.filter((r) => r.verification_status.toLowerCase() === String(query.verificationStatus).toLowerCase());
    }
    if (query.preset && query.preset !== 'all' && query.applyDateRange === 'true') {
        allRecords = allRecords.filter((r) => r.registration_date >= range.startKey && r.registration_date <= range.endKey);
    }
    if (query.search) {
        const q = String(query.search).trim().toLowerCase();
        allRecords = allRecords.filter((r) =>
            String(r.registration_id).toLowerCase().includes(q) ||
            String(r.team_name).toLowerCase().includes(q) ||
            String(r.leader_name).toLowerCase().includes(q) ||
            String(r.country).toLowerCase().includes(q)
        );
    }

    const sortBy = query.sortBy || 'registration_id';
    const sortDir = query.sortDir === 'desc' ? -1 : 1;
    allRecords.sort((a, b) => {
        const va = a[sortBy] ?? '';
        const vb = b[sortBy] ?? '';
        if (va < vb) return -1 * sortDir;
        if (va > vb) return 1 * sortDir;
        return 0;
    });

    const page = Math.max(1, parseInt(query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20));
    const totalFiltered = allRecords.length;

    const collegeBreakdown = buildCollegeBreakdown([...enrichedTeams, ...enrichedIntl]);

    return {
        timezone: REPORTING_TIMEZONE,
        range: { preset: range.preset, startKey: range.startKey, endKey: range.endKey },
        collegeBreakdown,
        summary: {
            today: todayStats,
            yesterday: yesterdayStats,
            thisWeek: weekStats,
            thisMonth: monthStats,
            total: totalStats,
            pendingRegistrations: pendingTeams,
            approvedRegistrations: approvedTeams,
            rejectedRegistrations: rejectedTeams,
            changes: {
                teamsPct: computePctChange(todayStats.teams, yesterdayStats.teams),
                participantsPct: computePctChange(todayStats.participants, yesterdayStats.participants)
            },
            national: {
                totalTeams: nationalTotal.teams,
                totalParticipants: nationalTotal.participants
            },
            international: {
                totalTeamRegistrations: intlTotal.teams,
                totalIndividualRegistrations: intlTotal.intlIndividuals,
                totalRegistrations: intlTotal.registrationRecords,
                totalParticipants: intlTotal.participants
            }
        },
        charts: {
            dailySeries,
            weeklyTrend,
            monthlyTrend,
            teamSizeDistribution: Object.entries(teamSizeDist).map(([size, count]) => ({ label: `${size} Member${size === '1' ? '' : 's'}`, count })),
            statusDistribution: [
                { label: 'Approved', count: approvedTeams },
                { label: 'Pending', count: pendingTeams },
                { label: 'Rejected', count: rejectedTeams }
            ],
            nationalVsInternational: {
                nationalTeams: nationalTotal.teams,
                nationalParticipants: nationalTotal.participants,
                internationalRegistrations: intlTotal.registrationRecords,
                internationalParticipants: intlTotal.participants
            }
        },
        table: {
            rows: allRecords.slice((page - 1) * limit, page * limit),
            pagination: { page, limit, total: totalFiltered, totalPages: Math.max(1, Math.ceil(totalFiltered / limit)) }
        }
    };
}

// ==========================================
// 2. SPONSORSHIP INTELLIGENCE & CRM
// ==========================================
async function fetchAllSponsorsAndActivities() {
    if (isDbMongo()) {
        const [sponsors, activities] = await Promise.all([
            Sponsor.find({}).sort({ updated_at: -1, created_at: -1 }).lean(),
            SponsorActivity.find({}).sort({ activity_date: -1, created_at: -1 }).lean()
        ]);
        return { sponsors: sponsors.map(cleanDoc), activities: activities.map(cleanDoc) };
    }
    const db = getSqliteDb();
    const [sponsors, activities] = await Promise.all([
        db.all('SELECT * FROM ops_sponsors ORDER BY updated_at DESC, created_at DESC'),
        db.all('SELECT * FROM ops_sponsor_activities ORDER BY activity_date DESC, created_at DESC')
    ]);
    return {
        sponsors: sponsors.map((s) => ({ ...s, id: String(s.id) })),
        activities: activities.map((a) => ({ ...a, id: String(a.id) }))
    };
}

async function listSponsors(query = {}) {
    const { sponsors, activities } = await fetchAllSponsorsAndActivities();
    const actCountMap = new Map();
    for (const a of activities) {
        actCountMap.set(a.sponsor_id, (actCountMap.get(a.sponsor_id) || 0) + 1);
    }

    let list = sponsors.map((s) => ({ ...s, activity_count: actCountMap.get(s.sponsor_id) || 0 }));
    if (query.status && query.status !== 'ALL') list = list.filter((s) => s.status === query.status);
    if (query.category && query.category !== 'ALL') {
        list = list.filter((s) => String(s.sponsorship_category || '').toLowerCase() === String(query.category).toLowerCase());
    }
    if (query.search) {
        const q = String(query.search).trim().toLowerCase();
        list = list.filter((s) =>
            String(s.sponsor_id).toLowerCase().includes(q) ||
            String(s.company_name).toLowerCase().includes(q) ||
            String(s.contact_person).toLowerCase().includes(q) ||
            String(s.email).toLowerCase().includes(q) ||
            String(s.industry).toLowerCase().includes(q)
        );
    }

    const page = Math.max(1, parseInt(query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 25));
    return {
        rows: list.slice((page - 1) * limit, page * limit),
        pagination: { page, limit, total: list.length, totalPages: Math.max(1, Math.ceil(list.length / limit)) }
    };
}

async function createSponsor(data, actor) {
    const companyLower = data.company_name.trim().toLowerCase();
    const emailLower = data.email ? data.email.trim().toLowerCase() : '';

    if (isDbMongo()) {
        const dupCompany = await Sponsor.findOne({ company_name_lower: companyLower }).lean();
        if (dupCompany) { const e = new Error(`Sponsor company "${data.company_name}" already exists (${dupCompany.sponsor_id}).`); e.statusCode = 409; throw e; }
        if (emailLower) {
            const dupEmail = await Sponsor.findOne({ email_lower: emailLower }).lean();
            if (dupEmail) { const e = new Error(`A sponsor with contact email "${data.email}" already exists.`); e.statusCode = 409; throw e; }
        }
    } else {
        const db = getSqliteDb();
        const dupCompany = await db.get('SELECT sponsor_id FROM ops_sponsors WHERE company_name_lower = ?', [companyLower]);
        if (dupCompany) { const e = new Error(`Sponsor company "${data.company_name}" already exists (${dupCompany.sponsor_id}).`); e.statusCode = 409; throw e; }
        if (emailLower) {
            const dupEmail = await db.get('SELECT sponsor_id FROM ops_sponsors WHERE email_lower = ?', [emailLower]);
            if (dupEmail) { const e = new Error(`A sponsor with contact email "${data.email}" already exists.`); e.statusCode = 409; throw e; }
        }
    }

    const sponsorId = await nextSequenceId('ops_sponsor', 'SPN');
    const now = new Date();
    const isContacted = data.status && data.status !== 'Not Contacted';
    const firstContact = parseDbDate(data.first_contact_at) || (isContacted ? now : null);
    const lastContact = parseDbDate(data.last_contact_at) || (isContacted ? now : null);
    const nextFollowUp = parseDbDate(data.next_follow_up_at);

    const isConfirmed = ['Confirmed', 'Amount Received'].includes(data.status);
    const confirmedAt = data.confirmed_at ? String(data.confirmed_at).slice(0, 10) : (isConfirmed ? getIstDateKey(now) : '');

    const record = {
        sponsor_id: sponsorId,
        company_name: data.company_name.trim(),
        company_name_lower: companyLower,
        website: data.website || '',
        contact_person: data.contact_person.trim(),
        designation: data.designation || '',
        email: data.email || '',
        email_lower: emailLower,
        phone: data.phone || '',
        industry: data.industry || '',
        location: data.location || '',
        country: data.country || 'India',
        sponsorship_category: data.sponsorship_category || 'General',
        expected_amount: Number(data.expected_amount || 0),
        negotiated_amount: Number(data.negotiated_amount || 0),
        committed_amount: Number(data.committed_amount || 0),
        received_amount: Number(data.received_amount || 0),
        status: data.status || 'Not Contacted',
        communication_method: data.communication_method || 'Initial Email',
        assigned_organizer: data.assigned_organizer || actor,
        contacted_by: data.contacted_by || (isContacted ? actor : ''),
        first_contact_at: firstContact,
        last_contact_at: lastContact,
        next_follow_up_at: nextFollowUp,
        confirmed_at: confirmedAt,
        notes: data.notes || '',
        proposal_url: data.proposal_url || '',
        created_by: actor,
        created_at: now,
        updated_at: now
    };

    if (isDbMongo()) {
        await Sponsor.create(record);
    } else {
        await getSqliteDb().run(
            `INSERT INTO ops_sponsors (
                sponsor_id, company_name, company_name_lower, website, contact_person, designation,
                email, email_lower, phone, industry, location, country, sponsorship_category,
                expected_amount, negotiated_amount, committed_amount, received_amount, status,
                communication_method, assigned_organizer, contacted_by, first_contact_at, last_contact_at,
                next_follow_up_at, confirmed_at, notes, proposal_url, created_by, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                record.sponsor_id, record.company_name, record.company_name_lower, record.website,
                record.contact_person, record.designation, record.email, record.email_lower,
                record.phone, record.industry, record.location, record.country, record.sponsorship_category,
                record.expected_amount, record.negotiated_amount, record.committed_amount, record.received_amount,
                record.status, record.communication_method, record.assigned_organizer, record.contacted_by,
                firstContact ? firstContact.toISOString() : null,
                lastContact ? lastContact.toISOString() : null,
                nextFollowUp ? nextFollowUp.toISOString() : null,
                record.confirmed_at, record.notes, record.proposal_url, record.created_by,
                now.toISOString(), now.toISOString()
            ]
        );
    }

    if (isContacted) {
        await addSponsorActivity(sponsorId, {
            activity_type: 'Initial Email',
            activity_date: (firstContact || now).toISOString(),
            performed_by: record.contacted_by || actor,
            notes: data.notes || `Initial outreach recorded (${record.status})`,
            next_follow_up_at: nextFollowUp ? nextFollowUp.toISOString() : null,
            status_after: record.status
        }, actor, { skipSponsorTouch: true });
    }

    return record;
}

async function getSponsorById(sponsorId) {
    let sponsor = null;
    let activities = [];
    if (isDbMongo()) {
        sponsor = cleanDoc(await Sponsor.findOne({ sponsor_id: sponsorId }).lean());
        if (sponsor) {
            activities = (await SponsorActivity.find({ sponsor_id: sponsorId }).sort({ activity_date: -1, created_at: -1 }).lean()).map(cleanDoc);
        }
    } else {
        const db = getSqliteDb();
        sponsor = await db.get('SELECT * FROM ops_sponsors WHERE sponsor_id = ?', [sponsorId]);
        if (sponsor) {
            sponsor = { ...sponsor, id: String(sponsor.id) };
            activities = (await db.all('SELECT * FROM ops_sponsor_activities WHERE sponsor_id = ? ORDER BY activity_date DESC, created_at DESC', [sponsorId]))
                .map((a) => ({ ...a, id: String(a.id) }));
        }
    }
    if (!sponsor) return null;
    return { ...sponsor, activities };
}

async function updateSponsor(sponsorId, updates) {
    const existing = await getSponsorById(sponsorId);
    if (!existing) { const e = new Error(`Sponsor ${sponsorId} not found.`); e.statusCode = 404; throw e; }

    const nextCompany = updates.company_name ? updates.company_name.trim() : existing.company_name;
    const nextCompanyLower = nextCompany.toLowerCase();
    const nextEmail = updates.email !== undefined ? updates.email.trim() : existing.email;
    const nextEmailLower = nextEmail.toLowerCase();

    if (nextCompanyLower !== existing.company_name_lower) {
        if (isDbMongo()) {
            const dup = await Sponsor.findOne({ company_name_lower: nextCompanyLower, sponsor_id: { $ne: sponsorId } }).lean();
            if (dup) { const e = new Error('Another sponsor with this company name already exists.'); e.statusCode = 409; throw e; }
        } else {
            const dup = await getSqliteDb().get('SELECT sponsor_id FROM ops_sponsors WHERE company_name_lower = ? AND sponsor_id != ?', [nextCompanyLower, sponsorId]);
            if (dup) { const e = new Error('Another sponsor with this company name already exists.'); e.statusCode = 409; throw e; }
        }
    }

    const now = new Date();
    const merged = {
        company_name: nextCompany,
        company_name_lower: nextCompanyLower,
        website: updates.website !== undefined ? updates.website : existing.website,
        contact_person: updates.contact_person !== undefined ? updates.contact_person : existing.contact_person,
        designation: updates.designation !== undefined ? updates.designation : existing.designation,
        email: nextEmail,
        email_lower: nextEmailLower,
        phone: updates.phone !== undefined ? updates.phone : existing.phone,
        industry: updates.industry !== undefined ? updates.industry : existing.industry,
        location: updates.location !== undefined ? updates.location : existing.location,
        country: updates.country !== undefined ? updates.country : existing.country,
        sponsorship_category: updates.sponsorship_category !== undefined ? updates.sponsorship_category : existing.sponsorship_category,
        expected_amount: updates.expected_amount !== undefined ? Number(updates.expected_amount) : Number(existing.expected_amount || 0),
        negotiated_amount: updates.negotiated_amount !== undefined ? Number(updates.negotiated_amount) : Number(existing.negotiated_amount || 0),
        committed_amount: updates.committed_amount !== undefined ? Number(updates.committed_amount) : Number(existing.committed_amount || 0),
        received_amount: updates.received_amount !== undefined ? Number(updates.received_amount) : Number(existing.received_amount || 0),
        status: updates.status !== undefined ? updates.status : existing.status,
        communication_method: updates.communication_method !== undefined ? updates.communication_method : existing.communication_method,
        assigned_organizer: updates.assigned_organizer !== undefined ? updates.assigned_organizer : existing.assigned_organizer,
        contacted_by: updates.contacted_by !== undefined ? updates.contacted_by : existing.contacted_by,
        first_contact_at: updates.first_contact_at !== undefined ? parseDbDate(updates.first_contact_at) : parseDbDate(existing.first_contact_at),
        last_contact_at: updates.last_contact_at !== undefined ? parseDbDate(updates.last_contact_at) : parseDbDate(existing.last_contact_at),
        next_follow_up_at: updates.next_follow_up_at !== undefined ? parseDbDate(updates.next_follow_up_at) : parseDbDate(existing.next_follow_up_at),
        confirmed_at: updates.confirmed_at !== undefined ? String(updates.confirmed_at || '').slice(0, 10) : (existing.confirmed_at || ''),
        notes: updates.notes !== undefined ? updates.notes : existing.notes,
        proposal_url: updates.proposal_url !== undefined ? updates.proposal_url : existing.proposal_url,
        updated_at: now
    };
    if (!merged.first_contact_at && merged.status !== 'Not Contacted') merged.first_contact_at = now;
    if (!merged.confirmed_at && ['Confirmed', 'Amount Received'].includes(merged.status)) {
        merged.confirmed_at = getIstDateKey(now);
    }

    if (isDbMongo()) {
        await Sponsor.updateOne({ sponsor_id: sponsorId }, { $set: merged });
    } else {
        await getSqliteDb().run(
            `UPDATE ops_sponsors SET
                company_name=?, company_name_lower=?, website=?, contact_person=?, designation=?,
                email=?, email_lower=?, phone=?, industry=?, location=?, country=?, sponsorship_category=?,
                expected_amount=?, negotiated_amount=?, committed_amount=?, received_amount=?, status=?,
                communication_method=?, assigned_organizer=?, contacted_by=?, first_contact_at=?,
                last_contact_at=?, next_follow_up_at=?, confirmed_at=?, notes=?, proposal_url=?, updated_at=?
             WHERE sponsor_id=?`,
            [
                merged.company_name, merged.company_name_lower, merged.website, merged.contact_person, merged.designation,
                merged.email, merged.email_lower, merged.phone, merged.industry, merged.location, merged.country,
                merged.sponsorship_category, merged.expected_amount, merged.negotiated_amount,
                merged.committed_amount, merged.received_amount, merged.status, merged.communication_method,
                merged.assigned_organizer, merged.contacted_by,
                merged.first_contact_at ? merged.first_contact_at.toISOString() : null,
                merged.last_contact_at ? merged.last_contact_at.toISOString() : null,
                merged.next_follow_up_at ? merged.next_follow_up_at.toISOString() : null,
                merged.confirmed_at || '', merged.notes, merged.proposal_url, now.toISOString(), sponsorId
            ]
        );
    }
    return getSponsorById(sponsorId);
}

async function addSponsorActivity(sponsorId, payload, actor, { skipSponsorTouch = false } = {}) {
    const existing = await getSponsorById(sponsorId);
    if (!existing) { const e = new Error(`Sponsor ${sponsorId} not found.`); e.statusCode = 404; throw e; }

    const activityId = await nextSequenceId('ops_sponsor_act', 'SACT');
    const actDate = parseDbDate(payload.activity_date) || new Date();
    const followUp = parseDbDate(payload.next_follow_up_at);
    const now = new Date();
    const statusAfter = payload.status_after || existing.status;

    const actRecord = {
        activity_id: activityId,
        sponsor_id: sponsorId,
        activity_type: payload.activity_type,
        activity_date: actDate,
        performed_by: payload.performed_by || actor,
        outcome: payload.outcome || '',
        notes: payload.notes || '',
        next_action: payload.next_action || '',
        next_follow_up_at: followUp,
        status_after: statusAfter,
        created_at: now
    };

    if (isDbMongo()) {
        await SponsorActivity.create(actRecord);
    } else {
        await getSqliteDb().run(
            `INSERT INTO ops_sponsor_activities (
                activity_id, sponsor_id, activity_type, activity_date, performed_by,
                outcome, notes, next_action, next_follow_up_at, status_after, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                actRecord.activity_id, actRecord.sponsor_id, actRecord.activity_type,
                actDate.toISOString(), actRecord.performed_by, actRecord.outcome, actRecord.notes,
                actRecord.next_action, followUp ? followUp.toISOString() : null,
                actRecord.status_after, now.toISOString()
            ]
        );
    }

    if (!skipSponsorTouch) {
        const sponsorUpdates = { last_contact_at: actDate.toISOString(), status: statusAfter };
        if (!existing.first_contact_at) sponsorUpdates.first_contact_at = actDate.toISOString();
        if (followUp) sponsorUpdates.next_follow_up_at = followUp.toISOString();
        await updateSponsor(sponsorId, sponsorUpdates);
    }
    return actRecord;
}

async function getSponsorshipAnalytics(query = {}) {
    const range = resolveDateRange({ preset: query.preset || 'last30', startDate: query.startDate, endDate: query.endDate });
    const todayKey = range.todayKey;
    const tomorrowKey = shiftIstDateKey(todayKey, 1);
    const weekRange = resolveDateRange({ preset: 'this_week' });
    const staleThreshold = new Date(Date.now() - 7 * 86400000);

    const { sponsors, activities } = await fetchAllSponsorsAndActivities();

    const contactedSponsors = sponsors.filter((s) => s.status !== 'Not Contacted' || Boolean(s.first_contact_at));
    const uniqueContactedIdsToday = new Set();
    const uniqueContactedIdsWeek = new Set();

    for (const s of contactedSponsors) {
        const fk = getIstDateKey(s.first_contact_at);
        if (fk === todayKey) uniqueContactedIdsToday.add(s.sponsor_id);
        if (fk && fk >= weekRange.startKey && fk <= weekRange.endKey) uniqueContactedIdsWeek.add(s.sponsor_id);
    }
    const activitiesToday = activities.filter((a) => getIstDateKey(a.activity_date) === todayKey);
    for (const a of activitiesToday) uniqueContactedIdsToday.add(a.sponsor_id);
    for (const a of activities) {
        const ak = getIstDateKey(a.activity_date);
        if (ak && ak >= weekRange.startKey && ak <= weekRange.endKey) uniqueContactedIdsWeek.add(a.sponsor_id);
    }

    const positiveSponsors = sponsors.filter((s) => SPONSOR_POSITIVE_STATUSES.includes(s.status));
    const proposalsSent = sponsors.filter((s) => s.status === 'Proposal Sent').length;
    const interestedSponsors = sponsors.filter((s) => s.status === 'Interested');
    const negotiationSponsors = sponsors.filter((s) => s.status === 'Negotiation');
    const confirmedSponsors = sponsors.filter((s) => s.status === 'Confirmed' || s.status === 'Amount Received');
    const rejectedSponsors = sponsors.filter((s) => s.status === 'Rejected' || s.status === 'Not Interested');
    const paidSponsors = sponsors.filter((s) => s.status === 'Amount Received' || Number(s.received_amount || 0) > 0);

    const totalExpected = sponsors.reduce((sum, s) => sum + Number(s.expected_amount || 0), 0);
    const totalCommitted = sponsors.reduce((sum, s) => sum + Number(s.committed_amount || 0), 0);
    const totalReceived = sponsors.reduce((sum, s) => sum + Number(s.received_amount || 0), 0);
    const pendingAmount = Math.max(0, totalCommitted - totalReceived);

    const statusDistribution = {};
    for (const st of SPONSOR_STATUSES) statusDistribution[st] = 0;
    for (const s of sponsors) statusDistribution[s.status] = (statusDistribution[s.status] || 0) + 1;

    const industryMap = new Map();
    const organizerOutreachMap = new Map();
    for (const s of sponsors) {
        const ind = s.industry || 'Unspecified';
        industryMap.set(ind, (industryMap.get(ind) || 0) + 1);
        const org = s.assigned_organizer || s.contacted_by || 'Unassigned';
        organizerOutreachMap.set(org, (organizerOutreachMap.get(org) || 0) + 1);
    }

    const followUpsDueToday = [];
    const overdueFollowUps = [];
    const followUpsDueTomorrow = [];
    const waitingForResponse = [];
    const withoutRecentActivity = [];

    for (const s of sponsors) {
        const fuDate = parseDbDate(s.next_follow_up_at);
        const fuKey = fuDate ? getIstDateKey(fuDate) : null;
        if (fuKey && !['Confirmed', 'Amount Received', 'Rejected', 'Not Interested'].includes(s.status)) {
            if (fuKey === todayKey) followUpsDueToday.push(s);
            else if (fuKey < todayKey) overdueFollowUps.push(s);
            else if (fuKey === tomorrowKey) followUpsDueTomorrow.push(s);
        }
        if (['Contacted', 'Proposal Sent', 'Follow-up Required'].includes(s.status)) {
            waitingForResponse.push(s);
            const lastAct = parseDbDate(s.last_contact_at) || parseDbDate(s.first_contact_at);
            if (!lastAct || lastAct < staleThreshold) withoutRecentActivity.push(s);
        }
    }

    const dateKeys = enumerateIstDateKeys(range.startKey, range.endKey, 90);
    const dailyMonitoring = dateKeys.map((dk) => {
        const dayActs = activities.filter((a) => getIstDateKey(a.activity_date) === dk);
        const uniqueContacted = new Set(dayActs.map((a) => a.sponsor_id));
        for (const s of contactedSponsors) {
            if (getIstDateKey(s.first_contact_at) === dk) uniqueContacted.add(s.sponsor_id);
        }
        const positiveResp = new Set(dayActs.filter((a) => a.status_after === 'Interested').map((a) => a.sponsor_id));
        const followUps = dayActs.filter((a) => a.activity_type === 'Follow-up').length;
        const confirmed = new Set(dayActs.filter((a) => a.activity_type === 'Confirmation' || a.status_after === 'Confirmed').map((a) => a.sponsor_id));
        return {
            date: dk,
            sponsorsContacted: uniqueContacted.size,
            activitiesCount: dayActs.length,
            positiveResponses: positiveResp.size,
            followUps,
            confirmedSponsors: confirmed.size
        };
    });

    return {
        timezone: REPORTING_TIMEZONE,
        kpis: {
            totalSponsorsInDb: sponsors.length,
            contactedToday: uniqueContactedIdsToday.size,
            activitiesToday: activitiesToday.length,
            totalOutreachActivities: activities.length,
            contactedThisWeek: uniqueContactedIdsWeek.size,
            totalContacted: contactedSponsors.length,
            proposalsSent,
            positiveResponses: positiveSponsors.length,
            interestedSponsors: interestedSponsors.length,
            negotiationSponsors: negotiationSponsors.length,
            confirmedSponsors: confirmedSponsors.length,
            rejectedSponsors: rejectedSponsors.length,
            awaitingResponse: waitingForResponse.length,
            followUpsDueTodayCount: followUpsDueToday.length,
            overdueFollowUpsCount: overdueFollowUps.length,
            paidSponsors: paidSponsors.length,
            expectedAmount: totalExpected,
            committedAmount: totalCommitted,
            receivedAmount: totalReceived,
            pendingAmount
        },
        statusDistribution,
        followUpAlerts: { dueToday: followUpsDueToday, overdue: overdueFollowUps, dueTomorrow: followUpsDueTomorrow, waitingForResponse, withoutRecentActivity },
        dailyMonitoring: [...dailyMonitoring].reverse(),
        charts: {
            dailyOutreach: dailyMonitoring,
            funnel: [
                { stage: 'In Database', count: sponsors.length },
                { stage: 'Contacted', count: contactedSponsors.length },
                { stage: 'Interested / Positive', count: positiveSponsors.length },
                { stage: 'Negotiation', count: negotiationSponsors.length },
                { stage: 'Confirmed', count: confirmedSponsors.length },
                { stage: 'Amount Received', count: paidSponsors.length }
            ],
            industryDistribution: Array.from(industryMap.entries()).map(([label, count]) => ({ label, count })),
            outreachByOrganizer: Array.from(organizerOutreachMap.entries()).map(([label, count]) => ({ label, count })),
            financials: { expectedAmount: totalExpected, committedAmount: totalCommitted, receivedAmount: totalReceived, pendingAmount }
        }
    };
}

// ==========================================
// 3. ORGANIZERS, DEPARTMENTS, TASKS & WORK REPORTS
// ==========================================
const REMOVED_DOMAINS = ['content', 'cyber security', 'documentation', 'event management', 'logistics', 'web development'];

async function ensureDefaultDepartments() {
    if (isDbMongo()) {
        await TaskDepartment.updateMany({ name_lower: { $in: REMOVED_DOMAINS } }, { $set: { is_active: false } });
        const count = await TaskDepartment.countDocuments({ is_active: true });
        if (count === 0) {
            for (let i = 0; i < DEFAULT_TASK_DEPARTMENTS.length; i++) {
                const name = DEFAULT_TASK_DEPARTMENTS[i];
                await TaskDepartment.updateOne(
                    { name_lower: name.toLowerCase() },
                    { $setOnInsert: { dept_id: `DEPT-${String(i + 1).padStart(3, '0')}`, name, name_lower: name.toLowerCase(), description: `${name} domain`, is_active: true } },
                    { upsert: true }
                );
            }
        }
        return (await TaskDepartment.find({ is_active: true }).sort({ name: 1 }).lean()).map(cleanDoc);
    }
    const db = getSqliteDb();
    await db.run(`UPDATE ops_task_departments SET is_active = 0 WHERE name_lower IN (${REMOVED_DOMAINS.map(() => '?').join(',')})`, REMOVED_DOMAINS);
    const row = await db.get('SELECT COUNT(*) as cnt FROM ops_task_departments WHERE is_active = 1');
    if (!row || row.cnt === 0) {
        for (let i = 0; i < DEFAULT_TASK_DEPARTMENTS.length; i++) {
            const name = DEFAULT_TASK_DEPARTMENTS[i];
            await db.run(
                `INSERT OR IGNORE INTO ops_task_departments (dept_id, name, name_lower, description, is_active) VALUES (?, ?, ?, ?, 1)`,
                [`DEPT-${String(i + 1).padStart(3, '0')}`, name, name.toLowerCase(), `${name} domain`]
            );
        }
    }
    return (await db.all('SELECT * FROM ops_task_departments WHERE is_active = 1 ORDER BY name ASC')).map((r) => ({ ...r, id: String(r.id), is_active: Boolean(r.is_active) }));
}

async function createDepartment(data) {
    await ensureDefaultDepartments();
    const nameLower = data.name.trim().toLowerCase();
    const deptId = await nextSequenceId('ops_dept', 'DEPT', 3);
    const now = new Date();
    if (isDbMongo()) {
        const dup = await TaskDepartment.findOne({ name_lower: nameLower }).lean();
        if (dup) { const e = new Error('Department already exists.'); e.statusCode = 409; throw e; }
        return cleanDoc((await TaskDepartment.create({ dept_id: deptId, name: data.name.trim(), name_lower: nameLower, description: data.description || '', lead_member_id: data.lead_member_id || '', is_active: true, created_at: now, updated_at: now })).toObject());
    }
    const db = getSqliteDb();
    const dup = await db.get('SELECT dept_id FROM ops_task_departments WHERE name_lower = ?', [nameLower]);
    if (dup) { const e = new Error('Department already exists.'); e.statusCode = 409; throw e; }
    await db.run(
        `INSERT INTO ops_task_departments (dept_id, name, name_lower, description, lead_member_id, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
        [deptId, data.name.trim(), nameLower, data.description || '', data.lead_member_id || '', now.toISOString(), now.toISOString()]
    );
    return { dept_id: deptId, name: data.name.trim(), name_lower: nameLower, description: data.description || '', lead_member_id: data.lead_member_id || '', is_active: true };
}

async function updateDepartment(deptId, updates) {
    const now = new Date();
    if (isDbMongo()) {
        const existing = await TaskDepartment.findOne({ dept_id: deptId }).lean();
        if (!existing) { const e = new Error('Department not found.'); e.statusCode = 404; throw e; }
        const setObj = { updated_at: now };
        if (updates.name) { setObj.name = updates.name.trim(); setObj.name_lower = updates.name.trim().toLowerCase(); }
        if (updates.description !== undefined) setObj.description = updates.description;
        if (updates.lead_member_id !== undefined) setObj.lead_member_id = updates.lead_member_id;
        if (updates.is_active !== undefined) setObj.is_active = Boolean(updates.is_active);
        await TaskDepartment.updateOne({ dept_id: deptId }, { $set: setObj });
        return cleanDoc(await TaskDepartment.findOne({ dept_id: deptId }).lean());
    }
    const db = getSqliteDb();
    const existing = await db.get('SELECT * FROM ops_task_departments WHERE dept_id = ?', [deptId]);
    if (!existing) { const e = new Error('Department not found.'); e.statusCode = 404; throw e; }
    const name = updates.name ? updates.name.trim() : existing.name;
    const nameLower = name.toLowerCase();
    const desc = updates.description !== undefined ? updates.description : existing.description;
    const lead = updates.lead_member_id !== undefined ? updates.lead_member_id : existing.lead_member_id;
    const active = updates.is_active !== undefined ? (updates.is_active ? 1 : 0) : existing.is_active;
    await db.run(`UPDATE ops_task_departments SET name=?, name_lower=?, description=?, lead_member_id=?, is_active=?, updated_at=? WHERE dept_id=?`, [name, nameLower, desc, lead, active, now.toISOString(), deptId]);
    return { ...existing, name, name_lower: nameLower, description: desc, lead_member_id: lead, is_active: Boolean(active) };
}

async function listOrganizers(query = {}) {
    let members = [];
    let adminAccounts = [];
    if (isDbMongo()) {
        members = (await OrganizerMember.find({}).sort({ department: 1, full_name: 1 }).lean()).map(cleanDoc);
        adminAccounts = (await AdminUser.find({}, { username: 1, email: 1, role: 1, is_active: 1 }).lean()).map(cleanDoc);
    } else {
        const db = getSqliteDb();
        members = (await db.all('SELECT * FROM ops_organizer_members ORDER BY department ASC, full_name ASC')).map((m) => ({ ...m, id: String(m.id), is_active: Boolean(m.is_active) }));
        adminAccounts = (await db.all('SELECT id, username, email, role, is_active FROM admin_users')).map((a) => ({ ...a, id: String(a.id), is_active: Boolean(a.is_active) }));
    }
    if (query.department && query.department !== 'ALL') members = members.filter((m) => m.department === query.department);
    if (query.activeOnly === 'true') members = members.filter((m) => m.is_active);
    if (query.search) {
        const q = String(query.search).trim().toLowerCase();
        members = members.filter((m) => String(m.full_name).toLowerCase().includes(q) || String(m.email).toLowerCase().includes(q) || String(m.department).toLowerCase().includes(q) || String(m.member_id).toLowerCase().includes(q));
    }
    return { members, adminAccounts };
}

async function createOrganizer(data) {
    const cleanEmail = data.email ? data.email.trim() : '';
    const emailLower = cleanEmail ? cleanEmail.toLowerCase() : '';
    if (emailLower) {
        if (isDbMongo()) {
            const dup = await OrganizerMember.findOne({ email_lower: emailLower }).lean();
            if (dup) { const e = new Error(`Organizer with email "${data.email}" already exists.`); e.statusCode = 409; throw e; }
        } else {
            const dup = await getSqliteDb().get('SELECT member_id FROM ops_organizer_members WHERE email_lower = ?', [emailLower]);
            if (dup) { const e = new Error(`Organizer with email "${data.email}" already exists.`); e.statusCode = 409; throw e; }
        }
    }
    const memberId = await nextSequenceId('ops_organizer', 'ORG');
    const now = new Date();
    const record = {
        member_id: memberId,
        admin_username: data.admin_username || '',
        full_name: data.full_name.trim(),
        email: cleanEmail,
        email_lower: emailLower || memberId.toLowerCase(),
        phone: data.phone || '',
        department: data.department.trim(),
        designation: data.designation || 'Coordinator',
        reporting_manager: data.reporting_manager || '',
        joining_date: data.joining_date || getIstDateKey(now),
        responsibilities: data.responsibilities || '',
        is_active: data.is_active !== undefined ? Boolean(data.is_active) : true,
        created_at: now,
        updated_at: now
    };
    if (isDbMongo()) {
        await OrganizerMember.create(record);
    } else {
        await getSqliteDb().run(
            `INSERT INTO ops_organizer_members (member_id, admin_username, full_name, email, email_lower, phone, department, designation, reporting_manager, joining_date, responsibilities, is_active, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [record.member_id, record.admin_username, record.full_name, record.email, record.email_lower, record.phone, record.department, record.designation, record.reporting_manager, record.joining_date, record.responsibilities, record.is_active ? 1 : 0, now.toISOString(), now.toISOString()]
        );
    }
    return record;
}

async function updateOrganizer(memberId, updates) {
    const now = new Date();
    if (isDbMongo()) {
        const existing = await OrganizerMember.findOne({ member_id: memberId }).lean();
        if (!existing) { const e = new Error('Organizer member not found.'); e.statusCode = 404; throw e; }
        const setObj = { ...updates, updated_at: now };
        if (updates.email) setObj.email_lower = updates.email.trim().toLowerCase();
        await OrganizerMember.updateOne({ member_id: memberId }, { $set: setObj });
        return cleanDoc(await OrganizerMember.findOne({ member_id: memberId }).lean());
    }
    const db = getSqliteDb();
    const existing = await db.get('SELECT * FROM ops_organizer_members WHERE member_id = ?', [memberId]);
    if (!existing) { const e = new Error('Organizer member not found.'); e.statusCode = 404; throw e; }
    const email = updates.email !== undefined ? updates.email.trim() : existing.email;
    const merged = {
        full_name: updates.full_name !== undefined ? updates.full_name.trim() : existing.full_name,
        email,
        email_lower: email.toLowerCase(),
        phone: updates.phone !== undefined ? updates.phone : existing.phone,
        department: updates.department !== undefined ? updates.department : existing.department,
        designation: updates.designation !== undefined ? updates.designation : existing.designation,
        reporting_manager: updates.reporting_manager !== undefined ? updates.reporting_manager : existing.reporting_manager,
        joining_date: updates.joining_date !== undefined ? updates.joining_date : existing.joining_date,
        responsibilities: updates.responsibilities !== undefined ? updates.responsibilities : existing.responsibilities,
        admin_username: updates.admin_username !== undefined ? updates.admin_username : existing.admin_username,
        is_active: updates.is_active !== undefined ? (updates.is_active ? 1 : 0) : existing.is_active
    };
    await db.run(
        `UPDATE ops_organizer_members SET full_name=?, email=?, email_lower=?, phone=?, department=?, designation=?, reporting_manager=?, joining_date=?, responsibilities=?, admin_username=?, is_active=?, updated_at=? WHERE member_id=?`,
        [merged.full_name, merged.email, merged.email_lower, merged.phone, merged.department, merged.designation, merged.reporting_manager, merged.joining_date, merged.responsibilities, merged.admin_username, merged.is_active, now.toISOString(), memberId]
    );
    return { ...existing, ...merged, is_active: Boolean(merged.is_active) };
}

function hydrateTaskRow(t) {
    const now = new Date();
    const due = parseDbDate(t.due_date);
    const isCompleted = t.status === 'Completed';
    const isEffectivelyOverdue = !isCompleted && (t.status === 'Overdue' || (due && due < now));
    return {
        ...t,
        id: String(t.id || t._id || ''),
        dependencies: Array.isArray(t.dependencies) ? t.dependencies : safeJsonParse(t.dependencies, []),
        attachments: Array.isArray(t.attachments) ? t.attachments : safeJsonParse(t.attachments, []),
        comments: Array.isArray(t.comments) ? t.comments : safeJsonParse(t.comments, []),
        is_overdue: isEffectivelyOverdue,
        effective_status: isEffectivelyOverdue && t.status !== 'Blocked' ? 'Overdue' : t.status
    };
}

async function fetchAllTasksAndReports() {
    if (isDbMongo()) {
        const [tasks, reports, organizers] = await Promise.all([
            Task.find({}).sort({ created_at: -1 }).lean(),
            DailyWorkReport.find({}).sort({ report_date: -1, submitted_at: -1 }).lean(),
            OrganizerMember.find({}).lean()
        ]);
        return { tasks: tasks.map(cleanDoc).map(hydrateTaskRow), reports: reports.map(cleanDoc), organizers: organizers.map(cleanDoc) };
    }
    const db = getSqliteDb();
    const [tasks, reports, organizers] = await Promise.all([
        db.all('SELECT * FROM ops_tasks ORDER BY created_at DESC'),
        db.all('SELECT * FROM ops_daily_work_reports ORDER BY report_date DESC, submitted_at DESC'),
        db.all('SELECT * FROM ops_organizer_members')
    ]);
    return {
        tasks: tasks.map(hydrateTaskRow),
        reports: reports.map((r) => ({ ...r, id: String(r.id), tasks_worked_on: safeJsonParse(r.tasks_worked_on, []), attachments: safeJsonParse(r.attachments, []) })),
        organizers: organizers.map((o) => ({ ...o, id: String(o.id), is_active: Boolean(o.is_active) }))
    };
}

async function listTasks(query = {}) {
    const { tasks } = await fetchAllTasksAndReports();
    let list = tasks;
    if (query.department && query.department !== 'ALL') list = list.filter((t) => t.department === query.department);
    if (query.status && query.status !== 'ALL') {
        if (query.status === 'Overdue') list = list.filter((t) => t.is_overdue);
        else list = list.filter((t) => t.status === query.status);
    }
    if (query.priority && query.priority !== 'ALL') list = list.filter((t) => t.priority === query.priority);
    if (query.assigned_to && query.assigned_to !== 'ALL') list = list.filter((t) => t.assigned_to === query.assigned_to);
    if (query.search) {
        const q = String(query.search).trim().toLowerCase();
        list = list.filter((t) => String(t.task_id).toLowerCase().includes(q) || String(t.title).toLowerCase().includes(q) || String(t.assigned_to_name).toLowerCase().includes(q) || String(t.department).toLowerCase().includes(q));
    }
    const page = Math.max(1, parseInt(query.page, 10) || 1);
    const limit = Math.min(200, Math.max(1, parseInt(query.limit, 10) || 50));
    return { rows: list.slice((page - 1) * limit, page * limit), pagination: { page, limit, total: list.length, totalPages: Math.max(1, Math.ceil(list.length / limit)) } };
}

async function createTask(data, actor) {
    let assignedName = '';
    if (data.assigned_to) {
        if (isDbMongo()) {
            const org = await OrganizerMember.findOne({ member_id: data.assigned_to }).lean();
            assignedName = org ? org.full_name : '';
        } else {
            const org = await getSqliteDb().get('SELECT full_name FROM ops_organizer_members WHERE member_id = ?', [data.assigned_to]);
            assignedName = org ? org.full_name : '';
        }
    }
    const taskId = await nextSequenceId('ops_task', 'TSK');
    const now = new Date();
    const startDate = parseDbDate(data.start_date) || now;
    const dueDate = parseDbDate(data.due_date);
    const expectedDate = parseDbDate(data.expected_completion_date) || dueDate;
    const status = data.status || (data.assigned_to ? 'Assigned' : 'Not Started');
    const completedAt = status === 'Completed' ? now : null;
    const progress = status === 'Completed' ? 100 : Number(data.progress || 0);

    const record = {
        task_id: taskId, title: data.title.trim(), description: data.description || '',
        department: data.department.trim(), assigned_to: data.assigned_to || '', assigned_to_name: assignedName,
        created_by: actor, priority: data.priority || 'Medium', status, progress,
        start_date: startDate, due_date: dueDate, expected_completion_date: expectedDate, completed_at: completedAt,
        dependencies: data.dependencies || [], blockers: data.blockers || '', attachments: data.attachments || [],
        comments: [], completion_notes: data.completion_notes || '', created_at: now, updated_at: now
    };
    if (isDbMongo()) {
        await Task.create(record);
    } else {
        await getSqliteDb().run(
            `INSERT INTO ops_tasks (task_id, title, description, department, assigned_to, assigned_to_name, created_by, priority, status, progress, start_date, due_date, expected_completion_date, completed_at, dependencies, blockers, attachments, comments, completion_notes, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                record.task_id, record.title, record.description, record.department, record.assigned_to, record.assigned_to_name,
                record.created_by, record.priority, record.status, record.progress,
                startDate ? startDate.toISOString() : null, dueDate ? dueDate.toISOString() : null,
                expectedDate ? expectedDate.toISOString() : null, completedAt ? completedAt.toISOString() : null,
                JSON.stringify(record.dependencies), record.blockers, JSON.stringify(record.attachments),
                JSON.stringify(record.comments), record.completion_notes, now.toISOString(), now.toISOString()
            ]
        );
    }
    return hydrateTaskRow(record);
}

async function updateTask(taskId, updates, actor) {
    let existing = isDbMongo()
        ? cleanDoc(await Task.findOne({ task_id: taskId }).lean())
        : await getSqliteDb().get('SELECT * FROM ops_tasks WHERE task_id = ?', [taskId]);
    if (!existing) { const e = new Error(`Task ${taskId} not found.`); e.statusCode = 404; throw e; }

    const hydrated = hydrateTaskRow(existing);
    let assignedName = hydrated.assigned_to_name;
    if (updates.assigned_to !== undefined && updates.assigned_to !== hydrated.assigned_to) {
        if (!updates.assigned_to) assignedName = '';
        else if (isDbMongo()) {
            const org = await OrganizerMember.findOne({ member_id: updates.assigned_to }).lean();
            assignedName = org ? org.full_name : '';
        } else {
            const org = await getSqliteDb().get('SELECT full_name FROM ops_organizer_members WHERE member_id = ?', [updates.assigned_to]);
            assignedName = org ? org.full_name : '';
        }
    }
    const now = new Date();
    const nextStatus = updates.status !== undefined ? updates.status : hydrated.status;
    let nextProgress = updates.progress !== undefined ? Number(updates.progress) : Number(hydrated.progress || 0);
    let completedAt = parseDbDate(hydrated.completed_at);
    if (nextStatus === 'Completed') { nextProgress = 100; if (!completedAt) completedAt = now; }
    else if (updates.status !== undefined && hydrated.status === 'Completed') completedAt = null;

    const comments = [...hydrated.comments];
    if (updates.comment) comments.push({ author: actor, text: updates.comment, created_at: now.toISOString() });

    const merged = {
        title: updates.title !== undefined ? updates.title.trim() : hydrated.title,
        description: updates.description !== undefined ? updates.description : hydrated.description,
        department: updates.department !== undefined ? updates.department.trim() : hydrated.department,
        assigned_to: updates.assigned_to !== undefined ? updates.assigned_to : hydrated.assigned_to,
        assigned_to_name: assignedName,
        priority: updates.priority !== undefined ? updates.priority : hydrated.priority,
        status: nextStatus, progress: nextProgress,
        start_date: updates.start_date !== undefined ? parseDbDate(updates.start_date) : parseDbDate(hydrated.start_date),
        due_date: updates.due_date !== undefined ? parseDbDate(updates.due_date) : parseDbDate(hydrated.due_date),
        expected_completion_date: updates.expected_completion_date !== undefined ? parseDbDate(updates.expected_completion_date) : parseDbDate(hydrated.expected_completion_date),
        completed_at: completedAt,
        dependencies: updates.dependencies !== undefined ? updates.dependencies : hydrated.dependencies,
        blockers: updates.blockers !== undefined ? updates.blockers : hydrated.blockers,
        attachments: updates.attachments !== undefined ? updates.attachments : hydrated.attachments,
        comments,
        completion_notes: updates.completion_notes !== undefined ? updates.completion_notes : hydrated.completion_notes,
        updated_at: now
    };
    if (isDbMongo()) {
        await Task.updateOne({ task_id: taskId }, { $set: merged });
        return hydrateTaskRow(cleanDoc(await Task.findOne({ task_id: taskId }).lean()));
    }
    await getSqliteDb().run(
        `UPDATE ops_tasks SET title=?, description=?, department=?, assigned_to=?, assigned_to_name=?, priority=?, status=?, progress=?, start_date=?, due_date=?, expected_completion_date=?, completed_at=?, dependencies=?, blockers=?, attachments=?, comments=?, completion_notes=?, updated_at=? WHERE task_id=?`,
        [
            merged.title, merged.description, merged.department, merged.assigned_to, merged.assigned_to_name,
            merged.priority, merged.status, merged.progress,
            merged.start_date ? merged.start_date.toISOString() : null,
            merged.due_date ? merged.due_date.toISOString() : null,
            merged.expected_completion_date ? merged.expected_completion_date.toISOString() : null,
            merged.completed_at ? merged.completed_at.toISOString() : null,
            JSON.stringify(merged.dependencies), merged.blockers, JSON.stringify(merged.attachments),
            JSON.stringify(merged.comments), merged.completion_notes, now.toISOString(), taskId
        ]
    );
    return hydrateTaskRow(await getSqliteDb().get('SELECT * FROM ops_tasks WHERE task_id = ?', [taskId]));
}

async function listWorkReports(query = {}) {
    const { reports } = await fetchAllTasksAndReports();
    let list = reports;
    if (query.date) list = list.filter((r) => r.report_date === query.date);
    if (query.department && query.department !== 'ALL') list = list.filter((r) => r.department === query.department);
    if (query.member_id && query.member_id !== 'ALL') list = list.filter((r) => r.member_id === query.member_id);
    if (query.search) {
        const q = String(query.search).trim().toLowerCase();
        list = list.filter((r) => String(r.member_name).toLowerCase().includes(q) || String(r.completed_work).toLowerCase().includes(q) || String(r.department).toLowerCase().includes(q));
    }
    const page = Math.max(1, parseInt(query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 25));
    return { rows: list.slice((page - 1) * limit, page * limit), pagination: { page, limit, total: list.length, totalPages: Math.max(1, Math.ceil(list.length / limit)) } };
}

async function createWorkReport(data, actor) {
    const org = isDbMongo()
        ? cleanDoc(await OrganizerMember.findOne({ member_id: data.member_id }).lean())
        : await getSqliteDb().get('SELECT * FROM ops_organizer_members WHERE member_id = ?', [data.member_id]);
    if (!org) { const e = new Error(`Organizer member ${data.member_id} not found.`); e.statusCode = 404; throw e; }

    const reportId = await nextSequenceId('ops_work_report', 'WRK');
    const now = new Date();
    const record = {
        report_id: reportId, report_date: data.report_date, member_id: org.member_id, member_name: org.full_name,
        department: data.department || org.department, tasks_worked_on: data.tasks_worked_on || [],
        completed_work: data.completed_work, ongoing_work: data.ongoing_work || '', blockers: data.blockers || '',
        support_required: data.support_required || '', next_day_plan: data.next_day_plan || '',
        time_spent_hours: Number(data.time_spent_hours || 0), attachments: data.attachments || [],
        review_status: 'PENDING', reviewed_by: '', reviewed_at: null, review_comments: '',
        submitted_by: actor, submitted_at: now, updated_at: now
    };
    if (isDbMongo()) {
        await DailyWorkReport.create(record);
    } else {
        await getSqliteDb().run(
            `INSERT INTO ops_daily_work_reports (report_id, report_date, member_id, member_name, department, tasks_worked_on, completed_work, ongoing_work, blockers, support_required, next_day_plan, time_spent_hours, attachments, review_status, submitted_by, submitted_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [record.report_id, record.report_date, record.member_id, record.member_name, record.department, JSON.stringify(record.tasks_worked_on), record.completed_work, record.ongoing_work, record.blockers, record.support_required, record.next_day_plan, record.time_spent_hours, JSON.stringify(record.attachments), record.review_status, record.submitted_by, now.toISOString(), now.toISOString()]
        );
    }
    return record;
}

async function reviewWorkReport(reportId, reviewData, actor) {
    const now = new Date();
    if (isDbMongo()) {
        const existing = await DailyWorkReport.findOne({ report_id: reportId }).lean();
        if (!existing) { const e = new Error('Work report not found.'); e.statusCode = 404; throw e; }
        await DailyWorkReport.updateOne({ report_id: reportId }, { $set: { review_status: reviewData.review_status, review_comments: reviewData.review_comments || '', reviewed_by: actor, reviewed_at: now, updated_at: now } });
        return cleanDoc(await DailyWorkReport.findOne({ report_id: reportId }).lean());
    }
    const db = getSqliteDb();
    const existing = await db.get('SELECT * FROM ops_daily_work_reports WHERE report_id = ?', [reportId]);
    if (!existing) { const e = new Error('Work report not found.'); e.statusCode = 404; throw e; }
    await db.run(`UPDATE ops_daily_work_reports SET review_status=?, review_comments=?, reviewed_by=?, reviewed_at=?, updated_at=? WHERE report_id=?`, [reviewData.review_status, reviewData.review_comments || '', actor, now.toISOString(), now.toISOString(), reportId]);
    return await db.get('SELECT * FROM ops_daily_work_reports WHERE report_id = ?', [reportId]);
}

async function getTaskAndOrganizerAnalytics(query = {}) {
    const range = resolveDateRange({ preset: query.preset || 'last30', startDate: query.startDate, endDate: query.endDate });
    const todayKey = range.todayKey;
    const weekRange = resolveDateRange({ preset: 'this_week' });
    const departments = await ensureDefaultDepartments();
    const { tasks, reports, organizers } = await fetchAllTasksAndReports();

    const filteredTasks = (query.department && query.department !== 'ALL') ? tasks.filter((t) => t.department === query.department) : tasks;
    const totalTasks = filteredTasks.length;
    const completedToday = filteredTasks.filter((t) => t.status === 'Completed' && getIstDateKey(t.completed_at) === todayKey).length;
    const completedThisWeek = filteredTasks.filter((t) => t.status === 'Completed' && getIstDateKey(t.completed_at) >= weekRange.startKey).length;
    const completedTotal = filteredTasks.filter((t) => t.status === 'Completed').length;
    const inProgress = filteredTasks.filter((t) => t.status === 'In Progress').length;
    const pendingTasks = filteredTasks.filter((t) => t.status !== 'Completed').length;
    const overdueTasks = filteredTasks.filter((t) => t.is_overdue).length;
    const blockedTasks = filteredTasks.filter((t) => t.status === 'Blocked').length;
    const completionPct = totalTasks > 0 ? Math.round((completedTotal / totalTasks) * 1000) / 10 : 0;

    const deptNames = Array.from(new Set([...departments.filter((d) => d.is_active).map((d) => d.name), ...tasks.map((t) => t.department)])).sort();
    const departmentBreakdown = deptNames.map((dept) => {
        const dt = tasks.filter((t) => t.department === dept);
        const comp = dt.filter((t) => t.status === 'Completed').length;
        return {
            department: dept,
            organizersCount: organizers.filter((o) => o.department === dept && o.is_active).length,
            total: dt.length,
            completed: comp,
            inProgress: dt.filter((t) => t.status === 'In Progress').length,
            pending: dt.length - comp,
            overdue: dt.filter((t) => t.is_overdue).length,
            completionRate: dt.length > 0 ? Math.round((comp / dt.length) * 100) : 0
        };
    }).filter((d) => d.total > 0 || d.organizersCount > 0 || departments.some((x) => x.name === d.department && x.is_active));

    const targetDate = query.date || todayKey;
    const memberActivity = organizers.map((org) => {
        const myTasks = tasks.filter((t) => t.assigned_to === org.member_id);
        const myCompleted = myTasks.filter((t) => t.status === 'Completed');
        const myReports = reports.filter((r) => r.member_id === org.member_id);
        const reportedToday = myReports.some((r) => r.report_date === targetDate);
        return {
            member_id: org.member_id,
            full_name: org.full_name,
            department: org.department,
            designation: org.designation,
            is_active: org.is_active,
            assignedTasks: myTasks.length,
            completedTasks: myCompleted.length,
            completedToday: myCompleted.filter((t) => getIstDateKey(t.completed_at) === targetDate).length,
            inProgressTasks: myTasks.filter((t) => t.status === 'In Progress').length,
            pendingTasks: myTasks.filter((t) => t.status !== 'Completed').length,
            overdueTasks: myTasks.filter((t) => t.is_overdue).length,
            reportsSubmitted: myReports.length,
            reportedToday,
            workStatus: reportedToday ? 'Reported' : (myTasks.some((t) => t.is_overdue) ? 'Overdue Tasks' : 'Active')
        };
    });

    const statusDist = TASK_STATUSES.map((st) => ({
        label: st,
        count: st === 'Overdue' ? overdueTasks : filteredTasks.filter((t) => t.status === st).length
    }));
    const priorityDist = TASK_PRIORITIES.map((pr) => ({ label: pr, count: filteredTasks.filter((t) => t.priority === pr).length }));

    const dateKeys = enumerateIstDateKeys(range.startKey, range.endKey, 90);
    const dailyTrend = dateKeys.map((dk) => ({
        date: dk,
        completed: filteredTasks.filter((t) => t.status === 'Completed' && getIstDateKey(t.completed_at) === dk).length,
        created: filteredTasks.filter((t) => getIstDateKey(t.created_at) === dk).length,
        reportsSubmitted: reports.filter((r) => r.report_date === dk).length
    }));

    const activeOrgs = organizers.filter((o) => o.is_active).length;
    const reportsTodayCount = new Set(reports.filter((r) => r.report_date === todayKey).map((r) => r.member_id)).size;

    return {
        timezone: REPORTING_TIMEZONE,
        kpis: {
            totalOrganizers: organizers.length,
            activeOrganizers: activeOrgs,
            totalTasks,
            completedToday,
            completedThisWeek,
            completedTotal,
            inProgress,
            pendingTasks,
            overdueTasks,
            blockedTasks,
            completionPct,
            reportsToday: reportsTodayCount,
            reportsPendingToday: Math.max(0, activeOrgs - reportsTodayCount),
            reportSubmissionPct: activeOrgs > 0 ? Math.round((reportsTodayCount / activeOrgs) * 1000) / 10 : 0
        },
        departmentBreakdown,
        memberActivity,
        charts: { statusDist, priorityDist, dailyTrend }
    };
}

// ==========================================
// 4. EVENT READINESS, MILESTONES & FINANCIALS
// ==========================================
async function listMilestones() {
    if (isDbMongo()) {
        return (await PreparationMilestone.find({}).sort({ category: 1, created_at: 1 }).lean()).map(cleanDoc);
    }
    return (await getSqliteDb().all('SELECT * FROM ops_preparation_milestones ORDER BY category ASC, created_at ASC')).map((m) => ({
        ...m,
        id: String(m.id),
        dependencies: safeJsonParse(m.dependencies, [])
    }));
}

async function createOrUpdateMilestone(data, actor, milestoneId = null) {
    const now = new Date();
    if (milestoneId) {
        if (isDbMongo()) {
            const existing = await PreparationMilestone.findOne({ milestone_id: milestoneId }).lean();
            if (!existing) { const e = new Error('Milestone not found.'); e.statusCode = 404; throw e; }
            await PreparationMilestone.updateOne({ milestone_id: milestoneId }, { $set: { ...data, updated_by: actor, updated_at: now } });
            return cleanDoc(await PreparationMilestone.findOne({ milestone_id: milestoneId }).lean());
        }
        const db = getSqliteDb();
        const existing = await db.get('SELECT * FROM ops_preparation_milestones WHERE milestone_id = ?', [milestoneId]);
        if (!existing) { const e = new Error('Milestone not found.'); e.statusCode = 404; throw e; }
        const merged = { ...existing, ...data };
        const deps = Array.isArray(merged.dependencies) ? JSON.stringify(merged.dependencies) : (merged.dependencies || '[]');
        await db.run(
            `UPDATE ops_preparation_milestones SET category=?, title=?, description=?, department=?, status=?, target_value=?, current_value=?, unit=?, responsible_person=?, due_date=?, dependencies=?, evidence=?, notes=?, updated_by=?, updated_at=? WHERE milestone_id=?`,
            [merged.category, merged.title, merged.description || '', merged.department || 'Event Management', merged.status || 'Pending', Number(merged.target_value), Number(merged.current_value), merged.unit || '%', merged.responsible_person || '', merged.due_date || '', deps, merged.evidence || '', merged.notes || '', actor, now.toISOString(), milestoneId]
        );
        return await db.get('SELECT * FROM ops_preparation_milestones WHERE milestone_id = ?', [milestoneId]);
    }
    const id = await nextSequenceId('ops_milestone', 'MLS');
    const record = {
        milestone_id: id, category: data.category, title: data.title, description: data.description || '',
        department: data.department || 'Event Management', status: data.status || 'Pending',
        target_value: Number(data.target_value || 100), current_value: Number(data.current_value || 0),
        unit: data.unit || '%', responsible_person: data.responsible_person || '', due_date: data.due_date || '',
        dependencies: data.dependencies || [], evidence: data.evidence || '', notes: data.notes || '',
        updated_by: actor, updated_at: now, created_at: now
    };
    if (isDbMongo()) {
        await PreparationMilestone.create(record);
    } else {
        await getSqliteDb().run(
            `INSERT INTO ops_preparation_milestones (milestone_id, category, title, description, department, status, target_value, current_value, unit, responsible_person, due_date, dependencies, evidence, notes, updated_by, updated_at, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [record.milestone_id, record.category, record.title, record.description, record.department, record.status, record.target_value, record.current_value, record.unit, record.responsible_person, record.due_date, JSON.stringify(record.dependencies), record.evidence, record.notes, record.updated_by, now.toISOString(), now.toISOString()]
        );
    }
    return record;
}

async function getReadinessAnalytics() {
    const todayKey = getIstDateKey(new Date());
    const [milestones, taskData] = await Promise.all([listMilestones(), getTaskAndOrganizerAnalytics({})]);
    const completed = milestones.filter((m) => m.status === 'Completed' || Number(m.current_value) >= Number(m.target_value)).length;
    const inProgress = milestones.filter((m) => m.status === 'In Progress').length;
    const blocked = milestones.filter((m) => m.status === 'Blocked').length;
    const overdue = milestones.filter((m) => m.due_date && m.due_date < todayKey && m.status !== 'Completed' && Number(m.current_value) < Number(m.target_value)).length;
    const pending = Math.max(0, milestones.length - completed);

    const milestoneAvgPct = milestones.length > 0
        ? milestones.reduce((acc, m) => acc + Math.min(100, Number(m.target_value) > 0 ? (Number(m.current_value) / Number(m.target_value)) * 100 : 0), 0) / milestones.length
        : null;

    // Documented transparent readiness rule: average of available automatic task completion & milestone completion
    const factors = [];
    if (taskData.kpis.totalTasks > 0) factors.push(taskData.kpis.completionPct);
    if (milestoneAvgPct !== null) factors.push(milestoneAvgPct);
    const overallReadinessPct = factors.length > 0 ? Math.round((factors.reduce((a, b) => a + b, 0) / factors.length) * 10) / 10 : 0;

    return {
        kpis: { totalMilestones: milestones.length, completedMilestones: completed, inProgressMilestones: inProgress, pendingMilestones: pending, overdueMilestones: overdue, blockedMilestones: blocked, overallReadinessPct },
        milestones,
        departmentProgress: taskData.departmentBreakdown
    };
}

async function listExpenses(query = {}) {
    let expenses = isDbMongo()
        ? (await Expense.find({}).sort({ expense_date: -1, created_at: -1 }).lean()).map(cleanDoc)
        : (await getSqliteDb().all('SELECT * FROM ops_expenses ORDER BY expense_date DESC, created_at DESC')).map((e) => ({ ...e, id: String(e.id) }));
    if (query.approval_status && query.approval_status !== 'ALL') expenses = expenses.filter((e) => e.approval_status === query.approval_status);
    if (query.department && query.department !== 'ALL') expenses = expenses.filter((e) => e.department === query.department);
    return expenses;
}

async function createExpense(data, actor) {
    const expenseId = await nextSequenceId('ops_expense', 'EXP');
    const now = new Date();
    const hasProof = Boolean(data.supporting_doc && String(data.supporting_doc).trim());
    const record = {
        expense_id: expenseId, category: data.category, description: data.description, amount: Number(data.amount),
        expense_date: data.expense_date, department: data.department, recorded_by: actor,
        payment_status: hasProof ? (data.payment_status === 'REIMBURSED' ? 'REIMBURSED' : 'PAID') : (data.payment_status || 'UNPAID'),
        approval_status: hasProof ? 'APPROVED' : 'PENDING',
        approved_by: hasProof ? actor : '', approved_at: hasProof ? now : null,
        supporting_doc: data.supporting_doc || '', notes: data.notes || '',
        created_at: now, updated_at: now
    };
    if (isDbMongo()) {
        await Expense.create(record);
    } else {
        await getSqliteDb().run(
            `INSERT INTO ops_expenses (expense_id, category, description, amount, expense_date, department, recorded_by, payment_status, approval_status, approved_by, approved_at, supporting_doc, notes, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [record.expense_id, record.category, record.description, record.amount, record.expense_date, record.department, record.recorded_by, record.payment_status, record.approval_status, record.approved_by, record.approved_at ? record.approved_at.toISOString() : null, record.supporting_doc, record.notes, now.toISOString(), now.toISOString()]
        );
    }
    return record;
}

async function updateExpense(expenseId, updates, actor) {
    const now = new Date();
    if (isDbMongo()) {
        const existing = await Expense.findOne({ expense_id: expenseId }).lean();
        if (!existing) { const e = new Error('Expense not found.'); e.statusCode = 404; throw e; }
        const setObj = { ...updates, updated_at: now };
        if (updates.approval_status === 'APPROVED' || updates.approval_status === 'REJECTED') {
            setObj.approved_by = actor;
            setObj.approved_at = now;
        }
        await Expense.updateOne({ expense_id: expenseId }, { $set: setObj });
        return cleanDoc(await Expense.findOne({ expense_id: expenseId }).lean());
    }
    const db = getSqliteDb();
    const existing = await db.get('SELECT * FROM ops_expenses WHERE expense_id = ?', [expenseId]);
    if (!existing) { const e = new Error('Expense not found.'); e.statusCode = 404; throw e; }
    const merged = { ...existing, ...updates };
    const approvedBy = (updates.approval_status === 'APPROVED' || updates.approval_status === 'REJECTED') ? actor : existing.approved_by;
    const approvedAt = (updates.approval_status === 'APPROVED' || updates.approval_status === 'REJECTED') ? now.toISOString() : existing.approved_at;
    await db.run(
        `UPDATE ops_expenses SET category=?, description=?, amount=?, expense_date=?, department=?, payment_status=?, approval_status=?, approved_by=?, approved_at=?, supporting_doc=?, notes=?, updated_at=? WHERE expense_id=?`,
        [merged.category, merged.description, Number(merged.amount), merged.expense_date, merged.department, merged.payment_status, merged.approval_status, approvedBy, approvedAt, merged.supporting_doc || '', merged.notes || '', now.toISOString(), expenseId]
    );
    return await db.get('SELECT * FROM ops_expenses WHERE expense_id = ?', [expenseId]);
}

async function getFinancialOverview(query = {}) {
    const [spon, expenses, reg] = await Promise.all([
        getSponsorshipAnalytics(query),
        listExpenses(query),
        getRegistrationAnalytics({ ...query, page: 1, limit: 10000 })
    ]);
    const approvedExpenses = expenses.filter((e) => e.approval_status === 'APPROVED');
    const pendingExpenses = expenses.filter((e) => e.approval_status === 'PENDING');
    const totalExpenses = approvedExpenses.reduce((acc, e) => acc + Number(e.amount || 0), 0);

    const teamRows = reg.table.rows.filter((r) => r.record_type === 'TEAM');
    const verifiedTeams = teamRows.filter((r) => r.payment_verified === 1);
    const pendingTeams = teamRows.filter((r) => r.payment_verified === 0);
    const rejectedTeams = teamRows.filter((r) => r.payment_verified === -1);

    const verifiedRegIncome = verifiedTeams.reduce((acc, r) => acc + Number(r.amount_inr || 0), 0);
    const pendingRegIncome = pendingTeams.reduce((acc, r) => acc + Number(r.amount_inr || 0), 0);
    const rejectedRegAmount = rejectedTeams.reduce((acc, r) => acc + Number(r.amount_inr || 0), 0);
    const totalExpectedRegIncome = verifiedRegIncome + pendingRegIncome;
    const totalPayingParticipants = verifiedTeams.reduce((acc, r) => acc + Number(r.member_count || 0), 0);
    const pendingParticipants = pendingTeams.reduce((acc, r) => acc + Number(r.member_count || 0), 0);

    const byCategory = new Map();
    for (const e of approvedExpenses) {
        byCategory.set(e.category, (byCategory.get(e.category) || 0) + Number(e.amount || 0));
    }

    const range = resolveDateRange({ preset: query.preset || 'last30', startDate: query.startDate, endDate: query.endDate });
    const dailySpend = enumerateIstDateKeys(range.startKey, range.endKey, 90).map((dk) => ({
        date: dk,
        amount: approvedExpenses
            .filter((e) => e.expense_date === dk)
            .reduce((sum, e) => sum + Number(e.amount || 0), 0)
    }));

    const todayKey = getIstDateKey(new Date());
    const [curYear, curMonth] = todayKey.split('-').map(Number);
    const monthlySpend = [];
    for (let m = 5; m >= 0; m--) {
        const dt = new Date(Date.UTC(curYear, curMonth - 1 - m, 1));
        const ym = dt.toISOString().slice(0, 7);
        const amount = approvedExpenses
            .filter((e) => String(e.expense_date || '').startsWith(ym))
            .reduce((sum, e) => sum + Number(e.amount || 0), 0);
        monthlySpend.push({ month: ym, amount });
    }

    return {
        kpis: {
            totalCommittedSponsorship: spon.kpis.committedAmount,
            totalReceivedSponsorship: spon.kpis.receivedAmount,
            outstandingSponsorship: spon.kpis.pendingAmount,
            verifiedRegistrationIncome: verifiedRegIncome,
            pendingRegistrationIncome: pendingRegIncome,
            rejectedRegistrationAmount: rejectedRegAmount,
            totalExpectedRegistrationIncome: totalExpectedRegIncome,
            totalRecordedExpenses: totalExpenses,
            approvedExpensesCount: approvedExpenses.length,
            pendingExpenseApprovals: pendingExpenses.length,
            netRecordedBalance: spon.kpis.receivedAmount + verifiedRegIncome - totalExpenses
        },
        registrationFinancials: {
            perMemberFeeInr: 150,
            verifiedTeamsCount: verifiedTeams.length,
            pendingTeamsCount: pendingTeams.length,
            rejectedTeamsCount: rejectedTeams.length,
            totalPayingParticipants,
            pendingParticipants,
            verifiedRegistrationIncome: verifiedRegIncome,
            pendingRegistrationIncome: pendingRegIncome,
            rejectedRegistrationAmount: rejectedRegAmount,
            totalExpectedRegistrationIncome: totalExpectedRegIncome,
            teams: teamRows
        },
        expenses,
        charts: {
            dailySpend,
            monthlySpend,
            expenseByCategory: Array.from(byCategory.entries()).map(([label, amount]) => ({ label, value: amount, amount })),
            incomeVsExpense: [
                { label: 'Verified Reg', value: verifiedRegIncome },
                { label: 'Pending Reg', value: pendingRegIncome },
                { label: 'Sponsor Received', value: spon.kpis.receivedAmount },
                { label: 'Total Expenses', value: totalExpenses }
            ],
            sponsorshipFinancials: spon.charts.financials
        }
    };
}

// ==========================================
// 5. ATTENDANCE, TARGETS, NOTIFICATIONS & OVERVIEW
// ==========================================
async function getAttendanceAnalytics() {
    const { teams, members, attendance } = await fetchAllTeamsAndMembers();
    const presentMembers = members.filter((m) => String(m.attendance_status || '').toUpperCase() === 'PRESENT').length;
    const absentMembers = Math.max(0, members.length - presentMembers);
    const presentTeams = attendance.filter((a) => String(a.status || '').toUpperCase() === 'PRESENT').length;
    return {
        kpis: {
            totalTeams: teams.length,
            teamsCheckedIn: presentTeams,
            totalParticipants: members.length,
            presentParticipants: presentMembers,
            absentParticipants: absentMembers,
            attendancePct: members.length > 0 ? Math.round((presentMembers / members.length) * 1000) / 10 : 0
        },
        records: attendance
    };
}

async function listTargets() {
    return isDbMongo()
        ? (await OperationalTarget.find({}).sort({ start_date: -1, created_at: -1 }).lean()).map(cleanDoc)
        : (await getSqliteDb().all('SELECT * FROM ops_operational_targets ORDER BY start_date DESC, created_at DESC')).map((t) => ({ ...t, id: String(t.id) }));
}

async function createTarget(data, actor) {
    const targetId = await nextSequenceId('ops_target', 'TGT');
    const now = new Date();
    const record = { target_id: targetId, metric: data.metric, label: data.label, department: data.department || 'ALL', target_value: Number(data.target_value), start_date: data.start_date, end_date: data.end_date || '', created_by: actor, created_at: now, updated_at: now };
    if (isDbMongo()) await OperationalTarget.create(record);
    else {
        await getSqliteDb().run(`INSERT INTO ops_operational_targets (target_id, metric, label, department, target_value, start_date, end_date, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [record.target_id, record.metric, record.label, record.department, record.target_value, record.start_date, record.end_date, record.created_by, now.toISOString(), now.toISOString()]);
    }
    return record;
}

async function deleteTarget(targetId) {
    if (isDbMongo()) {
        const res = await OperationalTarget.deleteOne({ target_id: targetId });
        if (!res.deletedCount) { const e = new Error('Target not found.'); e.statusCode = 404; throw e; }
    } else {
        const res = await getSqliteDb().run('DELETE FROM ops_operational_targets WHERE target_id = ?', [targetId]);
        if (!res.changes) { const e = new Error('Target not found.'); e.statusCode = 404; throw e; }
    }
    return { deleted: true, target_id: targetId };
}

async function getOperationalNotifications(username) {
    const todayKey = getIstDateKey(new Date());
    const [spon, taskData, readiness, expenses] = await Promise.all([
        getSponsorshipAnalytics({ preset: 'today' }),
        getTaskAndOrganizerAnalytics({ date: todayKey }),
        getReadinessAnalytics(),
        listExpenses({ approval_status: 'PENDING' })
    ]);

    const alerts = [];
    for (const s of spon.followUpAlerts.overdue) {
        alerts.push({ key: `sponsor_overdue_${s.sponsor_id}_${todayKey}`, category: 'Sponsorship', severity: 'high', title: `Overdue Sponsor Follow-up: ${s.company_name}`, detail: `Contact: ${s.contact_person} (${s.status})`, linkModule: 'sponsors' });
    }
    for (const s of spon.followUpAlerts.dueToday) {
        alerts.push({ key: `sponsor_today_${s.sponsor_id}_${todayKey}`, category: 'Sponsorship', severity: 'medium', title: `Follow-up Due Today: ${s.company_name}`, detail: `Contact: ${s.contact_person} (${s.status})`, linkModule: 'sponsors' });
    }
    if (taskData.kpis.overdueTasks > 0) {
        alerts.push({ key: `tasks_overdue_${todayKey}_${taskData.kpis.overdueTasks}`, category: 'Tasks', severity: 'high', title: `${taskData.kpis.overdueTasks} Overdue Task(s)`, detail: 'Review deadlines in Task Management.', linkModule: 'tasks' });
    }
    const missingReports = taskData.memberActivity.filter((m) => m.is_active && !m.reportedToday);
    if (missingReports.length > 0) {
        alerts.push({ key: `missing_reports_${todayKey}_${missingReports.length}`, category: 'Daily Reports', severity: 'medium', title: `${missingReports.length} Organizer(s) Pending Daily Report`, detail: missingReports.slice(0, 3).map((m) => m.full_name).join(', '), linkModule: 'work-reports' });
    }
    if (readiness.kpis.overdueMilestones > 0) {
        alerts.push({ key: `milestones_overdue_${todayKey}_${readiness.kpis.overdueMilestones}`, category: 'Readiness', severity: 'high', title: `${readiness.kpis.overdueMilestones} Overdue Milestone(s)`, detail: 'Check Event Preparation timeline.', linkModule: 'preparation' });
    }
    if (expenses.length > 0) {
        alerts.push({ key: `expenses_pending_${todayKey}_${expenses.length}`, category: 'Financials', severity: 'info', title: `${expenses.length} Expense(s) Awaiting Approval`, detail: 'Review in Financial Overview.', linkModule: 'financials' });
    }

    const userLower = String(username || '').toLowerCase();
    let readKeys = new Set();
    if (userLower) {
        const reads = isDbMongo()
            ? await OpsNotificationRead.find({ username_lower: userLower }).lean()
            : await getSqliteDb().all('SELECT notification_key FROM ops_notification_reads WHERE username_lower = ?', [userLower]);
        readKeys = new Set(reads.map((r) => r.notification_key));
    }
    return alerts.map((a) => ({ ...a, is_read: readKeys.has(a.key) }));
}

async function markNotificationRead(username, notificationKey) {
    const userLower = String(username || '').toLowerCase();
    if (!userLower || !notificationKey) return;
    if (isDbMongo()) {
        await OpsNotificationRead.updateOne({ username_lower: userLower, notification_key: notificationKey }, { $set: { read_at: new Date() } }, { upsert: true });
    } else {
        await getSqliteDb().run(`INSERT OR REPLACE INTO ops_notification_reads (username_lower, notification_key, read_at) VALUES (?, ?, ?)`, [userLower, notificationKey, new Date().toISOString()]);
    }
}

async function getRecentActivityFeed(limit = 20) {
    if (isDbMongo()) {
        return (await ActivityLog.find({}).sort({ created_at: -1 }).limit(limit).lean()).map(cleanDoc);
    }
    return (await getSqliteDb().all('SELECT * FROM activity_logs ORDER BY id DESC LIMIT ?', [limit])).map((r) => ({ ...r, id: String(r.id) }));
}

async function getOperationsOverview(query = {}, username = '') {
    const [reg, spon, taskData, readiness, notifications, recentActivity, targets] = await Promise.all([
        getRegistrationAnalytics(query),
        getSponsorshipAnalytics(query),
        getTaskAndOrganizerAnalytics(query),
        getReadinessAnalytics(),
        getOperationalNotifications(username),
        getRecentActivityFeed(15),
        listTargets()
    ]);

    return {
        timezone: REPORTING_TIMEZONE,
        generatedAt: getKolkataTimestamp(),
        kpis: {
            registration: {
                totalTeams: reg.summary.total.teams,
                totalParticipants: reg.summary.total.participants,
                teamsToday: reg.summary.today.teams,
                participantsToday: reg.summary.today.participants,
                teamsThisWeek: reg.summary.thisWeek.teams,
                participantsThisWeek: reg.summary.thisWeek.participants,
                nationalTeams: reg.summary.national.totalTeams,
                internationalRegistrations: reg.summary.international.totalRegistrations,
                pendingRegistrations: reg.summary.pendingRegistrations,
                approvedRegistrations: reg.summary.approvedRegistrations,
                rejectedRegistrations: reg.summary.rejectedRegistrations,
                teamsPctChange: reg.summary.changes.teamsPct,
                participantsPctChange: reg.summary.changes.participantsPct
            },
            sponsorship: spon.kpis,
            organizing: taskData.kpis,
            preparation: readiness.kpis
        },
        charts: {
            registrationDaily: reg.charts.dailySeries,
            nationalVsInternational: reg.charts.nationalVsInternational,
            registrationStatus: reg.charts.statusDistribution,
            sponsorshipFunnel: spon.charts.funnel,
            sponsorshipFinancials: spon.charts.financials,
            departmentPerformance: taskData.departmentBreakdown,
            taskDailyTrend: taskData.charts.dailyTrend
        },
        targets,
        notifications,
        recentActivity,
        collegeBreakdown: reg.collegeBreakdown
    };
}

async function globalSearch(q) {
    const term = String(q || '').trim().toLowerCase();
    if (!term || term.length < 2) return { teams: [], sponsors: [], organizers: [], tasks: [], milestones: [] };
    const [reg, sponsors, organizers, tasks, milestones] = await Promise.all([
        getRegistrationAnalytics({ search: term, limit: 8 }),
        listSponsors({ search: term, limit: 8 }),
        listOrganizers({ search: term }),
        listTasks({ search: term, limit: 8 }),
        listMilestones()
    ]);
    return {
        teams: reg.table.rows,
        sponsors: sponsors.rows,
        organizers: organizers.members.slice(0, 8),
        tasks: tasks.rows,
        milestones: milestones.filter((m) => String(m.title).toLowerCase().includes(term) || String(m.category).toLowerCase().includes(term)).slice(0, 8)
    };
}

function csvEscape(val) {
    let str = val === null || val === undefined ? '' : String(val);
    if (/^[=+\-@\t\r]/.test(str)) str = `'${str}`;
    if (/[",\n\r]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
    return str;
}

function buildCsvDocument({ headers, rows }) {
    const colCount = Array.isArray(headers) ? headers.length : 0;
    const headerLine = (headers || []).map(csvEscape).join(',');
    const dataLines = (rows || []).map((r) => {
        const arr = Array.isArray(r) ? r : [];
        const normalized = [];
        for (let i = 0; i < colCount; i++) {
            normalized.push(csvEscape(arr[i] !== undefined && arr[i] !== null ? arr[i] : ''));
        }
        return normalized.join(',');
    });
    return `\uFEFF${[headerLine, ...dataLines].join('\r\n')}`;
}

module.exports = {
    computePctChange,
    getRegistrationAnalytics,
    listSponsors,
    createSponsor,
    getSponsorById,
    updateSponsor,
    addSponsorActivity,
    getSponsorshipAnalytics,
    ensureDefaultDepartments,
    createDepartment,
    updateDepartment,
    listOrganizers,
    createOrganizer,
    updateOrganizer,
    listTasks,
    createTask,
    updateTask,
    listWorkReports,
    createWorkReport,
    reviewWorkReport,
    getTaskAndOrganizerAnalytics,
    listMilestones,
    createOrUpdateMilestone,
    getReadinessAnalytics,
    listExpenses,
    createExpense,
    updateExpense,
    getFinancialOverview,
    getAttendanceAnalytics,
    listTargets,
    createTarget,
    deleteTarget,
    getOperationalNotifications,
    markNotificationRead,
    getOperationsOverview,
    globalSearch,
    buildCsvDocument
};
