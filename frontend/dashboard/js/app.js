'use strict';

window.OpsApp = window.OpsApp || {};

(function () {
    const NAV_ITEMS = [
        { id: 'overview', label: 'Overview', icon: 'fa-chart-line', perm: 'ops:overview' },
        { id: 'registrations', label: 'Registration Analytics', icon: 'fa-user-plus', perm: 'ops:registrations:read' },
        { id: 'teams', label: 'Team Management', icon: 'fa-users-rectangle', perm: 'ops:registrations:read' },
        { id: 'sponsors', label: 'Sponsorship Intel', icon: 'fa-handshake', perm: 'ops:sponsors:read' },
        { id: 'organizers', label: 'Organizer Mgmt', icon: 'fa-users', perm: 'ops:tasks:read' },
        { id: 'tasks', label: 'Task Management', icon: 'fa-list-check', perm: 'ops:tasks:read' },
        { id: 'work-reports', label: 'Daily Work Reports', icon: 'fa-file-lines', perm: 'ops:reports:read' },
        { id: 'financials', label: 'Financial Overview', icon: 'fa-indian-rupee-sign', perm: 'ops:financials:read' },
        { id: 'attendance', label: 'Attendance & Activity', icon: 'fa-qrcode', perm: 'ops:attendance:read' },
        { id: 'reports', label: 'Reports & Exports', icon: 'fa-file-export', perm: 'ops:export' }
    ];

    const app = window.OpsApp;

    app.showAuthGate = function () {
        document.getElementById('auth-gate').classList.remove('hidden');
        document.getElementById('app-shell').classList.add('hidden');
    };

    app.showShell = function () {
        document.getElementById('auth-gate').classList.add('hidden');
        document.getElementById('app-shell').classList.remove('hidden');
        document.getElementById('user-name').textContent = app.state.user || 'Operator';
        document.getElementById('user-role').textContent = app.state.role || 'admin';
        renderSidebar();
        app.reload();
    };

    function renderSidebar() {
        const nav = document.getElementById('sidebar-nav');
        nav.innerHTML = NAV_ITEMS.filter((item) => app.hasPerm(item.perm)).map((item) => `
            <button type="button" class="nav-item ${app.state.activeModule === item.id ? 'active' : ''}" data-module="${item.id}" title="${item.label}" onclick="window.OpsApp.navigate('${item.id}')">
                <span class="nav-item-left"><i class="fas ${item.icon}"></i><span class="nav-label">${item.label}</span></span>
                ${item.id === 'notifications' ? `<span id="sb-notif-badge" class="nav-badge hidden">0</span>` : ''}
            </button>
        `).join('');
    }

    app.navigate = function (moduleId) {
        app.state.activeModule = moduleId;
        const item = NAV_ITEMS.find((i) => i.id === moduleId);
        document.getElementById('module-title').textContent = item ? item.label : 'Operations';
        renderSidebar();
        closeMobileDrawer();
        app.reload();
    };

    app.reload = async function () {
        const main = document.getElementById('main-content');
        main.innerHTML = `<div class="skeleton-grid"><div class="skeleton-card"></div><div class="skeleton-card"></div><div class="skeleton-card"></div><div class="skeleton-card"></div></div>`;
        const fn = app.modules[app.state.activeModule];
        if (!fn) {
            main.innerHTML = '<div class="panel">Module unavailable.</div>';
            return;
        }
        try {
            await fn(main);
        } catch (err) {
            main.innerHTML = `<div class="auth-error"><i class="fas fa-triangle-exclamation"></i> ${app.esc(err.message)}</div>`;
        }
    };

    async function refreshNotificationBadge() {
        if (!app.hasPerm('ops:notifications:read')) return;
        try {
            const { notifications } = await app.api('/notifications');
            const unread = (notifications || []).filter((n) => !n.is_read).length;
            ['notif-badge', 'sb-notif-badge'].forEach((id) => {
                const el = document.getElementById(id);
                if (!el) return;
                el.textContent = unread;
                el.classList.toggle('hidden', unread === 0);
            });
        } catch { /* ignore */ }
    }

    app.openModal = function (title, html) {
        document.getElementById('ops-modal-title').textContent = title;
        document.getElementById('ops-modal-body').innerHTML = html;
        document.getElementById('ops-modal').classList.remove('hidden');
    };

    app.closeModal = function () {
        document.getElementById('ops-modal').classList.add('hidden');
    };

    function closeMobileDrawer() {
        document.getElementById('sidebar').classList.remove('mobile-open');
        document.getElementById('mobile-backdrop').classList.add('hidden');
    }

    document.addEventListener('DOMContentLoaded', async () => {
        const togglePassBtn = document.getElementById('toggle-pass-btn');
        if (togglePassBtn) {
            togglePassBtn.addEventListener('click', () => {
                const pwd = document.getElementById('login-password');
                const icon = togglePassBtn.querySelector('i');
                const show = pwd.type === 'password';
                pwd.type = show ? 'text' : 'password';
                if (icon) icon.className = show ? 'fas fa-eye-slash' : 'fas fa-eye';
            });
        }
        document.getElementById('ops-modal-close').addEventListener('click', app.closeModal);
        document.getElementById('sidebar-collapse-btn').addEventListener('click', () => {
            document.getElementById('sidebar').classList.toggle('collapsed');
        });
        document.getElementById('mobile-menu-btn').addEventListener('click', () => {
            document.getElementById('sidebar').classList.add('mobile-open');
            document.getElementById('mobile-backdrop').classList.remove('hidden');
        });
        document.getElementById('mobile-close-btn').addEventListener('click', closeMobileDrawer);
        document.getElementById('mobile-backdrop').addEventListener('click', closeMobileDrawer);

        document.getElementById('global-date-preset').addEventListener('change', (e) => {
            app.state.preset = e.target.value;
            document.getElementById('custom-date-wrap').classList.toggle('hidden', e.target.value !== 'custom');
            if (e.target.value !== 'custom') app.reload();
        });
        document.getElementById('custom-apply-btn').addEventListener('click', () => {
            app.state.startDate = document.getElementById('custom-start').value;
            app.state.endDate = document.getElementById('custom-end').value;
            app.reload();
        });

        // Global Search
        let searchTimer = null;
        const searchInput = document.getElementById('global-search-input');
        const searchDrop = document.getElementById('global-search-results');
        searchInput.addEventListener('input', () => {
            clearTimeout(searchTimer);
            const q = searchInput.value.trim();
            if (q.length < 2) { searchDrop.classList.add('hidden'); return; }
            searchTimer = setTimeout(async () => {
                try {
                    const { results } = await app.api(`/search?q=${encodeURIComponent(q)}`);
                    const hits = [
                        ...results.teams.map((t) => ({ label: `Team: ${t.team_name} (${t.registration_id})`, mod: 'teams' })),
                        ...results.sponsors.map((s) => ({ label: `Sponsor: ${s.company_name}`, mod: 'sponsors' })),
                        ...results.tasks.map((t) => ({ label: `Task: ${t.title} (${t.task_id})`, mod: 'tasks' })),
                        ...results.organizers.map((o) => ({ label: `Organizer: ${o.full_name}`, mod: 'organizers' }))
                    ];
                    searchDrop.innerHTML = hits.length
                        ? hits.map((h) => `<div class="search-hit" onclick="document.getElementById('global-search-results').classList.add('hidden');window.OpsApp.navigate('${h.mod}')"><span>${app.esc(h.label)}</span><span style="color:#38bdf8;">→</span></div>`).join('')
                        : '<div style="padding:0.5rem;font-size:0.75rem;color:#64748b;">No matching records</div>';
                    searchDrop.classList.remove('hidden');
                } catch { /* ignore */ }
            }, 250);
        });

        // Login form
        document.getElementById('login-form').addEventListener('submit', async (e) => {
            e.preventDefault();
            const errEl = document.getElementById('login-error');
            errEl.classList.add('hidden');
            const username = document.getElementById('login-username').value.trim();
            const password = document.getElementById('login-password').value;
            const challengeToken = document.getElementById('login-challenge').value;
            const code = document.getElementById('login-mfa').value.trim();

            try {
                let res;
                if (challengeToken) {
                    res = await fetch('/api/admin/mfa/verify', {
                        method: 'POST', credentials: 'same-origin',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ challengeToken, code })
                    });
                } else {
                    res = await fetch('/api/admin/login', {
                        method: 'POST', credentials: 'same-origin',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ username, password })
                    });
                }
                const data = await res.json();
                if (res.status === 202 && data.mfaRequired) {
                    document.getElementById('login-challenge').value = data.challengeToken;
                    document.getElementById('mfa-group').classList.remove('hidden');
                    document.getElementById('login-mfa').focus();
                    return;
                }
                if (!res.ok || !data.success) throw new Error(data.error || 'Authentication failed');
                app.state.token = data.token;
                app.state.csrfToken = data.csrfToken || null;
                app.state.user = data.user;
                app.state.role = data.role;
                app.state.permissions = data.permissions || [];
                app.showShell();
            } catch (err) {
                errEl.textContent = err.message;
                errEl.classList.remove('hidden');
            }
        });

        document.getElementById('logout-btn').addEventListener('click', async () => {
            try { await fetch('/api/admin/logout', { method: 'POST', credentials: 'same-origin', headers: app.authHeaders() }); } catch {}
            app.state.token = null;
            app.state.csrfToken = null;
            app.showAuthGate();
        });

        const secBtn = document.getElementById('security-status-btn');
        if (secBtn) {
            secBtn.addEventListener('click', async () => {
                try {
                    const res = await fetch('/api/admin/security/status', { credentials: 'same-origin', headers: app.authHeaders() });
                    const data = await res.json();
                    if (!res.ok || !data.success) throw new Error(data.error || 'Unable to load security status');
                    const alg = data.dataTransformationAlgorithm || {};
                    const ctrl = data.controls || {};
                    const chain = alg.auditHashChain || {};
                    app.openModal('Security & Data Transformation Status', `
                        <div style="display:grid;gap:0.75rem;font-size:0.85rem;">
                          <div style="padding:0.75rem;border:1px solid rgba(16,185,129,0.35);border-radius:8px;background:rgba(16,185,129,0.08);">
                            <strong style="color:#10b981;"><i class="fas fa-shield-check"></i> Active Security Stack</strong>
                            <ul style="margin:0.5rem 0 0 1.1rem;line-height:1.55;">
                              <li><strong>Session Auth:</strong> ${app.esc(ctrl.jwtSessionSigning || '')}</li>
                              <li><strong>CSRF Guard:</strong> ${app.esc(ctrl.csrfProtection || '')}</li>
                              <li><strong>Rate Limiting:</strong> ${app.esc(ctrl.rateLimiting || '')}</li>
                              <li><strong>Input Sanitization:</strong> ${app.esc(ctrl.noSqlAndXssSanitization || '')}</li>
                              <li><strong>HTTP Headers:</strong> ${app.esc(ctrl.securityHeaders || '')}</li>
                            </ul>
                          </div>
                          <div style="padding:0.75rem;border:1px solid rgba(56,189,248,0.35);border-radius:8px;background:rgba(56,189,248,0.08);">
                            <strong style="color:#38bdf8;"><i class="fas fa-lock"></i> Data Transformation Algorithm</strong>
                            <ul style="margin:0.5rem 0 0 1.1rem;line-height:1.55;">
                              <li><strong>At-Rest Encryption:</strong> ${app.esc(alg.atRestEncryption || '')}</li>
                              <li><strong>Blind Indexing:</strong> ${app.esc(alg.blindIndexing || '')}</li>
                              <li><strong>RBAC PII Masking:</strong> ${app.esc(alg.roleBasedPiiMasking || '')}</li>
                              <li><strong>CSV Guard:</strong> ${app.esc(alg.csvInjectionGuard || '')}</li>
                              <li><strong>Payload Integrity:</strong> ${app.esc(alg.payloadIntegrity || '')}</li>
                              <li><strong>Audit Hash Chain:</strong> ${chain.valid ? 'Verified' : 'Tamper Detected'} (${app.fmtNum(chain.checked || 0)} entries)</li>
                            </ul>
                          </div>
                          ${app.state.lastPayloadDigest ? `<div style="font-family:'JetBrains Mono',monospace;font-size:0.72rem;color:#94a3b8;word-break:break-all;">Last Response SHA-256: ${app.esc(app.state.lastPayloadDigest)}</div>` : ''}
                        </div>
                    `);
                } catch (err) {
                    app.openModal('Security Status', `<div class="auth-error">${app.esc(err.message)}</div>`);
                }
            });
        }

        // 15-minute idle session auto-lock
        let idleTimer = null;
        const IDLE_LOCK_MS = 15 * 60 * 1000;
        const resetIdleTimer = () => {
            clearTimeout(idleTimer);
            if (!app.state.user) return;
            idleTimer = setTimeout(async () => {
                try { await fetch('/api/admin/logout', { method: 'POST', credentials: 'same-origin', headers: app.authHeaders() }); } catch {}
                app.state.token = null;
                app.state.csrfToken = null;
                app.state.user = null;
                app.showAuthGate();
            }, IDLE_LOCK_MS);
        };
        ['mousemove', 'keydown', 'click', 'scroll'].forEach((evt) => document.addEventListener(evt, resetIdleTimer, { passive: true }));

        // Check existing session cookie
        try {
            const res = await fetch('/api/admin/verify-session', { credentials: 'same-origin' });
            if (res.ok) {
                const data = await res.json();
                if (data.authenticated) {
                    app.state.csrfToken = data.csrfToken || null;
                    app.state.user = data.user;
                    app.state.role = data.role;
                    app.state.permissions = data.permissions || [];
                    app.showShell();
                    resetIdleTimer();
                    return;
                }
            }
        } catch { /* ignore */ }
        app.showAuthGate();
    });
})();
