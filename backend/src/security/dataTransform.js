'use strict';

const crypto = require('crypto');
const { ROLES } = require('../../../shared/constants');
const { getJwtSecret, getOtpSalt } = require('../config/env');
const {
    encryptMessagePayload,
    decryptMessagePayload,
    sha256Hex,
    timingSafeEqualHex
} = require('./crypto');
const { sanitizeCleanText, sanitizeNoSqlInPlace } = require('./sanitize');
const { normalizeRole } = require('./rbac');

const FULL_PII_ROLES = new Set([ROLES.SUPER_ADMIN, ROLES.ADMIN]);

/**
 * Deterministic canonical JSON serialization for cryptographic signing & hashing.
 */
function canonicalStringify(value) {
    if (value === null || value === undefined) return 'null';
    if (typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) {
        return `[${value.map((item) => canonicalStringify(item)).join(',')}]`;
    }
    const keys = Object.keys(value).sort();
    const parts = [];
    for (const k of keys) {
        if (value[k] === undefined) continue;
        parts.push(`${JSON.stringify(k)}:${canonicalStringify(value[k])}`);
    }
    return `{${parts.join(',')}}`;
}

/**
 * Deterministic HMAC-SHA256 blind index for searching/matching sensitive values without storing plaintext.
 */
function computeBlindIndex(value, context = 'default') {
    const normalized = String(value || '').trim().toLowerCase();
    if (!normalized) return '';
    return crypto
        .createHmac('sha256', getOtpSalt())
        .update(`blind:${String(context).toLowerCase()}:${normalized}`)
        .digest('hex');
}

/**
 * Stage 1+2: Normalize and encrypt designated sensitive fields at rest using AES-256-GCM.
 */
function encryptRecordFields(record, fields = []) {
    if (!record || typeof record !== 'object') return record;
    const out = { ...record };
    for (const field of fields) {
        const val = out[field];
        if (val !== undefined && val !== null && String(val).trim() !== '') {
            out[field] = encryptMessagePayload(String(val));
        }
    }
    return out;
}

/**
 * Decrypt designated AES-256-GCM encrypted fields when reading from storage.
 */
function decryptRecordFields(record, fields = []) {
    if (!record || typeof record !== 'object') return record;
    const out = { ...record };
    for (const field of fields) {
        const val = out[field];
        if (typeof val === 'string' && val.startsWith('v1:')) {
            out[field] = decryptMessagePayload(val);
        }
    }
    return out;
}

function maskEmail(email) {
    const clean = String(email || '').trim();
    const atIdx = clean.indexOf('@');
    if (atIdx <= 0) return clean ? '***' : '';
    const local = clean.slice(0, atIdx);
    const domain = clean.slice(atIdx + 1);
    const visible = local.slice(0, Math.min(2, local.length));
    return `${visible}***@${domain}`;
}

function maskPhone(phone) {
    const clean = String(phone || '').trim();
    if (!clean) return '';
    const digits = clean.replace(/\D/g, '');
    if (digits.length <= 4) return '****';
    const prefix = clean.slice(0, Math.min(3, clean.length));
    const suffix = clean.slice(-2);
    return `${prefix}****${suffix}`;
}

/**
 * Stage 3: Role-Based PII Masking & Transformation.
 * Full PII is preserved only for SUPER_ADMIN and ADMIN roles; other authorized roles receive masked PII.
 */
function transformRecordForRole(record, role, options = {}) {
    if (!record || typeof record !== 'object') return record;
    const normalizedRole = normalizeRole(role);
    const allowFullPii = FULL_PII_ROLES.has(normalizedRole);
    const emailFields = options.emailFields || ['email', 'leader_email', 'contact_email'];
    const phoneFields = options.phoneFields || ['phone', 'leader_phone', 'contact_phone'];
    const decryptFields = options.decryptFields || [];

    const out = decryptFields.length ? decryptRecordFields(record, decryptFields) : { ...record };
    if (allowFullPii) return out;

    for (const f of emailFields) {
        if (out[f]) out[f] = maskEmail(out[f]);
    }
    for (const f of phoneFields) {
        if (out[f]) out[f] = maskPhone(out[f]);
    }
    if (Array.isArray(out.members)) {
        out.members = out.members.map((m) => transformRecordForRole(m, role, options));
    }
    return out;
}

function transformDatasetForRole(rows, role, options = {}) {
    if (!Array.isArray(rows)) return [];
    return rows.map((row) => transformRecordForRole(row, role, options));
}

/**
 * Stage 4: Ingestion sanitization & normalization transform for incoming operational payloads.
 */
function normalizeOperationalInput(payload, textFields = []) {
    if (!payload || typeof payload !== 'object') return {};
    const cloned = JSON.parse(JSON.stringify(payload));
    sanitizeNoSqlInPlace(cloned);
    for (const field of textFields) {
        if (typeof cloned[field] === 'string') {
            cloned[field] = sanitizeCleanText(cloned[field], 1000);
        }
    }
    return cloned;
}

/**
 * Stage 5: Tamper-Evident Payload Integrity Digest (SHA-256) & HMAC-SHA256 Signature.
 */
function signPayloadIntegrity(payload) {
    const canonical = typeof payload === 'string' ? payload : canonicalStringify(payload);
    const digest = sha256Hex(canonical);
    const signature = crypto
        .createHmac('sha256', getJwtSecret())
        .update(digest)
        .digest('hex');
    return { digest, signature };
}

function verifyPayloadIntegrity(payload, expectedSignature) {
    if (!expectedSignature || typeof expectedSignature !== 'string') return false;
    const { signature } = signPayloadIntegrity(payload);
    return timingSafeEqualHex(signature, expectedSignature);
}

/**
 * Stage 6: Audit Log Hash-Chain helpers for tamper-evident operational logging.
 */
function computeAuditChainHash({ timestamp, actor, action, details, prevHash = 'GENESIS' }) {
    const material = `${prevHash}|${timestamp}|${actor}|${action}|${details}`;
    return sha256Hex(material);
}

function verifyAuditLogChain(entries = []) {
    if (!Array.isArray(entries) || entries.length === 0) {
        return { valid: true, checked: 0, brokenAt: -1 };
    }
    // Entries are stored newest-first in memory; verify from oldest to newest
    const chronological = [...entries].reverse();
    let expectedPrev = 'GENESIS';
    for (let i = 0; i < chronological.length; i++) {
        const entry = chronological[i];
        if (!entry.entry_hash) {
            expectedPrev = 'GENESIS';
            continue;
        }
        const computed = computeAuditChainHash({
            timestamp: entry.timestamp,
            actor: entry.actor,
            action: entry.action,
            details: entry.details,
            prevHash: entry.prev_hash || expectedPrev
        });
        if (!timingSafeEqualHex(computed, entry.entry_hash)) {
            return { valid: false, checked: i + 1, brokenAt: i };
        }
        expectedPrev = entry.entry_hash;
    }
    return { valid: true, checked: chronological.length, brokenAt: -1 };
}

module.exports = {
    canonicalStringify,
    computeBlindIndex,
    encryptRecordFields,
    decryptRecordFields,
    maskEmail,
    maskPhone,
    transformRecordForRole,
    transformDatasetForRole,
    normalizeOperationalInput,
    signPayloadIntegrity,
    verifyPayloadIntegrity,
    computeAuditChainHash,
    verifyAuditLogChain
};
