'use strict';

window.OpsApp = window.OpsApp || {};
window.OpsApp.modules = window.OpsApp.modules || {};

(function () {
    const { api, esc, fmtNum, fmtInr, dateQuery, charts, hasPerm, state, todayIst } = window.OpsApp;

    // ==========================================
    // 6. TASK MANAGEMENT (LIST / KANBAN / CALENDAR)
    // ==========================================
    window.OpsApp.modules.tasks = async function (root) {
        const qp = new URLSearchParams({ limit: 100, department: state.taskDept, status: state.taskStatus });
        if (state.taskSearch) qp.set('search', state.taskSearch);
        const [analytics, list, depts, orgs] = await Promise.all([
            api(`/analytics/tasks?${dateQuery().toString()}`),
            api(`/tasks?${qp.toString()}`),
            api('/departments'),
            api('/organizers')
        ]);
        window.OpsApp._depts = depts.departments || [];
        window.OpsApp._orgs = orgs.members || [];
        window.OpsApp._tasks = list.rows || [];
        const k = analytics.kpis;

        let filtered = list.rows;
        if (state.taskView === 'my' && state.user) {
            const myOrg = (orgs.members || []).find((m) => m.admin_username && m.admin_username.toLowerCase() === state.user.toLowerCase());
            filtered = myOrg ? filtered.filter((t) => t.assigned_to === myOrg.member_id) : [];
        }

        const kanbanCols = ['Not Started', 'Assigned', 'In Progress', 'Under Review', 'Completed', 'Blocked'];

        root.innerHTML = `
            <div class="kpi-grid">
                <div class="kpi-card"><div class="kpi-top">Total Tasks</div><div class="kpi-val">${fmtNum(k.totalTasks)}</div><div class="kpi-sub">Completion: ${k.completionPct}%</div></div>
                <div class="kpi-card"><div class="kpi-top">Completed Today</div><div class="kpi-val" style="color:#00e676;">${fmtNum(k.completedToday)}</div><div class="kpi-sub">This week: ${k.completedThisWeek}</div></div>
                <div class="kpi-card"><div class="kpi-top">In Progress</div><div class="kpi-val" style="color:#38bdf8;">${fmtNum(k.inProgress)}</div><div class="kpi-sub">Pending: ${k.pendingTasks}</div></div>
                <div class="kpi-card"><div class="kpi-top">Overdue / Blocked</div><div class="kpi-val" style="color:#f43f5e;">${k.overdueTasks} / ${k.blockedTasks}</div><div class="kpi-sub">Requires attention</div></div>
            </div>

            <div class="grid-2">
                <div class="panel"><h3>Task Status Distribution</h3>${charts.donutChart(analytics.charts.statusDist.map((s) => ({ label: s.label, value: s.count })))}</div>
                <div class="panel"><h3>Task Completion Over Time</h3>${charts.lineChart(analytics.charts.dailyTrend, { valueKey: 'completed', labelKey: 'date', color: '#00e676' })}</div>
            </div>

            <div class="panel">
                <div class="section-hdr">
                    <div style="display:flex;gap:0.4rem;flex-wrap:wrap;">
                        ${[['list', 'List'], ['kanban', 'Kanban'], ['calendar', 'Calendar'], ['my', 'My Tasks']].map(([id, lbl]) => `
                            <button class="btn-ghost sm ${state.taskView === id ? 'active' : ''}" onclick="window.OpsApp.state.taskView='${id}';window.OpsApp.reload();">${lbl}</button>
                        `).join('')}
                    </div>
                    <div style="display:flex;gap:0.4rem;flex-wrap:wrap;">
                        <select class="select-ctrl" onchange="window.OpsApp.state.taskDept=this.value;window.OpsApp.reload();">
                            <option value="ALL">All Domains</option>
                            ${window.OpsApp._depts.map((d) => `<option value="${esc(d.name)}" ${state.taskDept === d.name ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}
                        </select>
                        ${hasPerm('ops:tasks:manage') ? `<button class="btn-primary sm" onclick="window.OpsApp.openTaskModal()"><i class="fas fa-plus"></i> New Task</button>` : ''}
                    </div>
                </div>

                ${state.taskView === 'kanban' ? `
                    <div class="kanban-grid">
                        ${kanbanCols.map((col) => {
                            const cards = filtered.filter((t) => t.status === col);
                            return `<div class="kanban-col">
                                <div style="display:flex;justify-content:space-between;font-size:0.75rem;font-weight:700;"><span>${esc(col)}</span><span class="badge slate">${cards.length}</span></div>
                                ${cards.map((t) => `<div class="kanban-card">
                                    <div style="display:flex;justify-content:space-between;"><span style="font-family:var(--font-mono);color:#38bdf8;">${esc(t.task_id)}</span><span class="badge ${t.priority === 'Critical' ? 'rose' : 'slate'}">${esc(t.priority)}</span></div>
                                    <strong>${esc(t.title)}</strong>
                                    <div style="font-size:0.7rem;color:#94a3b8;">${esc(t.assigned_to_name || 'Unassigned')} • ${t.progress}%</div>
                                    ${hasPerm('ops:tasks:write') ? `<button class="btn-ghost sm" onclick="window.OpsApp.openTaskModal('${esc(t.task_id)}')">Update</button>` : ''}
                                </div>`).join('')}
                            </div>`;
                        }).join('')}
                    </div>
                ` : state.taskView === 'calendar' ? `
                    <div class="table-wrap"><table class="data-table"><thead><tr><th>Due Date</th><th>Task</th><th>Domain</th><th>Assignee</th><th>Status</th></tr></thead><tbody>
                        ${filtered.slice().sort((a, b) => String(a.due_date || '9999').localeCompare(String(b.due_date || '9999'))).map((t) => `<tr>
                            <td style="font-family:var(--font-mono);">${t.due_date ? esc(String(t.due_date).slice(0, 10)) : 'No deadline'}</td>
                            <td><strong>${esc(t.title)}</strong></td>
                            <td>${esc(t.department)}</td>
                            <td>${esc(t.assigned_to_name || 'Unassigned')}</td>
                            <td><span class="badge ${t.is_overdue ? 'rose' : t.status === 'Completed' ? 'green' : 'cyan'}">${esc(t.effective_status)}</span></td>
                        </tr>`).join('')}
                    </tbody></table></div>
                ` : `
                    <div class="table-wrap"><table class="data-table"><thead><tr><th>ID</th><th>Title</th><th>Domain</th><th>Assignee</th><th>Priority</th><th>Status</th><th>Progress</th><th>Action</th></tr></thead><tbody>
                        ${filtered.map((t) => `<tr>
                            <td style="font-family:var(--font-mono);font-weight:700;">${esc(t.task_id)}</td>
                            <td><strong>${esc(t.title)}</strong></td>
                            <td>${esc(t.department)}</td>
                            <td>${esc(t.assigned_to_name || 'Unassigned')}</td>
                            <td><span class="badge ${t.priority === 'Critical' || t.priority === 'High' ? 'rose' : 'slate'}">${esc(t.priority)}</span></td>
                            <td><span class="badge ${t.is_overdue ? 'rose' : t.status === 'Completed' ? 'green' : 'cyan'}">${esc(t.effective_status)}</span></td>
                            <td style="font-family:var(--font-mono);">${t.progress}%</td>
                            <td>${hasPerm('ops:tasks:write') ? `<button class="btn-ghost sm" onclick="window.OpsApp.openTaskModal('${esc(t.task_id)}')">Edit</button>` : '-'}</td>
                        </tr>`).join('') || '<tr><td colspan="8" style="text-align:center;color:#64748b;">No tasks found.</td></tr>'}
                    </tbody></table></div>
                `}
            </div>
        `;
    };

    window.OpsApp.openTaskModal = function (taskId = null) {
        const t = taskId ? ((window.OpsApp._tasks || []).find((x) => x.task_id === taskId) || {}) : {};
        const statuses = ['Not Started', 'Assigned', 'In Progress', 'Under Review', 'Completed', 'On Hold', 'Blocked', 'Overdue'];
        window.OpsApp.openModal(taskId ? `Update Task (${taskId})` : 'Create Task', `
            <form onsubmit="window.OpsApp.saveTask(event, '${esc(taskId || '')}')" class="auth-form">
                <div class="field"><label>Title *</label><input name="title" required value="${esc(t.title || '')}"></div>
                <div class="form-grid">
                    <div class="field"><label>Domain</label><select name="department">${(window.OpsApp._depts || []).map((d) => `<option value="${esc(d.name)}" ${t.department === d.name ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select></div>
                    <div class="field"><label>Assign To</label><select name="assigned_to"><option value="">Unassigned</option>${(window.OpsApp._orgs || []).map((m) => `<option value="${esc(m.member_id)}" ${t.assigned_to === m.member_id ? 'selected' : ''}>${esc(m.full_name)}</option>`).join('')}</select></div>
                    <div class="field"><label>Priority</label><select name="priority">${['Critical', 'High', 'Medium', 'Low'].map((p) => `<option value="${p}" ${t.priority === p ? 'selected' : ''}>${p}</option>`).join('')}</select></div>
                    <div class="field"><label>Status</label><select name="status">${statuses.map((st) => `<option value="${st}" ${t.status === st ? 'selected' : ''}>${st}</option>`).join('')}</select></div>
                    <div class="field"><label>Progress %</label><input name="progress" type="number" min="0" max="100" value="${t.progress || 0}"></div>
                    <div class="field"><label>Due Date</label><input name="due_date" type="date" value="${t.due_date ? String(t.due_date).slice(0, 10) : ''}"></div>
                </div>
                <div class="field"><label>Blockers</label><input name="blockers" value="${esc(t.blockers || '')}"></div>
                <button type="submit" class="btn-primary">Save Task</button>
            </form>
        `);
    };

    window.OpsApp.saveTask = async function (e, taskId) {
        e.preventDefault();
        const payload = Object.fromEntries(new FormData(e.target).entries());
        try {
            if (taskId) await api(`/tasks/${taskId}`, { method: 'PATCH', body: payload });
            else await api('/tasks', { method: 'POST', body: payload });
            window.OpsApp.closeModal();
            window.OpsApp.reload();
        } catch (err) { alert(err.message); }
    };

    // ==========================================
    // 7. DAILY WORK REPORTS
    // ==========================================
    window.OpsApp.modules['work-reports'] = async function (root) {
        const [reports, orgs, analytics] = await Promise.all([api('/daily-reports?limit=30'), api('/organizers'), api('/analytics/organizers')]);
        window.OpsApp._orgs = orgs.members || [];
        const k = analytics.kpis;

        root.innerHTML = `
            <div class="kpi-grid">
                <div class="kpi-card"><div class="kpi-top">Submitted Today</div><div class="kpi-val" style="color:#00e676;">${k.reportsToday}</div><div class="kpi-sub">Submission rate: ${k.reportSubmissionPct}%</div></div>
                <div class="kpi-card"><div class="kpi-top">Pending Today</div><div class="kpi-val" style="color:#f59e0b;">${k.reportsPendingToday}</div><div class="kpi-sub">Active organizers: ${k.activeOrganizers}</div></div>
                <div class="kpi-card"><div class="kpi-top">Tasks Completed Today</div><div class="kpi-val" style="color:#38bdf8;">${k.completedToday}</div><div class="kpi-sub">Verified task status</div></div>
            </div>
            <div class="panel">
                <div class="section-hdr">
                    <h3>Daily Work Submissions</h3>
                    ${hasPerm('ops:reports:write') ? `<button class="btn-primary sm" onclick="window.OpsApp.openWorkReportModal()"><i class="fas fa-plus"></i> Submit Daily Report</button>` : ''}
                </div>
                <div class="table-wrap"><table class="data-table"><thead><tr><th>Date</th><th>Organizer</th><th>Domain</th><th>Completed Work</th><th>Hours</th><th>Review</th><th>Action</th></tr></thead><tbody>
                    ${reports.rows.map((r) => `<tr>
                        <td style="font-family:var(--font-mono);">${esc(r.report_date)}</td>
                        <td><strong>${esc(r.member_name)}</strong></td>
                        <td>${esc(r.department)}</td>
                        <td>${esc(r.completed_work)}${r.blockers ? `<div style="color:#fda4af;font-size:0.72rem;">Blocker: ${esc(r.blockers)}</div>` : ''}</td>
                        <td style="font-family:var(--font-mono);">${r.time_spent_hours || 0}h</td>
                        <td><span class="badge ${r.review_status === 'ACKNOWLEDGED' ? 'green' : r.review_status === 'NEEDS_FOLLOWUP' ? 'rose' : 'amber'}">${esc(r.review_status)}</span></td>
                        <td>${hasPerm('ops:reports:review') ? `<button class="btn-ghost sm" onclick="window.OpsApp.reviewWorkReport('${esc(r.report_id)}')">Acknowledge</button>` : '-'}</td>
                    </tr>`).join('') || '<tr><td colspan="7" style="text-align:center;color:#64748b;">No daily work reports submitted yet.</td></tr>'}
                </tbody></table></div>
            </div>
        `;
    };

    window.OpsApp.openWorkReportModal = function () {
        window.OpsApp.openModal('Submit Daily Work Report', `
            <form onsubmit="window.OpsApp.saveWorkReport(event)" class="auth-form">
                <div class="form-grid">
                    <div class="field"><label>Date *</label><input name="report_date" type="date" required value="${todayIst()}"></div>
                    <div class="field"><label>Organizer *</label><select name="member_id" required>${(window.OpsApp._orgs || []).map((m) => `<option value="${esc(m.member_id)}">${esc(m.full_name)} (${esc(m.department)})</option>`).join('')}</select></div>
                </div>
                <div class="field"><label>Work Completed Today *</label><textarea name="completed_work" required rows="2"></textarea></div>
                <div class="field"><label>Blockers / Support Needed</label><textarea name="blockers" rows="2"></textarea></div>
                <div class="form-grid">
                    <div class="field"><label>Next-Day Plan</label><input name="next_day_plan"></div>
                    <div class="field"><label>Hours Spent</label><input name="time_spent_hours" type="number" step="0.5" min="0" max="24" value="2"></div>
                </div>
                <button type="submit" class="btn-primary">Submit Report</button>
            </form>
        `);
    };

    window.OpsApp.saveWorkReport = async function (e) {
        e.preventDefault();
        try {
            await api('/daily-reports', { method: 'POST', body: Object.fromEntries(new FormData(e.target).entries()) });
            window.OpsApp.closeModal();
            window.OpsApp.reload();
        } catch (err) { alert(err.message); }
    };

    window.OpsApp.reviewWorkReport = async function (reportId) {
        await api(`/daily-reports/${reportId}/review`, { method: 'PATCH', body: { review_status: 'ACKNOWLEDGED', review_comments: 'Reviewed by manager' } });
        window.OpsApp.reload();
    };

    // ==========================================
    // 8. EVENT PREPARATION & MILESTONES
    // ==========================================
    window.OpsApp.modules.preparation = async function (root) {
        const data = await api('/analytics/readiness');
        const k = data.kpis;
        root.innerHTML = `
            <div class="kpi-grid">
                <div class="kpi-card"><div class="kpi-top">Overall Readiness</div><div class="kpi-val" style="color:#00e676;">${k.overallReadinessPct}%</div><div class="kpi-sub">Rule: avg(task %, milestone %)</div></div>
                <div class="kpi-card"><div class="kpi-top">Total Milestones</div><div class="kpi-val">${k.totalMilestones}</div><div class="kpi-sub">Completed: ${k.completedMilestones}</div></div>
                <div class="kpi-card"><div class="kpi-top">Pending / Overdue</div><div class="kpi-val" style="color:#f59e0b;">${k.pendingMilestones} / ${k.overdueMilestones}</div><div class="kpi-sub">Blocked: ${k.blockedMilestones}</div></div>
            </div>
            <div class="panel">
                <div class="section-hdr">
                    <h3>Preparation Milestones</h3>
                    ${hasPerm('ops:milestones:manage') ? `<button class="btn-primary sm" onclick="window.OpsApp.openMilestoneModal()"><i class="fas fa-plus"></i> Add Milestone</button>` : ''}
                </div>
                <div class="grid-2">
                    ${data.milestones.map((m) => {
                        const pct = m.target_value > 0 ? Math.min(100, Math.round((m.current_value / m.target_value) * 100)) : 0;
                        return `<div class="kanban-card">
                            <div style="display:flex;justify-content:space-between;"><span class="badge cyan">${esc(m.category)}</span><span class="badge ${m.status === 'Completed' ? 'green' : 'amber'}">${esc(m.status)}</span></div>
                            <strong>${esc(m.title)}</strong>
                            <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
                            <div style="display:flex;justify-content:space-between;font-size:0.72rem;color:#94a3b8;"><span>${m.current_value}/${m.target_value}${esc(m.unit)} (${pct}%)</span><span>Owner: ${esc(m.responsible_person || '-')}</span></div>
                        </div>`;
                    }).join('') || '<div style="color:#64748b;font-size:0.8rem;">No milestones configured yet.</div>'}
                </div>
            </div>
        `;
    };

    window.OpsApp.openMilestoneModal = function () {
        window.OpsApp.openModal('Add Preparation Milestone', `
            <form onsubmit="window.OpsApp.saveMilestone(event)" class="auth-form">
                <div class="form-grid">
                    <div class="field"><label>Category *</label><input name="category" required value="Technical Infrastructure"></div>
                    <div class="field"><label>Title *</label><input name="title" required></div>
                    <div class="field"><label>Status</label><select name="status"><option>Pending</option><option>In Progress</option><option>Completed</option><option>Blocked</option></select></div>
                    <div class="field"><label>Owner</label><input name="responsible_person"></div>
                    <div class="field"><label>Current Value</label><input name="current_value" type="number" min="0" value="0"></div>
                    <div class="field"><label>Target Value</label><input name="target_value" type="number" min="1" value="100"></div>
                </div>
                <button type="submit" class="btn-primary">Save Milestone</button>
            </form>
        `);
    };

    window.OpsApp.saveMilestone = async function (e) {
        e.preventDefault();
        try {
            await api('/milestones', { method: 'POST', body: Object.fromEntries(new FormData(e.target).entries()) });
            window.OpsApp.closeModal();
            window.OpsApp.reload();
        } catch (err) { alert(err.message); }
    };

    // ==========================================
    // 9. FINANCIAL OVERVIEW & SHOP EXPENSE PROOF
    // ==========================================
    window.OpsApp.modules.financials = async function (root) {
        const data = await api(`/financials?${dateQuery().toString()}`);
        const k = data.kpis;
        const rf = data.registrationFinancials || { teams: [] };
        const ch = data.charts || {};
        window.OpsApp._expenseDocs = {};
        (data.expenses || []).forEach((ex) => {
            if (ex.supporting_doc) window.OpsApp._expenseDocs[ex.expense_id] = ex.supporting_doc;
        });

        root.innerHTML = `
            <div class="kpi-grid">
                <div class="kpi-card"><div class="kpi-top">Registration Income (Verified)</div><div class="kpi-val" style="color:#00e676;">${fmtInr(k.verifiedRegistrationIncome)}</div><div class="kpi-sub">${rf.verifiedTeamsCount || 0} teams • ${rf.totalPayingParticipants || 0} members (₹250/head)</div></div>
                <div class="kpi-card"><div class="kpi-top">Pending Registration Income</div><div class="kpi-val" style="color:#f59e0b;">${fmtInr(k.pendingRegistrationIncome)}</div><div class="kpi-sub">${rf.pendingTeamsCount || 0} teams • ${rf.pendingParticipants || 0} members awaiting verify</div></div>
                <div class="kpi-card"><div class="kpi-top">Expected Registration Total</div><div class="kpi-val">${fmtInr(k.totalExpectedRegistrationIncome)}</div><div class="kpi-sub">Rejected: ${fmtInr(k.rejectedRegistrationAmount)} (${rf.rejectedTeamsCount || 0} teams)</div></div>
                <div class="kpi-card"><div class="kpi-top">Sponsorship Received</div><div class="kpi-val" style="color:#00e676;">${fmtInr(k.totalReceivedSponsorship)}</div><div class="kpi-sub">Committed: ${fmtInr(k.totalCommittedSponsorship)}</div></div>
                <div class="kpi-card"><div class="kpi-top">Total Expenses Spent</div><div class="kpi-val" style="color:#f43f5e;">${fmtInr(k.totalRecordedExpenses)}</div><div class="kpi-sub">${k.approvedExpensesCount || 0} verified bills • ${k.pendingExpenseApprovals || 0} pending</div></div>
                <div class="kpi-card"><div class="kpi-top">Net Recorded Balance</div><div class="kpi-val" style="color:#38bdf8;">${fmtInr(k.netRecordedBalance)}</div><div class="kpi-sub">Reg Income + Sponsor Recv − Expenses</div></div>
            </div>

            <div class="grid-2">
                <div class="panel"><div class="section-hdr"><h3>Daily Amount Spent (INR)</h3></div>${charts.barChart(ch.dailySpend || [], { valueKey: 'amount', labelKey: 'date', color: '#f43f5e' })}</div>
                <div class="panel"><div class="section-hdr"><h3>Monthly Amount Spent (INR)</h3></div>${charts.barChart(ch.monthlySpend || [], { valueKey: 'amount', labelKey: 'month', color: '#f59e0b' })}</div>
                <div class="panel"><div class="section-hdr"><h3>Spend by Category (INR)</h3></div>${charts.donutChart((ch.expenseByCategory || []).map((c) => ({ label: c.label, value: c.amount })))}</div>
                <div class="panel"><div class="section-hdr"><h3>Income vs Expenses (INR)</h3></div>${charts.horizontalBars(ch.incomeVsExpense || [], { labelKey: 'label', valueKey: 'value', color: '#00e676' })}</div>
            </div>

            <div class="panel">
                <div class="section-hdr">
                    <h3>Shop Purchases &amp; Expense Ledger (${(data.expenses || []).length})</h3>
                    ${hasPerm('ops:financials:write') ? `<button class="btn-primary sm" onclick="window.OpsApp.openExpenseModal()"><i class="fas fa-plus"></i> Add Shop Purchase / Expense</button>` : ''}
                </div>
                <div class="table-wrap"><table class="data-table"><thead><tr><th>ID</th><th>Date</th><th>Item / Thing Name</th><th>Category</th><th>Domain</th><th>Amount</th><th>Bill Proof</th><th>Status</th><th>Action</th></tr></thead><tbody>
                    ${(data.expenses || []).map((ex) => `<tr>
                        <td style="font-family:var(--font-mono);font-weight:700;">${esc(ex.expense_id)}</td>
                        <td style="font-family:var(--font-mono);">${esc(ex.expense_date)}</td>
                        <td><strong>${esc(ex.description)}</strong>${ex.notes ? `<div style="font-size:0.7rem;color:#64748b;">${esc(ex.notes)}</div>` : ''}</td>
                        <td>${esc(ex.category)}</td>
                        <td>${esc(ex.department)}</td>
                        <td style="font-family:var(--font-mono);font-weight:800;color:#f43f5e;">${fmtInr(ex.amount)}</td>
                        <td>${ex.supporting_doc ? `<button class="btn-ghost sm" onclick="window.OpsApp.viewExpenseBill('${esc(ex.expense_id)}','${esc(ex.description)}')"><i class="fas fa-image"></i> View Bill</button>` : '<span style="color:#64748b;font-size:0.75rem;">No bill</span>'}</td>
                        <td><span class="badge ${ex.approval_status === 'APPROVED' ? 'green' : ex.approval_status === 'REJECTED' ? 'rose' : 'amber'}">${esc(ex.approval_status)}</span></td>
                        <td>${ex.approval_status === 'PENDING' && hasPerm('ops:expenses:approve') ? `<button class="btn-ghost sm" onclick="window.OpsApp.approveExpense('${esc(ex.expense_id)}')">Approve</button>` : '-'}</td>
                    </tr>`).join('') || '<tr><td colspan="9" style="text-align:center;color:#64748b;">No expenses recorded yet. Click "Add Shop Purchase / Expense" to upload a bill.</td></tr>'}
                </tbody></table></div>
            </div>

            <div class="panel">
                <div class="section-hdr">
                    <h3>Registration Fee Calculation Breakdown (₹250 / Member)</h3>
                    <span class="badge cyan">${(rf.teams || []).length} teams</span>
                </div>
                <div class="table-wrap"><table class="data-table"><thead><tr><th>Team ID</th><th>Team Name</th><th>Leader</th><th>Members</th><th>Fee Calculation</th><th>Total Fee</th><th>UTR / Txn ID</th><th>Payment Status</th></tr></thead><tbody>
                    ${(rf.teams || []).map((t) => `<tr>
                        <td style="font-family:var(--font-mono);font-weight:700;">${esc(t.team_id)}</td>
                        <td><strong>${esc(t.team_name)}</strong><div style="font-size:0.7rem;color:#64748b;">${esc(t.scope)} • ${esc(t.registration_date)}</div></td>
                        <td>${esc(t.leader_name)}<div style="font-size:0.7rem;color:#64748b;">${esc(t.leader_email)}</div></td>
                        <td style="font-family:var(--font-mono);font-weight:700;">${t.member_count}</td>
                        <td style="font-family:var(--font-mono);color:#475569;">${t.scope === 'International' ? 'Online (Free)' : `${t.member_count} × ₹250`}</td>
                        <td style="font-family:var(--font-mono);font-weight:800;">${fmtInr(t.amount_inr)}</td>
                        <td style="font-family:var(--font-mono);font-size:0.72rem;">${esc(t.transaction_id || '-')}</td>
                        <td><span class="badge ${t.payment_verified === 1 ? 'green' : t.payment_verified === -1 ? 'rose' : 'amber'}">${esc(t.payment_status)}</span></td>
                    </tr>`).join('') || '<tr><td colspan="8" style="text-align:center;color:#64748b;">No team registrations found.</td></tr>'}
                </tbody></table></div>
            </div>
        `;
    };

    window.OpsApp.viewExpenseBill = function (expenseId, title) {
        const src = (window.OpsApp._expenseDocs && window.OpsApp._expenseDocs[expenseId]) || '';
        if (!src) return;
        window.OpsApp.openModal(`Bill Proof — ${title || expenseId}`, `
            <div style="display:flex;flex-direction:column;gap:0.75rem;align-items:center;">
                <img src="${esc(src)}" alt="Bill Proof" style="max-width:100%;max-height:68vh;border-radius:8px;border:1px solid rgba(148,163,184,0.3);object-fit:contain;">
            </div>
        `);
    };

    window.OpsApp.openExpenseModal = function () {
        window.OpsApp.openModal('Record Shop Purchase / Expense', `
            <form onsubmit="window.OpsApp.saveExpense(event)" class="auth-form">
                <div class="field">
                    <label>Thing / Item Name *</label>
                    <input name="description" required placeholder="e.g. Ethernet Cables, Banners, Water Bottles">
                </div>
                <div class="form-grid">
                    <div class="field">
                        <label>Amount Spent (INR) *</label>
                        <input name="amount" type="number" min="1" step="0.01" required placeholder="e.g. 1250">
                    </div>
                    <div class="field">
                        <label>Date *</label>
                        <input name="expense_date" type="date" required value="${todayIst()}">
                    </div>
                    <div class="field">
                        <label>Category *</label>
                        <select name="category">
                            <option value="Shop Purchase">Shop Purchase</option>
                            <option value="Printing & Stationery">Printing &amp; Stationery</option>
                            <option value="Logistics & Supplies">Logistics &amp; Supplies</option>
                            <option value="Food & Refreshments">Food &amp; Refreshments</option>
                            <option value="Venue & Setup">Venue &amp; Setup</option>
                            <option value="Technical & Cloud">Technical &amp; Cloud</option>
                            <option value="Other">Other</option>
                        </select>
                    </div>
                    <div class="field">
                        <label>Domain *</label>
                        <select name="department">
                            <option value="Design">Design</option>
                            <option value="Marketing">Marketing</option>
                            <option value="Outreach">Outreach</option>
                            <option value="Registration">Registration</option>
                            <option value="Sponsorship">Sponsorship</option>
                            <option value="Technical">Technical</option>
                            <option value="Video Editing">Video Editing</option>
                        </select>
                    </div>
                </div>
                <div class="field">
                    <label>Upload Bill Proof (Image: PNG, JPG, WEBP) *</label>
                    <input id="expense-bill-file" type="file" accept="image/png,image/jpeg,image/webp,image/gif" required onchange="window.OpsApp.previewExpenseBill(this)">
                    <input id="expense-bill-data" name="supporting_doc" type="hidden">
                    <img id="expense-bill-preview" class="hidden" alt="Bill Preview" style="margin-top:0.5rem;max-height:140px;border-radius:6px;border:1px solid rgba(148,163,184,0.3);object-fit:contain;">
                </div>
                <div class="field">
                    <label>Shop / Additional Notes</label>
                    <input name="notes" placeholder="Optional shop name or bill number">
                </div>
                <button type="submit" class="btn-primary">Save Expense &amp; Add to Total</button>
            </form>
        `);
    };

    window.OpsApp.previewExpenseBill = function (input) {
        const file = input && input.files && input.files[0];
        const hidden = document.getElementById('expense-bill-data');
        const preview = document.getElementById('expense-bill-preview');
        if (!file) {
            if (hidden) hidden.value = '';
            if (preview) preview.classList.add('hidden');
            return;
        }
        if (!file.type.startsWith('image/')) {
            alert('Please select a valid image file (PNG, JPG, WEBP, GIF).');
            input.value = '';
            return;
        }
        if (file.size > 4 * 1024 * 1024) {
            alert('Image size must be under 4 MB.');
            input.value = '';
            return;
        }
        const reader = new FileReader();
        reader.onload = () => {
            if (hidden) hidden.value = String(reader.result || '');
            if (preview) {
                preview.src = String(reader.result || '');
                preview.classList.remove('hidden');
            }
        };
        reader.readAsDataURL(file);
    };

    window.OpsApp.saveExpense = async function (e) {
        e.preventDefault();
        const payload = Object.fromEntries(new FormData(e.target).entries());
        if (!payload.supporting_doc) {
            alert('Please upload the bill proof image.');
            return;
        }
        try {
            await api('/expenses', { method: 'POST', body: payload });
            window.OpsApp.closeModal();
            window.OpsApp.reload();
        } catch (err) { alert(err.message); }
    };

    window.OpsApp.approveExpense = async function (id) {
        await api(`/expenses/${id}`, { method: 'PATCH', body: { approval_status: 'APPROVED' } });
        window.OpsApp.reload();
    };

    // ==========================================
    // 10. ATTENDANCE & ACTIVITY
    // ==========================================
    window.OpsApp.modules.attendance = async function (root) {
        const data = await api('/attendance');
        const k = data.kpis;
        root.innerHTML = `
            <div class="kpi-grid">
                <div class="kpi-card"><div class="kpi-top">Teams Checked In</div><div class="kpi-val" style="color:#00e676;">${k.teamsCheckedIn} / ${k.totalTeams}</div></div>
                <div class="kpi-card"><div class="kpi-top">Present Participants</div><div class="kpi-val" style="color:#38bdf8;">${k.presentParticipants}</div><div class="kpi-sub">Absent: ${k.absentParticipants}</div></div>
                <div class="kpi-card"><div class="kpi-top">Attendance Rate</div><div class="kpi-val">${k.attendancePct}%</div></div>
            </div>
            <div class="panel"><h3>Live Attendance Log</h3>
                <div class="table-wrap"><table class="data-table"><thead><tr><th>Team ID</th><th>Team Name</th><th>Leader</th><th>Status</th><th>Marked By</th></tr></thead><tbody>
                    ${data.records.map((r) => `<tr><td style="font-family:var(--font-mono);">${esc(r.team_id)}</td><td>${esc(r.team_name)}</td><td>${esc(r.team_leader_name)}</td><td><span class="badge ${r.status === 'PRESENT' ? 'green' : 'slate'}">${esc(r.status)}</span></td><td>${esc(r.marked_by || '-')}</td></tr>`).join('') || '<tr><td colspan="5" style="text-align:center;color:#64748b;">No attendance check-ins recorded yet.</td></tr>'}
                </tbody></table></div>
            </div>
        `;
    };

    // ==========================================
    // 11. NOTIFICATIONS
    // ==========================================
    window.OpsApp.modules.notifications = async function (root) {
        const { notifications } = await api('/notifications');
        root.innerHTML = `
            <div class="panel">
                <div class="section-hdr"><h3>Notification &amp; Reminder Center</h3><span class="badge amber">${notifications.filter((n) => !n.is_read).length} unread</span></div>
                <div style="display:flex;flex-direction:column;gap:0.6rem;">
                    ${notifications.map((n) => `<div class="kanban-card" style="opacity:${n.is_read ? '0.55' : '1'};">
                        <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;">
                            <div><span class="badge ${n.severity === 'high' ? 'rose' : 'amber'}">${esc(n.category)}</span> <strong style="margin-left:0.4rem;">${esc(n.title)}</strong></div>
                            <div style="display:flex;gap:0.4rem;">
                                <button class="btn-ghost sm" onclick="window.OpsApp.navigate('${esc(n.linkModule)}')">Open</button>
                                ${!n.is_read ? `<button class="btn-ghost sm" onclick="window.OpsApp.markNotif('${esc(n.key)}')">Mark Read</button>` : ''}
                            </div>
                        </div>
                        <div style="color:#94a3b8;font-size:0.76rem;">${esc(n.detail)}</div>
                    </div>`).join('') || '<div style="color:#64748b;font-size:0.82rem;text-align:center;padding:2rem;">No active alerts.</div>'}
                </div>
            </div>
        `;
    };

    window.OpsApp.markNotif = async function (key) {
        await api('/notifications/read', { method: 'POST', body: { key } });
        window.OpsApp.reload();
    };

    // ==========================================
    // 12. REPORTS & EXPORTS
    // ==========================================
    window.OpsApp.modules.reports = async function (root) {
        const items = [
            ['registrations', 'Registration & Participant Report', 'Daily, national, and international registration metrics'],
            ['sponsors', 'Sponsorship Pipeline Report', 'Unique sponsors, outreach & conversion status'],
            ['tasks', 'Organizer & Task Work Report', 'Domain progress, task completion, and pending items'],
            ['work-reports', 'Daily Work Submissions Report', 'Organizer daily logs, blockers, and hours'],
            ['financials', 'Financial & Expense Ledger', 'Registration income, shop expenses, bill proofs & net balance']
        ];
        root.innerHTML = `
            <div class="grid-3">
                ${items.map(([type, title, desc]) => `<div class="panel">
                    <h3>${esc(title)}</h3>
                    <p style="margin:0;font-size:0.78rem;color:#94a3b8;">${esc(desc)}</p>
                    <div style="display:flex;gap:0.5rem;margin-top:auto;">
                        <button class="btn-ghost sm" onclick="window.OpsApp.downloadFile('/api/operations/reports/export/${type}?format=csv','xploitx-${type}.csv')"><i class="fas fa-file-csv"></i> CSV</button>
                        <button class="btn-primary sm" onclick="window.OpsApp.downloadFile('/api/operations/reports/export/${type}?format=pdf','xploitx-${type}.pdf')"><i class="fas fa-file-pdf"></i> PDF</button>
                    </div>
                </div>`).join('')}
            </div>
        `;
    };

    // ==========================================
    // 13. SETTINGS & TARGETS
    // ==========================================
    window.OpsApp.modules.settings = async function (root) {
        const [{ targets }, { departments }] = await Promise.all([api('/targets'), api('/departments')]);
        root.innerHTML = `
            <div class="panel">
                <div class="section-hdr">
                    <h3>Operational Targets</h3>
                    ${hasPerm('ops:targets:manage') ? `<button class="btn-primary sm" onclick="window.OpsApp.openTargetModal()">+ Add Target</button>` : ''}
                </div>
                <div class="table-wrap"><table class="data-table"><thead><tr><th>Label</th><th>Metric</th><th>Target Value</th><th>Start Date</th><th>Created By</th><th>Action</th></tr></thead><tbody>
                    ${targets.map((t) => `<tr><td><strong>${esc(t.label)}</strong></td><td style="font-family:var(--font-mono);">${esc(t.metric)}</td><td style="font-family:var(--font-mono);">${fmtNum(t.target_value)}</td><td style="font-family:var(--font-mono);">${esc(t.start_date)}</td><td>${esc(t.created_by)}</td><td>${hasPerm('ops:targets:manage') ? `<button class="btn-ghost sm" onclick="window.OpsApp.delTarget('${esc(t.target_id)}')">Delete</button>` : '-'}</td></tr>`).join('') || '<tr><td colspan="6" style="text-align:center;color:#64748b;">No targets configured.</td></tr>'}
                </tbody></table></div>
            </div>
            <div class="panel">
                <div class="section-hdr"><h3>Configured Domains (${departments.length})</h3><span class="badge cyan">TZ: Asia/Kolkata</span></div>
                <div style="display:flex;gap:0.45rem;flex-wrap:wrap;">${departments.map((d) => `<span class="badge slate">${esc(d.name)}</span>`).join('')}</div>
            </div>
        `;
    };

    window.OpsApp.openTargetModal = function () {
        window.OpsApp.openModal('Add Operational Target', `
            <form onsubmit="window.OpsApp.saveTarget(event)" class="auth-form">
                <div class="field"><label>Label *</label><input name="label" required placeholder="e.g. Confirmed Sponsors Goal"></div>
                <div class="form-grid">
                    <div class="field"><label>Metric</label><select name="metric"><option value="total_teams">Total Teams</option><option value="total_participants">Total Participants</option><option value="confirmed_sponsors">Confirmed Sponsors</option></select></div>
                    <div class="field"><label>Target Value *</label><input name="target_value" type="number" min="1" required></div>
                    <div class="field"><label>Start Date *</label><input name="start_date" type="date" required value="${todayIst()}"></div>
                </div>
                <button type="submit" class="btn-primary">Save Target</button>
            </form>
        `);
    };

    window.OpsApp.saveTarget = async function (e) {
        e.preventDefault();
        try {
            await api('/targets', { method: 'POST', body: Object.fromEntries(new FormData(e.target).entries()) });
            window.OpsApp.closeModal();
            window.OpsApp.reload();
        } catch (err) { alert(err.message); }
    };

    window.OpsApp.delTarget = async function (id) {
        await api(`/targets/${id}`, { method: 'DELETE' });
        window.OpsApp.reload();
    };
})();
