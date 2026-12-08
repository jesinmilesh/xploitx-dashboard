'use strict';

const bcrypt = require('bcrypt');
const { isDbMongo, getSqliteDb } = require('../config/database');
const { COOKIE_NAMES } = require('../../../shared/constants');
const { getPermissionsForRole } = require('../security/rbac');
const { generateBase32Secret, buildOtpAuthUri, verifyTotpToken } = require('../security/mfa');
const { getCookieOptions, generateCsrfToken, getCsrfCookieOptions, revokeSessionToken } = require('../security/secrets');
const { verifyAuditLogChain } = require('../security/dataTransform');
const { authenticateOperator, verifyAdminMfaChallenge } = require('../services/authService');
const { AdminUser, ActivityLog } = require('../models/mongooseModels');
const { logActivity } = require('../utils/logger');
const { extractClientIp } = require('../middleware/rateLimiters');
const { loginSchema, mfaVerifySchema, createOperatorSchema } = require('../validators/schemas');

async function adminLogin(req, res) {
    if (!isDbMongo() && !getSqliteDb()) return res.status(503).json({ error: 'Database unavailable.' });
    const parsed = loginSchema.safeParse(req.body || {});
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

    const result = await authenticateOperator({
        username: parsed.data.username,
        password: parsed.data.password,
        totpCode: parsed.data.totpCode,
        ip: extractClientIp(req),
        userAgent: String(req.headers['user-agent'] || ''),
        requiredScope: 'admin'
    });

    if (result.mfaRequired) {
        return res.status(202).json({
            mfaRequired: true,
            mfaMethod: result.mfaMethod,
            challengeToken: result.challengeToken,
            message: result.message
        });
    }
    if (!result.success) return res.status(result.statusCode || 401).json({ error: result.error });

    const csrfToken = generateCsrfToken();
    res.clearCookie(COOKIE_NAMES.ADMIN, { path: '/' });
    res.clearCookie('XPLOITX_CSRF', { path: '/' });
    res.setHeader('Cache-Control', 'private, no-cache, no-store, must-revalidate, max-age=0');
    return res.json({
        success: true,
        token: result.token,
        csrfToken,
        user: result.user,
        role: result.role,
        permissions: getPermissionsForRole(result.role)
    });
}

async function adminVerifyMfa(req, res) {
    if (!isDbMongo() && !getSqliteDb()) return res.status(503).json({ error: 'Database unavailable.' });
    const parsed = mfaVerifySchema.safeParse(req.body || {});
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

    const result = await verifyAdminMfaChallenge({
        challengeToken: parsed.data.challengeToken,
        code: parsed.data.code,
        ip: extractClientIp(req),
        userAgent: String(req.headers['user-agent'] || '')
    });
    if (!result.success) return res.status(result.statusCode || 401).json({ error: result.error });

    const csrfToken = generateCsrfToken();
    res.clearCookie(COOKIE_NAMES.ADMIN, { path: '/' });
    res.clearCookie('XPLOITX_CSRF', { path: '/' });
    res.setHeader('Cache-Control', 'private, no-cache, no-store, must-revalidate, max-age=0');
    return res.json({
        success: true,
        token: result.token,
        csrfToken,
        user: result.user,
        role: result.role,
        permissions: getPermissionsForRole(result.role)
    });
}

async function setupAdminMfa(req, res) {
    if (!isDbMongo() && !getSqliteDb()) return res.status(503).json({ error: 'Database unavailable.' });
    const username = req.user && req.user.username;
    if (!username || username === 'API_KEY_SERVICE') {
        return res.status(400).json({ error: 'Interactive operator account required to configure TOTP MFA.' });
    }

    const action = (req.body && req.body.totpCode) ? 'confirm' : 'init';
    if (action === 'init') {
        const secret = generateBase32Secret(20);
        const otpauthUri = buildOtpAuthUri({ accountName: username, secret });
        if (isDbMongo()) {
            await AdminUser.updateOne({ username_lower: username.toLowerCase() }, { $set: { mfa_secret: secret } });
        } else {
            await getSqliteDb().run('UPDATE admin_users SET mfa_secret = ? WHERE username_lower = ?', [secret, username.toLowerCase()]);
        }
        return res.json({ success: true, secret, otpauthUri, message: 'Scan QR or enter secret in authenticator, then confirm with a 6-digit code.' });
    }

    const op = isDbMongo()
        ? await AdminUser.findOne({ username_lower: username.toLowerCase() }).lean()
        : await getSqliteDb().get('SELECT * FROM admin_users WHERE username_lower = ?', [username.toLowerCase()]);
    if (!op || !op.mfa_secret) return res.status(400).json({ error: 'MFA setup has not been initiated.' });
    if (!verifyTotpToken(op.mfa_secret, req.body.totpCode)) return res.status(400).json({ error: 'Invalid authenticator code.' });

    if (isDbMongo()) {
        await AdminUser.updateOne({ username_lower: username.toLowerCase() }, { $set: { mfa_enabled: true } });
    } else {
        await getSqliteDb().run('UPDATE admin_users SET mfa_enabled = 1 WHERE username_lower = ?', [username.toLowerCase()]);
    }
    await logActivity('ADMIN MFA ENABLED', `Operative "${username}" enabled TOTP MFA`, { actor: username, actorRole: req.user.role });
    return res.json({ success: true, mfaEnabled: true, message: 'TOTP MFA enabled for your administrator account.' });
}

