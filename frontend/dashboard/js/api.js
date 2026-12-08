'use strict';

window.OpsApp = window.OpsApp || {};

window.OpsApp.state = {
    token: null,
    csrfToken: null,
    lastPayloadDigest: null,
    lastPayloadSignature: null,
    user: null,
    role: null,
    permissions: [],
    activeModule: 'overview',
    preset: 'last30',
    startDate: '',
    endDate: '',
    regPage: 1,
    regScope: 'ALL',
    regStatus: 'ALL',
    regSearch: '',
    sponsorPage: 1,
    sponsorStatus: 'ALL',
    sponsorSearch: '',
    taskView: 'list',
    taskDept: 'ALL',
    taskStatus: 'ALL',
    taskSearch: ''
};

window.OpsApp.esc = function (str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
};

window.OpsApp.fmtNum = (n) => Number(n || 0).toLocaleString('en-IN');
window.OpsApp.fmtInr = (n) => '₹' + Number(n || 0).toLocaleString('en-IN');
window.OpsApp.todayIst = () => new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);

window.OpsApp.hasPerm = function (perm) {
    const perms = window.OpsApp.state.permissions || [];
    return perms.includes('*') || perms.includes(perm);
};

window.OpsApp.getCsrfToken = function () {
    if (window.OpsApp.state.csrfToken) return window.OpsApp.state.csrfToken;
    const match = document.cookie.match(/(?:^|;\s*)XPLOITX_CSRF=([^;]+)/);
    return match ? decodeURIComponent(match[1]) : '';
};

window.OpsApp.authHeaders = function () {
    const headers = { 'X-Requested-With': 'XMLHttpRequest' };
    if (window.OpsApp.state.token) {
        headers['Authorization'] = 'Bearer ' + window.OpsApp.state.token;
    }
    const csrf = window.OpsApp.getCsrfToken();
    if (csrf) {
        headers['X-CSRF-Token'] = csrf;
    }
    return headers;
};

window.OpsApp.api = async function (path, options = {}) {
    const headers = {
        ...window.OpsApp.authHeaders(),
        ...(options.headers || {})
    };
    if (options.body && typeof options.body === 'object' && !(options.body instanceof FormData)) {
        headers['Content-Type'] = 'application/json';
        options.body = JSON.stringify(options.body);
    }
    const res = await fetch(`/api/operations${path}`, {
        credentials: 'same-origin',
        ...options,
        headers
    });
    if (res.status === 401) {
        window.OpsApp.showAuthGate();
        throw new Error('Session expired. Please sign in again.');
    }
    if (!res.ok) {
        let msg = `Request failed (${res.status})`;
        try { const j = await res.json(); if (j && j.error) msg = j.error; } catch {}
        throw new Error(msg);
    }
    const digest = res.headers.get('X-Payload-Digest');
    const sig = res.headers.get('X-Payload-Signature');
    if (digest) window.OpsApp.state.lastPayloadDigest = digest;
    if (sig) window.OpsApp.state.lastPayloadSignature = sig;
    const ct = res.headers.get('content-type') || '';
    return ct.includes('application/json') ? res.json() : res;
};

window.OpsApp.dateQuery = function () {
    const s = window.OpsApp.state;
    const qp = new URLSearchParams({ preset: s.preset });
    if (s.preset === 'custom' && s.startDate && s.endDate) {
        qp.set('startDate', s.startDate);
        qp.set('endDate', s.endDate);
    }
    return qp;
};

window.OpsApp.downloadFile = async function (url, filename) {
    const res = await fetch(url, { credentials: 'same-origin', headers: window.OpsApp.authHeaders() });
    if (!res.ok) {
        let msg = `Download failed (${res.status})`;
        try { const j = await res.json(); if (j && j.error) msg = j.error; } catch {}
        alert(msg);
        return;
    }
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
};
