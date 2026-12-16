'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { setupIsolatedAppEnvironment, createValidPngBuffer } = require('../helpers/testEnv');
const { generateBase32Secret, generateTotpCode } = require('../../backend/src/security/mfa');

describe('Operations & Intelligence Dashboard Integration & RBAC Suite', () => {
    let env;
    let baseUrl;
    let smtp;
    let mfaSecret;
    let superAdminToken;
    let sponsorLeadToken;
    let teamMemberToken;

    before(async () => {
        mfaSecret = generateBase32Secret(20);
        env = await setupIsolatedAppEnvironment({ mfaSecret });
        baseUrl = env.baseUrl;
        smtp = env.smtp;

        const loginRes = await fetch(`${baseUrl}/api/admin/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: 'test_super_admin', password: 'TestAdmin!Pass#2027' })
        });
        const loginData = await loginRes.json();
        assert.equal(loginRes.status, 202);
        const totp = generateTotpCode(mfaSecret);
        const mfaRes = await fetch(`${baseUrl}/api/admin/mfa/verify`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ challengeToken: loginData.challengeToken, code: totp })
        });
        const mfaData = await mfaRes.json();
        assert.equal(mfaRes.status, 200);
        superAdminToken = mfaData.token;

        const op1Res = await fetch(`${baseUrl}/api/admin/operators`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${superAdminToken}` },
            body: JSON.stringify({ username: 'ops_spon_lead', password: 'StrongPassword!123', role: 'sponsorship_lead', email: 'sponlead@xploitx.test' })
        });
        assert.equal(op1Res.status, 201);

        const op2Res = await fetch(`${baseUrl}/api/admin/operators`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${superAdminToken}` },
            body: JSON.stringify({ username: 'ops_member_1', password: 'StrongPassword!123', role: 'team_member', email: 'member1@xploitx.test' })
        });
        assert.equal(op2Res.status, 201);

        const l1 = await (await fetch(`${baseUrl}/api/admin/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: 'ops_spon_lead', password: 'StrongPassword!123' })
        })).json();
        sponsorLeadToken = l1.token;

        const l2 = await (await fetch(`${baseUrl}/api/admin/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: 'ops_member_1', password: 'StrongPassword!123' })
        })).json();
        teamMemberToken = l2.token;
    });

    after(async () => {
        if (env) await env.cleanup();
    });

    it('Enforces authentication and backend RBAC across /api/operations/* endpoints', async () => {
        const unauth = await fetch(`${baseUrl}/api/operations/overview`);
        assert.equal(unauth.status, 401);

        const forbiddenTask = await fetch(`${baseUrl}/api/operations/tasks`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${sponsorLeadToken}` },
            body: JSON.stringify({ title: 'Unauthorized task', department: 'Technical' })
        });
        assert.equal(forbiddenTask.status, 403);

        const forbiddenSponsor = await fetch(`${baseUrl}/api/operations/sponsors`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${teamMemberToken}` },
            body: JSON.stringify({ company_name: 'Blocked Corp', contact_person: 'Bob' })
        });
        assert.equal(forbiddenSponsor.status, 403);
    });

    it('Accurately counts National teams, members, and International registrations without double counting', async () => {
        const { getSqliteDb } = require('../../backend/src/config/database');
        const db = getSqliteDb();
        assert.ok(db, 'Expected isolated SQLite test DB');

        // Seed 1 National team with 2 members and 1 International individual directly in test DB
        const tRes = await db.run(
            `INSERT INTO teams (team_id, name, email, event, participation_type, payment_verified, amount_inr)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            ['XCTF-27-9001', 'OpsAuditTeam', 'ops-leader@example.edu', 'XPLOITX 2027 National CTF', 'offline', 1, 300]
        );
        const teamDbId = tRes.lastID;
        await db.run(
            `INSERT INTO members (team_db_id, name, email, phone, college, country, role) VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [teamDbId, 'Ops Leader', 'ops-leader@example.edu', '9876543210', 'PEC', 'India', 'LEADER']
        );
        await db.run(
            `INSERT INTO members (team_db_id, name, email, phone, college, country, role) VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [teamDbId, 'Ops Member', 'ops-mem2@example.edu', '9876543211', 'PEC', 'India', 'MEMBER']
        );
        await db.run(
            `INSERT INTO international_interests (name, email, country, organization, role_type) VALUES (?, ?, ?, ?, ?)`,
            ['Alice Global', 'alice@global.org', 'Germany', 'TU Munich', 'Student']
        );

        const monRes = await fetch(`${baseUrl}/api/operations/analytics/registrations?preset=today`, {
            headers: { 'Authorization': `Bearer ${superAdminToken}` }
        });
        assert.equal(monRes.status, 200);
        const mon = await monRes.json();

        assert.equal(mon.summary.total.teams, 1);
        assert.equal(mon.summary.national.totalTeams, 1);
        assert.equal(mon.summary.national.totalParticipants, 2);
        assert.equal(mon.summary.international.totalIndividualRegistrations, 1);
        assert.equal(mon.summary.total.participants, 3);
    });

    it('Manages Sponsors, prevents duplicates, separates unique sponsors from activities, and computes financials', async () => {
        const createRes = await fetch(`${baseUrl}/api/operations/sponsors`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${sponsorLeadToken}` },
            body: JSON.stringify({
                company_name: 'CyberShield Corp',
                contact_person: 'Jane Doe',
                email: 'jane@cybershield.test',
                industry: 'Cybersecurity',
                expected_amount: 100000,
                status: 'Contacted'
            })
        });
        assert.equal(createRes.status, 201);
        const { sponsor } = await createRes.json();

        const dupRes = await fetch(`${baseUrl}/api/operations/sponsors`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${sponsorLeadToken}` },
            body: JSON.stringify({ company_name: 'cybershield corp', contact_person: 'John' })
        });
        assert.equal(dupRes.status, 409);

        const act1 = await fetch(`${baseUrl}/api/operations/sponsors/${sponsor.sponsor_id}/activities`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${sponsorLeadToken}` },
            body: JSON.stringify({ activity_type: 'Follow-up', status_after: 'Interested', notes: 'Positive call' })
        });
        assert.equal(act1.status, 201);
        const act2 = await fetch(`${baseUrl}/api/operations/sponsors/${sponsor.sponsor_id}/activities`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${sponsorLeadToken}` },
            body: JSON.stringify({ activity_type: 'Confirmation', status_after: 'Confirmed', notes: 'Signed MoU' })
        });
        assert.equal(act2.status, 201);
        const patchSpon = await fetch(`${baseUrl}/api/operations/sponsors/${sponsor.sponsor_id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${sponsorLeadToken}` },
            body: JSON.stringify({ committed_amount: 75000, received_amount: 25000 })
        });
        assert.equal(patchSpon.status, 200);

        const analyticsRes = await fetch(`${baseUrl}/api/operations/analytics/sponsorships?preset=today`, {
            headers: { 'Authorization': `Bearer ${sponsorLeadToken}` }
        });
        const analytics = await analyticsRes.json();
        assert.equal(analytics.kpis.totalSponsorsInDb, 1);
        assert.equal(analytics.kpis.totalContacted, 1);
        assert.equal(analytics.kpis.totalOutreachActivities, 3);
        assert.equal(analytics.kpis.confirmedSponsors, 1);
        assert.equal(analytics.kpis.committedAmount, 75000);
        assert.equal(analytics.kpis.receivedAmount, 25000);
        assert.equal(analytics.kpis.pendingAmount, 50000);
    });

    it('Manages Organizers, Tasks, Work Reports with Review, Milestones, Expenses, Overview & Exports', async () => {
        const orgRes = await fetch(`${baseUrl}/api/operations/organizers`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${superAdminToken}` },
            body: JSON.stringify({ full_name: 'Member One', email: 'member1@xploitx.test', department: 'Technical', admin_username: 'ops_member_1' })
        });
        assert.equal(orgRes.status, 201);
        const { organizer } = await orgRes.json();

        const taskRes = await fetch(`${baseUrl}/api/operations/tasks`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${superAdminToken}` },
            body: JSON.stringify({ title: 'Deploy CTFd', department: 'Technical', assigned_to: organizer.member_id, priority: 'High' })
        });
        assert.equal(taskRes.status, 201);
        const { task } = await taskRes.json();

        const patchTask = await fetch(`${baseUrl}/api/operations/tasks/${task.task_id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${teamMemberToken}` },
            body: JSON.stringify({ status: 'Completed' })
        });
        assert.equal(patchTask.status, 200);

        const wrRes = await fetch(`${baseUrl}/api/operations/daily-reports`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${teamMemberToken}` },
            body: JSON.stringify({ report_date: '2026-12-07', member_id: organizer.member_id, completed_work: 'Configured challenges', time_spent_hours: 3 })
        });
        assert.equal(wrRes.status, 201);
        const { report } = await wrRes.json();

        const revRes = await fetch(`${baseUrl}/api/operations/daily-reports/${report.report_id}/review`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${superAdminToken}` },
            body: JSON.stringify({ review_status: 'ACKNOWLEDGED', review_comments: 'Looks good' })
        });
        assert.equal(revRes.status, 200);

        const expRes = await fetch(`${baseUrl}/api/operations/expenses`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${superAdminToken}` },
            body: JSON.stringify({ category: 'Infrastructure & Cloud', description: 'Cloud VMs', amount: 5000, expense_date: '2026-12-07', department: 'Technical' })
        });
        assert.equal(expRes.status, 201);
        const { expense } = await expRes.json();

        const appExp = await fetch(`${baseUrl}/api/operations/expenses/${expense.expense_id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${superAdminToken}` },
            body: JSON.stringify({ approval_status: 'APPROVED' })
        });
        assert.equal(appExp.status, 200);

        const fin = await (await fetch(`${baseUrl}/api/operations/financials`, { headers: { 'Authorization': `Bearer ${superAdminToken}` } })).json();
        assert.equal(fin.kpis.totalRecordedExpenses, 5000);
        assert.equal(fin.kpis.verifiedRegistrationIncome, 300);
        assert.equal(fin.kpis.netRecordedBalance, 20300);

        // Shop purchase with bill proof image auto-approves and syncs into total expenses & charts
        const sampleBill = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
        const shopExpRes = await fetch(`${baseUrl}/api/operations/expenses`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${superAdminToken}` },
            body: JSON.stringify({ category: 'Shop Purchase', description: 'Ethernet Cables', amount: 1500, expense_date: '2026-12-07', department: 'Technical', supporting_doc: sampleBill })
        });
        assert.equal(shopExpRes.status, 201);
        const { expense: shopExp } = await shopExpRes.json();
        assert.equal(shopExp.approval_status, 'APPROVED');
        assert.equal(shopExp.payment_status, 'PAID');

        const finAfter = await (await fetch(`${baseUrl}/api/operations/financials?preset=custom&startDate=2026-12-01&endDate=2026-12-10`, { headers: { 'Authorization': `Bearer ${superAdminToken}` } })).json();
        assert.equal(finAfter.kpis.totalRecordedExpenses, 6500);
        assert.equal(finAfter.kpis.netRecordedBalance, 18800);
        assert.equal(finAfter.expenses.find((e) => e.expense_id === shopExp.expense_id).supporting_doc, sampleBill);
        assert.equal(finAfter.charts.dailySpend.find((d) => d.date === '2026-12-07').amount, 6500);
        assert.ok(finAfter.charts.monthlySpend.some((m) => m.month === '2026-12' && m.amount === 6500));

        const finPdf = await fetch(`${baseUrl}/api/operations/reports/export/financials?format=pdf`, { headers: { 'Authorization': `Bearer ${superAdminToken}` } });
        assert.equal(finPdf.status, 200);
        assert.equal(Buffer.from(await finPdf.arrayBuffer()).subarray(0, 4).toString(), '%PDF');

        const ov = await (await fetch(`${baseUrl}/api/operations/overview`, { headers: { 'Authorization': `Bearer ${superAdminToken}` } })).json();
        assert.equal(ov.kpis.registration.totalTeams, 1);
        assert.equal(ov.kpis.sponsorship.confirmedSponsors, 1);
        assert.equal(ov.kpis.organizing.completedTotal, 1);

        const csvRes = await fetch(`${baseUrl}/api/operations/reports/export/sponsors?format=csv`, { headers: { 'Authorization': `Bearer ${superAdminToken}` } });
        assert.equal(csvRes.status, 200);
        assert.ok((await csvRes.text()).includes('CyberShield Corp'));

        const pdfRes = await fetch(`${baseUrl}/api/operations/reports/export/overview?format=pdf`, { headers: { 'Authorization': `Bearer ${superAdminToken}` } });
        assert.equal(pdfRes.status, 200);
        assert.equal(Buffer.from(await pdfRes.arrayBuffer()).subarray(0, 4).toString(), '%PDF');
    });
});