async function adminLogout(req, res) {
    if (req.authToken) await revokeSessionToken(req.authToken);
    res.clearCookie(COOKIE_NAMES.ADMIN, { path: '/' });
    res.clearCookie('XPLOITX_CSRF', { path: '/' });
    return res.json({ success: true, message: 'Signed out cleanly.' });
}

function verifyAdminSession(req, res) {
    const csrfToken = generateCsrfToken();
    res.clearCookie(COOKIE_NAMES.ADMIN, { path: '/' });
    res.clearCookie('XPLOITX_CSRF', { path: '/' });
    return res.json({
        authenticated: true,
        csrfToken,
        user: req.user.username,
        role: req.user.role,
        permissions: getPermissionsForRole(req.user.role)
    });
}

async function listOperators(req, res) {
    if (!isDbMongo() && !getSqliteDb()) return res.status(503).json({ error: 'Database unavailable.' });
    if (isDbMongo()) {
        const docs = await AdminUser.find({}, { password_hash: 0, mfa_secret: 0 }).sort({ created_at: -1 }).lean();
        return res.json({ success: true, operators: docs });
    }
    const rows = await getSqliteDb().all('SELECT id, username, email, role, mfa_enabled, is_active, last_login_at, created_at FROM admin_users ORDER BY id DESC');
    return res.json({ success: true, operators: rows });
}

async function createOperator(req, res) {
    if (!isDbMongo() && !getSqliteDb()) return res.status(503).json({ error: 'Database unavailable.' });
    const parsed = createOperatorSchema.safeParse(req.body || {});
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

    const { username, email, role, password } = parsed.data;
    const usernameLower = username.toLowerCase();
    const passwordHash = await bcrypt.hash(password, 12);

    if (isDbMongo()) {
        const dup = await AdminUser.findOne({ username_lower: usernameLower }).lean();
        if (dup) return res.status(409).json({ error: 'Operator username already exists.' });
        await AdminUser.create({ username, username_lower: usernameLower, email: email || null, role, password_hash: passwordHash, is_active: true });
    } else {
        const db = getSqliteDb();
        const dup = await db.get('SELECT id FROM admin_users WHERE username_lower = ?', [usernameLower]);
        if (dup) return res.status(409).json({ error: 'Operator username already exists.' });
        await db.run(
            `INSERT INTO admin_users (username, username_lower, email, role, password_hash, is_active) VALUES (?, ?, ?, ?, ?, 1)`,
            [username, usernameLower, email || null, role, passwordHash]
        );
    }

    await logActivity('OPERATOR CREATED', `Created operator "${username}" with role "${role}"`, {
        actor: req.user.username, actorRole: req.user.role, ip: extractClientIp(req)
    });
    return res.status(201).json({ success: true, username, role });
}

async function getActivityLogsAdmin(req, res) {
    if (!isDbMongo() && !getSqliteDb()) return res.status(503).json({ error: 'Database unavailable.' });
    if (isDbMongo()) {
        const logs = await ActivityLog.find({}).sort({ created_at: -1 }).limit(300).lean();
        return res.json({ success: true, logs });
    }
    const logs = await getSqliteDb().all('SELECT * FROM activity_logs ORDER BY id DESC LIMIT 300');
    return res.json({ success: true, logs });
}

async function getSecurityStatus(req, res) {
    const chainStatus = verifyAuditLogChain(global.__xploitxMemoryLogs || []);
    return res.json({
        success: true,
        operator: {
            username: req.user && req.user.username,
            role: req.user && req.user.role,
            mfaVerified: Boolean(req.user && req.user.mfaVerified)
        },
        controls: {
            jwtSessionSigning: 'HS256 + JTI Revocation Store',
            csrfProtection: 'Double-Submit XPLOITX_CSRF + Origin Validation',
            rateLimiting: 'Brute-force & Write Rate Limiters Active',
            noSqlAndXssSanitization: 'In-Place Sanitizer + Strict Zod Schemas',
            securityHeaders: 'Helmet CSP, HSTS, X-Frame-Options DENY, No-Sniff, No-Store'
        },
        dataTransformationAlgorithm: {
            atRestEncryption: 'AES-256-GCM (96-bit random IV + 128-bit Auth Tag)',
            blindIndexing: 'Deterministic HMAC-SHA256',
            roleBasedPiiMasking: 'Active (Full PII restricted to super_admin/admin)',
            csvInjectionGuard: 'CWE-1236 Formula Neutralization',
            payloadIntegrity: 'Canonical JSON + SHA-256 Digest + HMAC-SHA256 Signature',
            auditHashChain: chainStatus
        }
    });
}

module.exports = {
    adminLogin,
    adminVerifyMfa,
    setupAdminMfa,
    adminLogout,
    verifyAdminSession,
    listOperators,
    createOperator,
    getActivityLogsAdmin,
    getSecurityStatus
};
