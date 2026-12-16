'use strict';

const crypto = require('crypto');
const { getMessageEncryptionKey, getOtpSalt } = require('../config/env');

const MESSAGE_ENCRYPTION_PREFIX = 'v1:';

function getMessageCryptoKeyBuffer() {
    const rawKey = getMessageEncryptionKey();
    return crypto.createHash('sha256').update(String(rawKey).trim()).digest();
}

function encryptMessagePayload(plainText) {
    if (plainText === null || plainText === undefined) return '';
    const textStr = String(plainText);
    const key = getMessageCryptoKeyBuffer();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    let encrypted = cipher.update(textStr, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    const tag = cipher.getAuthTag().toString('hex');
    return `${MESSAGE_ENCRYPTION_PREFIX}${iv.toString('hex')}:${tag}:${encrypted}`;
}

function decryptMessagePayload(storedText) {
    if (!storedText || typeof storedText !== 'string') return '';
    if (!storedText.startsWith(MESSAGE_ENCRYPTION_PREFIX)) {
        return storedText;
    }
    try {
        const parts = storedText.substring(MESSAGE_ENCRYPTION_PREFIX.length).split(':');
        if (parts.length !== 3) return '[Encrypted message unavailable]';
        const [ivHex, tagHex, cipherHex] = parts;
        const key = getMessageCryptoKeyBuffer();
        const iv = Buffer.from(ivHex, 'hex');
        const tag = Buffer.from(tagHex, 'hex');
        const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
        decipher.setAuthTag(tag);
        let decrypted = decipher.update(cipherHex, 'hex', 'utf8');
        decrypted += decipher.final('utf8');
        return decrypted;
    } catch {
        return '[Encrypted message - Decryption unavailable]';
    }
}

function hashOtp(identifier, rawOtp, purpose = 'default') {
    const salt = getOtpSalt();
    const cleanId = String(identifier || '').trim().toLowerCase();
    const cleanPurpose = String(purpose || 'default').trim().toLowerCase();
    return crypto
        .createHmac('sha256', salt)
        .update(`${cleanPurpose}:${cleanId}:${String(rawOtp || '').trim()}`)
        .digest('hex');
}

function generateSecureOtp() {
    return crypto.randomInt(100000, 1000000).toString();
}

function sha256Hex(value) {
    return crypto.createHash('sha256').update(String(value || '')).digest('hex');
}

function timingSafeEqualHex(aHex, bHex) {
    if (typeof aHex !== 'string' || typeof bHex !== 'string' || aHex.length === 0 || aHex.length !== bHex.length) {
        return false;
    }
    try {
        const aBuf = Buffer.from(aHex, 'hex');
        const bBuf = Buffer.from(bHex, 'hex');
        return aBuf.length > 0 && aBuf.length === bBuf.length && crypto.timingSafeEqual(aBuf, bBuf);
    } catch {
        return false;
    }
}

function timingSafeEqualStr(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string') return false;
    const aBuf = Buffer.from(a, 'utf8');
    const bBuf = Buffer.from(b, 'utf8');
    return aBuf.length === bBuf.length && crypto.timingSafeEqual(aBuf, bBuf);
}

function buildOdVerificationHash({ referenceId, teamId, rosterSnapshot }) {
    const normalizedRoster = typeof rosterSnapshot === 'string'
        ? rosterSnapshot
        : JSON.stringify(rosterSnapshot || []);
    return crypto
        .createHmac('sha256', getOtpSalt())
        .update(`${referenceId}|${teamId}|${normalizedRoster}`)
        .digest('hex');
}

function deriveV2KeyCandidates() {
    const rawSecrets = [
        process.env.ENCRYPTION_MASTER_KEY,
        getMessageEncryptionKey(),
        process.env.JWT_SECRET
    ].map((s) => String(s || '').trim()).filter(Boolean);

    const uniqueSecrets = [...new Set(rawSecrets)];
    const keys = [];
    const salts = ['xploitx-at-rest-v2', 'xploitx-2027-v2', 'xploitx-2027', 'k1', ''];
    const infos = ['aes-256-gcm', 'xploitx-encryption-k1', 'field-encryption', 'data-at-rest', ''];

    for (const secret of uniqueSecrets) {
        const ikms = [Buffer.from(secret, 'utf8'), crypto.createHash('sha256').update(secret).digest()];
        if (/^[0-9a-f]{64}$/i.test(secret)) ikms.push(Buffer.from(secret, 'hex'));
        for (const ikm of ikms) {
            for (const salt of salts) {
                for (const info of infos) {
                    try {
                        const derived = crypto.hkdfSync('sha256', ikm, Buffer.from(salt, 'utf8'), Buffer.from(info, 'utf8'), 32);
                        keys.push(Buffer.from(derived));
                    } catch { /* ignore */ }
                }
            }
        }
        keys.push(crypto.createHash('sha256').update(secret).digest());
    }
    return keys;
}

function decodeEncodedPart(str) {
    if (/^[0-9a-f]+$/i.test(str) && str.length % 2 === 0) {
        return Buffer.from(str, 'hex');
    }
    if (/[-_]/.test(str)) {
        return Buffer.from(str, 'base64url');
    }
    return Buffer.from(str, 'base64');
}

function decryptAtRest(value) {
    if (value === null || value === undefined) return '';
    const str = String(value).trim();
    if (!str) return '';
    if (str.startsWith(MESSAGE_ENCRYPTION_PREFIX)) {
        return decryptMessagePayload(str);
    }
    if (!str.startsWith('v2:')) {
        return str;
    }
    const parts = str.split(':');
    if (parts.length < 5) return str;
    const iv = decodeEncodedPart(parts[2]);
    const tag = decodeEncodedPart(parts[3]);
    const cipherBuf = decodeEncodedPart(parts.slice(4).join(':'));
    if (iv.length < 12 || tag.length !== 16) return str;

    const aads = [null, 'v2:k1', 'v2', 'k1'];
    for (const key of deriveV2KeyCandidates()) {
        for (const aad of aads) {
            try {
                const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
                if (aad !== null) decipher.setAAD(Buffer.from(aad, 'utf8'));
                decipher.setAuthTag(tag);
                return Buffer.concat([decipher.update(cipherBuf), decipher.final()]).toString('utf8');
            } catch {
                // Try next candidate
            }
        }
    }
    return str;
}

module.exports = {
    MESSAGE_ENCRYPTION_PREFIX,
    encryptMessagePayload,
    decryptMessagePayload,
    decryptAtRest,
    hashOtp,
    generateSecureOtp,
    sha256Hex,
    timingSafeEqualHex,
    timingSafeEqualStr,
    buildOdVerificationHash
};
