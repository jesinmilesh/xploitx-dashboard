'use strict';

window.OpsApp = window.OpsApp || {};
window.OpsApp.modules = window.OpsApp.modules || {};

(function () {
    const { api, esc, fmtNum, fmtInr, dateQuery, charts, hasPerm, downloadFile, state } = window.OpsApp;

    function kpiCard({ title, val, sub = '', icon = 'fa-chart-simple', color = '#f8fafc', target = null, spark = null }) {
        return `<div class="kpi-card ${target ? 'clickable' : ''}" ${target ? `onclick="window.OpsApp.navigate('${target}')"` : ''}>
            <div class="kpi-top"><span>${esc(title)}</span><i class="fas ${icon}" style="color:${color};"></i></div>
            <div class="kpi-val" style="color:${color};">${val}</div>
            <div class="kpi-sub"><span>${sub}</span>${spark || ''}</div>
        </div>`;
    }

    function renderCollegeBreakdownPanel(cb) {
        const internal = (cb && cb.internal) || { college: 'Prathyusha Engineering College', teams: 0, members: 0 };
        const external = (cb && cb.external) || { totalColleges: 0, totalTeams: 0, totalMembers: 0, colleges: [] };
        const extRows = external.colleges || [];
        return `
            <div class="section-hdr">
                <h3>College Participation (Internal vs External)</h3>
                <span class="badge cyan">${fmtNum(1 + extRows.length)} Colleges</span>
            </div>
            <div class="kpi-grid">
                ${kpiCard({ title: 'Internal — Prathyusha (PEC)', val: `${fmtNum(internal.teams)} Teams • ${fmtNum(internal.members)} Members`, sub: 'Prathyusha Engineering College', icon: 'fa-building-columns', color: '#00e676', target: 'registrations' })}
                ${kpiCard({ title: 'External Colleges', val: `${fmtNum(external.totalTeams)} Teams • ${fmtNum(external.totalMembers)} Members`, sub: `${fmtNum(external.totalColleges)} external institutions`, icon: 'fa-university', color: '#38bdf8', target: 'registrations' })}
            </div>
            <div class="panel">
                <div class="section-hdr">
                    <h3>External College-wise Teams &amp; Members (${fmtNum(extRows.length)})</h3>
                    <span class="badge slate">Internal PEC: ${fmtNum(internal.teams)} Teams / ${fmtNum(internal.members)} Members</span>
                </div>
                <div class="table-wrap"><table class="data-table"><thead><tr><th>#</th><th>External College Name</th><th>Teams</th><th>Members</th></tr></thead><tbody>
                    ${extRows.map((c, idx) => `<tr>
                        <td style="font-family:var(--font-mono);color:#64748b;">${idx + 1}</td>
                        <td><strong>${esc(c.college)}</strong></td>
                        <td style="font-family:var(--font-mono);font-weight:700;">${fmtNum(c.teams)}</td>
                        <td style="font-family:var(--font-mono);font-weight:700;color:#00e676;">${fmtNum(c.members)}</td>
                    </tr>`).join('') || '<tr><td colspan="4" style="text-align:center;color:#64748b;">No external college registrations yet.</td></tr>'}
                </tbody></table></div>
            </div>
        `;
    }

    function sponsorBadge(st) {
        const cls = ['Confirmed', 'Amount Received'].includes(st) ? 'green'
            : ['Interested', 'Negotiation'].includes(st) ? 'cyan'
            : ['Follow-up Required', 'Proposal Sent'].includes(st) ? 'amber'
            : ['Rejected', 'Not Interested'].includes(st) ? 'rose' : 'slate';
        return `<span class="badge ${cls}">${esc(st)}</span>`;
    }

    // ==========================================
    // 1. OVERVIEW
    // ==========================================
    window.OpsApp.modules.overview = async function (root) {
        const data = await api(`/overview?${dateQuery().toString()}`);
        const { registration: reg, sponsorship: spon, organizing: org, preparation: prep } = data.kpis;
        const series = data.charts.registrationDaily || [];
        const sparkTeams = charts.sparkline(series.map((d) => d.teams), '#00e676');
        const sparkParts = charts.sparkline(series.map((d) => d.participants), '#38bdf8');

        root.innerHTML = `
            <div class="section-hdr"><h3>Event Registration Pulse</h3><span class="badge cyan">TZ: ${esc(data.timezone)}</span></div>
            <div class="kpi-grid">
                ${kpiCard({ title: 'Total Teams', val: fmtNum(reg.totalTeams), sub: `Nat: ${reg.nationalTeams} • Intl: ${reg.internationalRegistrations}`, icon: 'fa-users-rectangle', color: '#00e676', target: 'registrations', spark: sparkTeams })}
                ${kpiCard({ title: 'Total Participants', val: fmtNum(reg.totalParticipants), sub: `Week: +${fmtNum(reg.participantsThisWeek)}`, icon: 'fa-user-group', color: '#38bdf8', target: 'registrations', spark: sparkParts })}
                ${kpiCard({ title: 'Teams Today', val: fmtNum(reg.teamsToday), sub: reg.teamsPctChange !== null ? `${reg.teamsPctChange >= 0 ? '+' : ''}${reg.teamsPctChange}% vs yesterday` : 'No prior baseline', icon: 'fa-calendar-plus', color: '#00e676', target: 'registrations' })}
                ${kpiCard({ title: 'Participants Today', val: fmtNum(reg.participantsToday), sub: `Approved: ${reg.approvedRegistrations} • Pending: ${reg.pendingRegistrations}`, icon: 'fa-user-check', color: '#38bdf8', target: 'registrations' })}
            </div>

            <div class="section-hdr"><h3>Sponsorship &amp; Organizing</h3></div>
            <div class="kpi-grid">
                ${kpiCard({ title: 'Unique Sponsors', val: fmtNum(spon.totalSponsorsInDb), sub: `Contacted today: ${spon.contactedToday} (${spon.activitiesToday} acts)`, icon: 'fa-building', color: '#818cf8', target: 'sponsors' })}
                ${kpiCard({ title: 'Confirmed Sponsors', val: fmtNum(spon.confirmedSponsors), sub: `Interested: ${spon.interestedSponsors} • Neg: ${spon.negotiationSponsors}`, icon: 'fa-handshake', color: '#00e676', target: 'sponsors' })}
                ${kpiCard({ title: 'Organizing Tasks', val: `${org.completedTotal}/${org.totalTasks}`, sub: `${org.completionPct}% done • ${org.overdueTasks} overdue`, icon: 'fa-list-check', color: org.overdueTasks > 0 ? '#f43f5e' : '#00e676', target: 'tasks' })}
            </div>

            <div class="grid-2">
                <div class="panel"><div class="section-hdr"><h3>Daily Team Registrations</h3></div>${charts.lineChart(series, { valueKey: 'teams', labelKey: 'date', color: '#00e676', area: false })}</div>
                <div class="panel"><div class="section-hdr"><h3>Daily Participant Registrations</h3></div>${charts.lineChart(series, { valueKey: 'participants', labelKey: 'date', color: '#38bdf8', area: true })}</div>
                <div class="panel"><div class="section-hdr"><h3>National vs International</h3></div>${charts.donutChart([
                    { label: 'National Participants', value: data.charts.nationalVsInternational.nationalParticipants, color: '#00e676' },
                    { label: 'International Participants', value: data.charts.nationalVsInternational.internationalParticipants, color: '#38bdf8' }
                ])}</div>
                <div class="panel"><div class="section-hdr"><h3>Registration Verification Status</h3></div>${charts.donutChart(data.charts.registrationStatus.map((s) => ({ label: s.label, value: s.count })))}</div>
                <div class="panel"><div class="section-hdr"><h3>Sponsorship Pipeline Funnel</h3></div>${charts.horizontalBars(data.charts.sponsorshipFunnel, { labelKey: 'stage', valueKey: 'count', color: '#818cf8' })}</div>
                <div class="panel"><div class="section-hdr"><h3>Domain Task Performance (%)</h3></div>${charts.horizontalBars((data.charts.departmentPerformance || []).slice(0, 8), { labelKey: 'department', valueKey: 'completionRate', maxOverride: 100, color: '#00e676' })}</div>
                <div class="panel"><div class="section-hdr"><h3>Daily Operational Activity (Tasks &amp; Reports)</h3></div>${charts.barChart(data.charts.taskDailyTrend, { valueKey: 'completed', labelKey: 'date', color: '#818cf8' })}</div>
            </div>

            ${renderCollegeBreakdownPanel(data.collegeBreakdown)}
        `;
    };

    // ==========================================
    // 2. REGISTRATION ANALYTICS
    // ==========================================
    window.OpsApp.modules.registrations = async function (root) {
        const qp = dateQuery();
        qp.set('page', state.regPage);
        qp.set('limit', 15);
        qp.set('scope', state.regScope);
        qp.set('verificationStatus', state.regStatus);
        if (state.regSearch) qp.set('search', state.regSearch);
        const data = await api(`/analytics/registrations?${qp.toString()}`);
        const s = data.summary;

        root.innerHTML = `
            <div class="kpi-grid">
                ${kpiCard({ title: 'Total Teams', val: fmtNum(s.total.teams), sub: `Today: +${s.today.teams} • Week: +${s.thisWeek.teams}`, icon: 'fa-users-rectangle', color: '#00e676' })}
                ${kpiCard({ title: 'Total Participants', val: fmtNum(s.total.participants), sub: `Today: +${s.today.participants} • Month: +${s.thisMonth.participants}`, icon: 'fa-user-group', color: '#38bdf8' })}
                ${kpiCard({ title: 'National Teams', val: fmtNum(s.national.totalTeams), sub: `${fmtNum(s.national.totalParticipants)} participants`, icon: 'fa-flag', color: '#00e676' })}
                ${kpiCard({ title: 'International', val: fmtNum(s.international.totalRegistrations), sub: `${fmtNum(s.international.totalParticipants)} participants`, icon: 'fa-globe', color: '#818cf8' })}
                ${kpiCard({ title: 'Verification Split', val: `${s.approvedRegistrations} / ${s.pendingRegistrations}`, sub: `Approved / Pending (${s.rejectedRegistrations} rejected)`, icon: 'fa-shield-check', color: '#f59e0b' })}
            </div>

            <div class="grid-2">
                <div class="panel"><h3>Daily Team Trend</h3>${charts.lineChart(data.charts.dailySeries, { valueKey: 'teams', labelKey: 'date', color: '#00e676' })}</div>
                <div class="panel"><h3>Cumulative Participant Growth</h3>${charts.lineChart(data.charts.dailySeries, { valueKey: 'cumulativeParticipants', labelKey: 'date', color: '#38bdf8' })}</div>
                <div class="panel"><h3>Weekly Comparison (Teams)</h3>${charts.barChart(data.charts.weeklyTrend, { valueKey: 'teams', labelKey: 'label', color: '#818cf8' })}</div>
                <div class="panel"><h3>Team Size Distribution</h3>${charts.donutChart(data.charts.teamSizeDistribution.map((x) => ({ label: x.label, value: x.count })))}</div>
            </div>

            ${renderCollegeBreakdownPanel(data.collegeBreakdown)}

            <div class="panel">
                <div class="section-hdr">
                    <h3>Registration Records (${fmtNum(data.table.pagination.total)})</h3>
                    <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
                        <input id="reg-search" class="input-ctrl" value="${esc(state.regSearch)}" placeholder="Search team, leader..." onkeydown="if(event.key==='Enter'){window.OpsApp.state.regSearch=this.value;window.OpsApp.state.regPage=1;window.OpsApp.reload();}">
                        <select class="select-ctrl" onchange="window.OpsApp.state.regScope=this.value;window.OpsApp.state.regPage=1;window.OpsApp.reload();">
                            <option value="ALL" ${state.regScope === 'ALL' ? 'selected' : ''}>All Scopes</option>
                            <option value="National" ${state.regScope === 'National' ? 'selected' : ''}>National</option>
                            <option value="International" ${state.regScope === 'International' ? 'selected' : ''}>International</option>
                        </select>
                        <select class="select-ctrl" onchange="window.OpsApp.state.regStatus=this.value;window.OpsApp.state.regPage=1;window.OpsApp.reload();">
                            <option value="ALL" ${state.regStatus === 'ALL' ? 'selected' : ''}>All Statuses</option>
                            <option value="Approved" ${state.regStatus === 'Approved' ? 'selected' : ''}>Approved</option>
                            <option value="Pending" ${state.regStatus === 'Pending' ? 'selected' : ''}>Pending</option>
                            <option value="Rejected" ${state.regStatus === 'Rejected' ? 'selected' : ''}>Rejected</option>
                        </select>
                        ${hasPerm('ops:export') ? `<button type="button" class="btn-primary sm" onclick="window.OpsApp.downloadFile('/api/operations/reports/export/registrations','xploitx-registrations.csv')"><i class="fas fa-download"></i> CSV</button>` : ''}
                    </div>
                </div>
                <div class="table-wrap"><table class="data-table"><thead><tr><th>ID</th><th>Team / Entity</th><th>Leader</th><th>College</th><th>Size</th><th>Scope</th><th>Country</th><th>Date (IST)</th><th>Payment</th><th>Status</th></tr></thead><tbody>
                    ${data.table.rows.map((r) => `<tr>
                        <td style="font-family:var(--font-mono);font-weight:700;">${esc(r.registration_id)}</td>
                        <td><strong>${esc(r.team_name)}</strong></td>
                        <td>${esc(r.leader_name)}</td>
                        <td>${esc(r.college || (r.members && r.members[0] && r.members[0].college) || '-')}</td>
                        <td style="font-family:var(--font-mono);">${r.member_count}</td>
                        <td><span class="badge ${r.scope === 'National' ? 'green' : 'cyan'}">${esc(r.scope)}</span></td>
                        <td>${esc(r.country)}</td>
                        <td style="font-family:var(--font-mono);">${esc(r.registration_date)}</td>
                        <td>${esc(r.payment_status)}${r.transaction_id ? `<div style="font-size:0.7rem;color:#64748b;font-family:var(--font-mono);">UTR: ${esc(r.transaction_id)}</div>` : ''}</td>
                        <td><span class="badge ${r.verification_status === 'Approved' ? 'green' : r.verification_status === 'Rejected' ? 'rose' : 'amber'}">${esc(r.verification_status)}</span></td>
                    </tr>`).join('') || '<tr><td colspan="10" style="text-align:center;color:#64748b;">No records found.</td></tr>'}
                </tbody></table></div>
                <div style="display:flex;justify-content:space-between;align-items:center;font-size:0.76rem;color:#94a3b8;">
                    <span>Page ${data.table.pagination.page} of ${data.table.pagination.totalPages}</span>
                    <div style="display:flex;gap:0.4rem;">
                        <button class="btn-ghost sm" onclick="window.OpsApp.state.regPage=Math.max(1,${data.table.pagination.page - 1});window.OpsApp.reload();" ${data.table.pagination.page <= 1 ? 'disabled' : ''}>Prev</button>
                        <button class="btn-ghost sm" onclick="window.OpsApp.state.regPage=Math.min(${data.table.pagination.totalPages},${data.table.pagination.page + 1});window.OpsApp.reload();" ${data.table.pagination.page >= data.table.pagination.totalPages ? 'disabled' : ''}>Next</button>
                    </div>
                </div>
            </div>
        `;
    };

    // ==========================================
    // 3. TEAM MANAGEMENT
    // ==========================================
    window.OpsApp.modules.teams = async function (root) {
        const data = await api(`/analytics/registrations?limit=50`);
        const teams = data.table.rows.filter((r) => r.record_type === 'TEAM');
        root.innerHTML = `
            <div class="panel">
                <div class="section-hdr"><h3>Registered Teams Roster (${teams.length})</h3></div>
                <div class="table-wrap"><table class="data-table"><thead><tr><th>Team ID</th><th>Team Name</th><th>Leader</th><th>College</th><th>Members</th><th>Scope</th><th>Payment</th><th>Status</th><th>Inspect</th></tr></thead><tbody>
                    ${teams.map((t) => `<tr>
                        <td style="font-family:var(--font-mono);font-weight:700;">${esc(t.team_id)}</td>
                        <td><strong>${esc(t.team_name)}</strong></td>
                        <td>${esc(t.leader_name)}<div style="font-size:0.7rem;color:#64748b;">${esc(t.leader_email)}</div></td>
                        <td>${esc(t.college || (t.members && t.members[0] && t.members[0].college) || '-')}</td>
                        <td style="font-family:var(--font-mono);">${t.member_count}</td>
                        <td><span class="badge ${t.scope === 'National' ? 'green' : 'cyan'}">${esc(t.scope)}</span></td>
                        <td>${esc(t.payment_status)}${t.transaction_id ? `<div style="font-size:0.7rem;color:#64748b;font-family:var(--font-mono);">UTR: ${esc(t.transaction_id)}</div>` : ''}</td>
                        <td><span class="badge ${t.verification_status === 'Approved' ? 'green' : 'amber'}">${esc(t.verification_status)}</span></td>
                        <td><button class="btn-ghost sm" onclick="window.OpsApp.inspectTeam('${esc(t.team_id)}')">View Roster</button></td>
                    </tr>`).join('') || '<tr><td colspan="9" style="text-align:center;color:#64748b;">No team registrations yet.</td></tr>'}
                </tbody></table></div>
            </div>
        `;
    };

    window.OpsApp.inspectTeam = async function (teamId) {
        const { team } = await api(`/teams/${teamId}`);
        window.OpsApp.openModal(`Team ${team.team_name} (${team.team_id})`, `
            <div style="font-size:0.8rem;color:#94a3b8;">Scope: <strong>${esc(team.scope)}</strong> • Status: <strong>${esc(team.verification_status)}</strong></div>
            <div class="table-wrap"><table class="data-table"><thead><tr><th>Name</th><th>Role</th><th>Email</th><th>College</th><th>Attendance</th></tr></thead><tbody>
                ${(team.members || []).map((m) => `<tr><td>${esc(m.name)}</td><td><span class="badge cyan">${esc(m.role)}</span></td><td>${esc(m.email)}</td><td>${esc(m.college || '-')}</td><td>${esc(m.attendance_status || 'ABSENT')}</td></tr>`).join('')}
            </tbody></table></div>
        `);
    };

    // ==========================================
    // 4. SPONSORSHIP INTELLIGENCE & CRM
    // ==========================================
    window.OpsApp.modules.sponsors = async function (root) {
        const qp = dateQuery();
        const sqp = new URLSearchParams({ page: state.sponsorPage, limit: 20, status: state.sponsorStatus });
        if (state.sponsorSearch) sqp.set('search', state.sponsorSearch);
        const [analytics, list] = await Promise.all([api(`/analytics/sponsorships?${qp.toString()}`), api(`/sponsors?${sqp.toString()}`)]);
        const k = analytics.kpis;

        root.innerHTML = `
            <div class="kpi-grid">
                ${kpiCard({ title: 'Unique Sponsors', val: fmtNum(k.totalSponsorsInDb), sub: `Contacted today: ${k.contactedToday}`, icon: 'fa-building', color: '#818cf8' })}
                ${kpiCard({ title: 'Activities Today', val: fmtNum(k.activitiesToday), sub: `Total interactions: ${k.totalOutreachActivities}`, icon: 'fa-phone-volume', color: '#38bdf8' })}
                ${kpiCard({ title: 'Interested / Neg', val: `${k.interestedSponsors} / ${k.negotiationSponsors}`, sub: `Proposals sent: ${k.proposalsSent}`, icon: 'fa-fire', color: '#f59e0b' })}
                ${kpiCard({ title: 'Confirmed / Paid', val: `${k.confirmedSponsors} / ${k.paidSponsors}`, sub: `Follow-ups due: ${k.followUpsDueTodayCount} (${k.overdueFollowUpsCount} overdue)`, icon: 'fa-handshake', color: '#00e676' })}
                ${kpiCard({ title: 'Amount Received', val: fmtInr(k.receivedAmount), sub: `Committed: ${fmtInr(k.committedAmount)}`, icon: 'fa-indian-rupee-sign', color: '#00e676' })}
            </div>

            <div class="grid-2">
                <div class="panel"><h3>Daily Sponsor Outreach (Unique)</h3>${charts.lineChart(analytics.charts.dailyOutreach, { valueKey: 'sponsorsContacted', labelKey: 'date', color: '#818cf8' })}</div>
                <div class="panel"><h3>Sponsorship Conversion Funnel</h3>${charts.horizontalBars(analytics.charts.funnel, { labelKey: 'stage', valueKey: 'count', color: '#00e676' })}</div>
                <div class="panel"><h3>Industry Distribution</h3>${charts.donutChart(analytics.charts.industryDistribution.map((i) => ({ label: i.label, value: i.count })))}</div>
                <div class="panel"><h3>Outreach by Organizer</h3>${charts.horizontalBars(analytics.charts.outreachByOrganizer, { labelKey: 'label', valueKey: 'count', color: '#38bdf8' })}</div>
            </div>

            <div class="panel">
                <div class="section-hdr">
                    <h3>Sponsor CRM (${fmtNum(list.pagination.total)})</h3>
                    <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
                        <input class="input-ctrl" value="${esc(state.sponsorSearch)}" placeholder="Search company, contact..." onkeydown="if(event.key==='Enter'){window.OpsApp.state.sponsorSearch=this.value;window.OpsApp.reload();}">
                        <select class="select-ctrl" onchange="window.OpsApp.state.sponsorStatus=this.value;window.OpsApp.reload();">
                            <option value="ALL">All Statuses</option>
                            ${['Not Contacted','Contacted','Proposal Sent','Follow-up Required','Interested','Negotiation','Confirmed','Amount Received','Rejected','Not Interested','No Response','On Hold'].map((st) => `<option value="${esc(st)}" ${state.sponsorStatus === st ? 'selected' : ''}>${esc(st)}</option>`).join('')}
                        </select>
                        ${hasPerm('ops:export') ? `<button class="btn-ghost sm" onclick="window.OpsApp.downloadFile('/api/operations/reports/export/sponsors','xploitx-sponsors.csv')"><i class="fas fa-download"></i> CSV</button>` : ''}
                        ${hasPerm('ops:sponsors:write') ? `<button class="btn-primary sm" onclick="window.OpsApp.openSponsorModal()"><i class="fas fa-plus"></i> Add Sponsor</button>` : ''}
                    </div>
                </div>
                <div class="table-wrap"><table class="data-table"><thead><tr><th>ID</th><th>Company</th><th>Contact</th><th>Sponsor Type</th><th>Confirmed Date</th><th>Received</th><th>Status</th><th>Actions</th></tr></thead><tbody>
                    ${list.rows.map((s) => `<tr>
                        <td style="font-family:var(--font-mono);font-weight:700;">${esc(s.sponsor_id)}</td>
                        <td><strong>${esc(s.company_name)}</strong><div style="font-size:0.7rem;color:#64748b;">${esc(s.industry || s.location || '')}</div></td>
                        <td>${esc(s.contact_person)}<div style="font-size:0.7rem;color:#64748b;">${esc(s.email || s.phone || '')}</div></td>
                        <td><span class="badge cyan">${esc(s.sponsorship_category || 'Monetary')}</span>${s.notes ? `<div style="font-size:0.7rem;color:#64748b;">${esc(s.notes)}</div>` : ''}</td>
                        <td style="font-family:var(--font-mono);">${esc(s.confirmed_at || '—')}</td>
                        <td style="font-family:var(--font-mono);font-weight:700;color:#00e676;">${fmtInr(s.received_amount)}</td>
                        <td>${sponsorBadge(s.status)}</td>
                        <td style="white-space:nowrap;">
                            ${hasPerm('ops:sponsors:write') ? `<button class="btn-ghost sm" onclick="window.OpsApp.openSponsorActivityModal('${esc(s.sponsor_id)}')">Activity (${s.activity_count})</button> <button class="btn-ghost sm" onclick="window.OpsApp.openSponsorModal('${esc(s.sponsor_id)}')">Edit</button>` : `<button class="btn-ghost sm" onclick="window.OpsApp.openSponsorActivityModal('${esc(s.sponsor_id)}')">View</button>`}
                        </td>
                    </tr>`).join('') || '<tr><td colspan="8" style="text-align:center;color:#64748b;">No sponsors recorded yet.</td></tr>'}
                </tbody></table></div>
            </div>
        `;
    };

    window.OpsApp.openSponsorModal = async function (sponsorId = null) {
        let s = {};
        if (sponsorId) s = (await api(`/sponsors/${sponsorId}`)).sponsor || {};
        const statuses = ['Not Contacted','Contacted','Proposal Sent','Follow-up Required','Interested','Negotiation','Confirmed','Amount Received','Rejected','Not Interested','No Response','On Hold'];
        const categories = ['Monetary','Certificate','In-Kind / Swag','Monetary & Certificate','General'];
        const curCat = s.sponsorship_category || 'Monetary';
        window.OpsApp.openModal(sponsorId ? `Edit Sponsor (${sponsorId})` : 'Add Sponsor', `
            <form onsubmit="window.OpsApp.saveSponsor(event, '${esc(sponsorId || '')}')" class="auth-form">
                <div class="form-grid">
                    <div class="field"><label>Company Name *</label><input name="company_name" required value="${esc(s.company_name || '')}"></div>
                    <div class="field"><label>Contact Person *</label><input name="contact_person" required value="${esc(s.contact_person || '')}"></div>
                    <div class="field"><label>Sponsor Type (Amount / Certificate)</label><select name="sponsorship_category">${categories.map((c) => `<option value="${esc(c)}" ${curCat === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div>
                    <div class="field"><label>Status</label><select name="status">${statuses.map((st) => `<option value="${esc(st)}" ${s.status === st ? 'selected' : ''}>${esc(st)}</option>`).join('')}</select></div>
                    <div class="field"><label>Amount Received (INR)</label><input name="received_amount" type="number" min="0" value="${s.received_amount || 0}"></div>
                    <div class="field"><label>Committed Amount (INR)</label><input name="committed_amount" type="number" min="0" value="${s.committed_amount || 0}"></div>
                    <div class="field"><label>Confirmed Date</label><input name="confirmed_at" type="date" value="${esc(s.confirmed_at || '')}"></div>
                    <div class="field"><label>Email</label><input name="email" type="email" value="${esc(s.email || '')}"></div>
                    <div class="field"><label>Phone</label><input name="phone" value="${esc(s.phone || '')}"></div>
                    <div class="field"><label>Industry</label><input name="industry" value="${esc(s.industry || '')}"></div>
                    <div class="field"><label>Assigned Organizer</label><input name="assigned_organizer" value="${esc(s.assigned_organizer || '')}"></div>
                </div>
                <div class="field"><label>Certificate / Sponsorship Details &amp; Notes</label><textarea name="notes" rows="2" placeholder="e.g. Sponsored 200 Certificates + Swags / Amount details">${esc(s.notes || '')}</textarea></div>
                <button type="submit" class="btn-primary">Save Sponsor</button>
            </form>
        `);
    };

    window.OpsApp.saveSponsor = async function (e, sponsorId) {
        e.preventDefault();
        const payload = Object.fromEntries(new FormData(e.target).entries());
        try {
            if (sponsorId) await api(`/sponsors/${sponsorId}`, { method: 'PATCH', body: payload });
            else await api('/sponsors', { method: 'POST', body: payload });
            window.OpsApp.closeModal();
            window.OpsApp.reload();
        } catch (err) { alert(err.message); }
    };

    window.OpsApp.openSponsorActivityModal = async function (sponsorId) {
        const { sponsor: s } = await api(`/sponsors/${sponsorId}`);
        const types = ['Initial Email','Phone Call','WhatsApp Contact','Meeting','Proposal Sent','Follow-up','Negotiation','Confirmation','Payment Received','Other Communication'];
        const statuses = ['Not Contacted','Contacted','Proposal Sent','Follow-up Required','Interested','Negotiation','Confirmed','Amount Received','Rejected','Not Interested','No Response','On Hold'];
        window.OpsApp.openModal(`Sponsor Timeline: ${s.company_name}`, `
            ${hasPerm('ops:sponsors:write') ? `<form onsubmit="window.OpsApp.saveSponsorActivity(event, '${esc(sponsorId)}')" class="auth-form" style="border-bottom:1px solid var(--border-subtle);padding-bottom:0.85rem;">
                <div class="form-grid">
                    <div class="field"><label>Activity Type</label><select name="activity_type">${types.map((t) => `<option value="${esc(t)}">${esc(t)}</option>`).join('')}</select></div>
                    <div class="field"><label>New Status</label><select name="status_after">${statuses.map((st) => `<option value="${esc(st)}" ${s.status === st ? 'selected' : ''}>${esc(st)}</option>`).join('')}</select></div>
                    <div class="field"><label>Next Follow-up</label><input name="next_follow_up_at" type="date"></div>
                    <div class="field"><label>Outcome</label><input name="outcome" placeholder="e.g. Requested deck"></div>
                </div>
                <div class="field"><label>Notes</label><textarea name="notes" rows="2"></textarea></div>
                <button type="submit" class="btn-primary sm">Log Interaction</button>
            </form>` : ''}
            <div style="display:flex;flex-direction:column;gap:0.5rem;max-height:240px;overflow-y:auto;">
                ${(s.activities || []).map((a) => `<div class="kanban-card"><div style="display:flex;justify-content:space-between;"><strong>${esc(a.activity_type)}</strong><span style="font-family:var(--font-mono);color:#94a3b8;">${esc(String(a.activity_date).slice(0, 10))}</span></div><div style="color:#cbd5e1;">${esc(a.notes || a.outcome || '')}</div><div style="font-size:0.7rem;color:#64748b;">By ${esc(a.performed_by)}</div></div>`).join('') || '<div style="color:#64748b;font-size:0.8rem;">No interactions logged yet.</div>'}
            </div>
        `);
    };

    window.OpsApp.saveSponsorActivity = async function (e, sponsorId) {
        e.preventDefault();
        const payload = Object.fromEntries(new FormData(e.target).entries());
        try {
            await api(`/sponsors/${sponsorId}/activities`, { method: 'POST', body: payload });
            window.OpsApp.closeModal();
            window.OpsApp.reload();
        } catch (err) { alert(err.message); }
    };

    // ==========================================
    // 5. ORGANIZER MANAGEMENT
    // ==========================================
    window.OpsApp.modules.organizers = async function (root) {
        const [orgData, analytics, deptData] = await Promise.all([api('/organizers'), api('/analytics/organizers'), api('/departments')]);
        const k = analytics.kpis;
        window.OpsApp._depts = deptData.departments || [];
        window.OpsApp._orgs = orgData.members || [];

        root.innerHTML = `
            <div class="kpi-grid">
                ${kpiCard({ title: 'Total Organizers', val: fmtNum(k.totalOrganizers), sub: `Active: ${k.activeOrganizers}`, icon: 'fa-users', color: '#00e676' })}
                ${kpiCard({ title: 'Domains', val: fmtNum(window.OpsApp._depts.length), sub: 'Configurable domains', icon: 'fa-sitemap', color: '#38bdf8' })}
                ${kpiCard({ title: 'Assigned Tasks', val: fmtNum(k.totalTasks), sub: `Completed: ${k.completedTotal} (${k.completionPct}%)`, icon: 'fa-list-check', color: '#818cf8' })}
                ${kpiCard({ title: 'Daily Reports Today', val: fmtNum(k.reportsToday), sub: `Pending: ${k.reportsPendingToday}`, icon: 'fa-file-lines', color: '#f59e0b' })}
            </div>

            <div class="grid-2">
                <div class="panel"><h3>Domain Task Completion (%)</h3>${charts.horizontalBars(analytics.departmentBreakdown, { labelKey: 'department', valueKey: 'completionRate', maxOverride: 100, color: '#00e676' })}</div>
                <div class="panel"><h3>Daily Work Submission Trend</h3>${charts.barChart(analytics.charts.dailyTrend, { valueKey: 'reportsSubmitted', labelKey: 'date', color: '#38bdf8' })}</div>
            </div>

            <div class="panel">
                <div class="section-hdr">
                    <h3>Organizing Team Directory</h3>
                    <div style="display:flex;gap:0.5rem;">
                        ${hasPerm('ops:organizers:manage') ? `<button class="btn-primary sm" onclick="window.OpsApp.openOrganizerModal()"><i class="fas fa-plus"></i> Add Organizer</button>` : ''}
                    </div>
                </div>
                <div class="table-wrap"><table class="data-table"><thead><tr><th>ID</th><th>Name</th><th>Domain</th><th>Designation</th><th>Assigned</th><th>Completed</th><th>Pending</th><th>Overdue</th><th>Status</th></tr></thead><tbody>
                    ${analytics.memberActivity.map((m) => `<tr>
                        <td style="font-family:var(--font-mono);font-weight:700;">${esc(m.member_id)}</td>
                        <td><strong>${esc(m.full_name)}</strong></td>
                        <td>${esc(m.department)}</td>
                        <td>${esc(m.designation)}</td>
                        <td style="font-family:var(--font-mono);">${m.assignedTasks}</td>
                        <td style="font-family:var(--font-mono);color:#00e676;">${m.completedTasks}</td>
                        <td style="font-family:var(--font-mono);">${m.pendingTasks}</td>
                        <td style="font-family:var(--font-mono);color:${m.overdueTasks > 0 ? '#f43f5e' : '#94a3b8'};">${m.overdueTasks}</td>
                        <td><span class="badge ${m.is_active ? 'green' : 'slate'}">${m.is_active ? 'Active' : 'Inactive'}</span></td>
                    </tr>`).join('') || '<tr><td colspan="9" style="text-align:center;color:#64748b;">No organizers added yet.</td></tr>'}
                </tbody></table></div>
            </div>
        `;
    };

    window.OpsApp.openOrganizerModal = function () {
        const depts = window.OpsApp._depts || [];
        window.OpsApp.openModal('Add Organizing Team Member', `
            <form onsubmit="window.OpsApp.saveOrganizer(event)" class="auth-form">
                <div class="field"><label>Full Name *</label><input name="full_name" required></div>
                <div class="form-grid">
                    <div class="field"><label>Domain *</label><select name="department">${depts.map((d) => `<option value="${esc(d.name)}">${esc(d.name)}</option>`).join('')}</select></div>
                    <div class="field"><label>Designation</label><input name="designation" value="Coordinator"></div>
                </div>
                <button type="submit" class="btn-primary">Save Organizer</button>
            </form>
        `);
    };

    window.OpsApp.saveOrganizer = async function (e) {
        e.preventDefault();
        try {
            await api('/organizers', { method: 'POST', body: Object.fromEntries(new FormData(e.target).entries()) });
            window.OpsApp.closeModal();
            window.OpsApp.reload();
        } catch (err) { alert(err.message); }
    };
})();
