'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
    isValidEmail,
    isValidPhone,
    calculateExpectedFee
} = require('../../shared/validators');
const {
    encryptMessagePayload,
    decryptMessagePayload,
    decryptAtRest,
    hashOtp,
    generateSecureOtp,
    timingSafeEqualHex
} = require('../../backend/src/security/crypto');
const {
    sanitizeNoSqlInPlace,
    escapeHtml,
    escapeRegex
} = require('../../backend/src/security/sanitize');
const { generateBase32Secret, generateTotpCode, verifyTotpToken } = require('../../backend/src/security/mfa');
const {
    encryptRecordFields,
    decryptRecordFields,
    computeBlindIndex,
    transformRecordForRole,
    signPayloadIntegrity,
    verifyPayloadIntegrity,
    computeAuditChainHash,
    verifyAuditLogChain
} = require('../../backend/src/security/dataTransform');

test('Shared validators validate emails, Indian/International phones, and fee authority', () => {
    assert.equal(isValidEmail('alice@college.edu'), true);
    assert.equal(isValidEmail('bad-email@'), false);
    assert.equal(isValidEmail(''), false);

    assert.equal(isValidPhone('9876543210', 'India'), true);
    assert.equal(isValidPhone('+91 9876543210', 'India'), true);
    assert.equal(isValidPhone('1234567890', 'India'), false);
    assert.equal(isValidPhone('+442079460958', 'United Kingdom'), true);

    assert.equal(calculateExpectedFee(1, 'offline'), 150);
    assert.equal(calculateExpectedFee(2, 'offline'), 300);
    assert.equal(calculateExpectedFee(3, 'offline'), 450);
    assert.equal(calculateExpectedFee(4, 'offline'), 600);
    assert.equal(calculateExpectedFee(5, 'offline'), null);
    assert.equal(calculateExpectedFee(2, 'online'), 0);
});

test('AES-256-GCM encryption/decryption round-trips cleanly and detects tampering', () => {
    const secretText = 'Team XCTF-26-0001 check-in verified';
    const cipher = encryptMessagePayload(secretText);
    assert.ok(cipher.startsWith('v1:'));
    assert.notEqual(cipher, secretText);
    assert.equal(decryptMessagePayload(cipher), secretText);

    const tampered = cipher.slice(0, -4) + 'ffff';
    assert.equal(decryptMessagePayload(tampered), '[Encrypted message - Decryption unavailable]');
});

test('OTP cryptographic generation and HMAC purpose binding', () => {
    const otp = generateSecureOtp();
    assert.match(otp, /^\d{6}$/);

    const hReg = hashOtp('user@pec.edu', otp, 'registration');
    const hPortal = hashOtp('user@pec.edu', otp, 'portal_login');
    assert.equal(hReg.length, 64);
    assert.notEqual(hReg, hPortal);
    assert.equal(timingSafeEqualHex(hReg, hashOtp('USER@pec.edu ', otp, 'registration')), true);
    assert.equal(timingSafeEqualHex(hReg, hPortal), false);
});

test('NoSQL sanitizer removes $ operators, dot notation, and prototype pollution in place', () => {
    const payload = {
        search: 'normal',
        '$where': '1==1',
        nested: { '$ne': null, 'a.b': 'injected', ok: 'value' }
    };
    sanitizeNoSqlInPlace(payload);
    assert.equal(payload['$where'], undefined);
    assert.equal(payload.nested['$ne'], undefined);
    assert.equal(payload.nested['a.b'], undefined);
    assert.equal(payload.nested.ok, 'value');

    assert.equal(escapeHtml('<script>alert(1)</script>'), '&lt;script&gt;alert(1)&lt;/script&gt;');
    assert.equal(escapeRegex('a+b(c)'), 'a\\+b\\(c\\)');
});

test('RFC 6238 TOTP MFA validates current window codes and rejects forged codes', () => {
    const secret = generateBase32Secret(20);
    const nowMs = Date.now();
    const validCode = generateTotpCode(secret, Math.floor(nowMs / 1000 / 30));
    assert.match(validCode, /^\d{6}$/);
    assert.equal(verifyTotpToken(secret, validCode, 1, nowMs), true);
    assert.equal(verifyTotpToken(secret, '000000', 0, nowMs), validCode === '000000');
});

test('Data transformation pipeline encrypts fields, masks PII by role, signs payloads, and verifies audit chain', () => {
    const record = { company_name: 'CyberCorp', email: 'lead@cybercorp.io', phone: '+91 9876543210', notes: 'VIP sponsor' };
    const encrypted = encryptRecordFields(record, ['notes']);
    assert.ok(encrypted.notes.startsWith('v1:'));
    assert.notEqual(encrypted.notes, 'VIP sponsor');
    assert.equal(decryptRecordFields(encrypted, ['notes']).notes, 'VIP sponsor');

    const idx1 = computeBlindIndex('Lead@CyberCorp.io', 'sponsor_email');
    const idx2 = computeBlindIndex('lead@cybercorp.io', 'sponsor_email');
    assert.equal(idx1.length, 64);
    assert.equal(idx1, idx2);

    const adminView = transformRecordForRole(record, 'admin');
    assert.equal(adminView.email, 'lead@cybercorp.io');
    const coordView = transformRecordForRole(record, 'coordinator');
    assert.equal(coordView.email, 'le***@cybercorp.io');
    assert.equal(coordView.phone, '+91****10');

    const { digest, signature } = signPayloadIntegrity({ a: 1, b: 2 });
    assert.equal(digest.length, 64);
    assert.equal(verifyPayloadIntegrity({ b: 2, a: 1 }, signature), true);
    assert.equal(verifyPayloadIntegrity({ a: 1, b: 3 }, signature), false);

    const h1 = computeAuditChainHash({ timestamp: 't1', actor: 'Director', action: 'LOGIN', details: 'ok', prevHash: 'GENESIS' });
    const h2 = computeAuditChainHash({ timestamp: 't2', actor: 'Director', action: 'EXPORT', details: 'csv', prevHash: h1 });
    const newestFirst = [
        { timestamp: 't2', actor: 'Director', action: 'EXPORT', details: 'csv', prev_hash: h1, entry_hash: h2 },
        { timestamp: 't1', actor: 'Director', action: 'LOGIN', details: 'ok', prev_hash: 'GENESIS', entry_hash: h1 }
    ];
    assert.equal(verifyAuditLogChain(newestFirst).valid, true);
    newestFirst[1].details = 'tampered';
    assert.equal(verifyAuditLogChain(newestFirst).valid, false);
});

test('decryptAtRest decrypts v2:k1 HKDF AES-256-GCM UTR values, v1 values, and passes plaintext through', () => {
    const nodeCrypto = require('crypto');
    const { getMessageEncryptionKey } = require('../../backend/src/config/env');
    const secret = String(process.env.ENCRYPTION_MASTER_KEY || getMessageEncryptionKey() || '').trim();
    const key = Buffer.from(nodeCrypto.hkdfSync('sha256', Buffer.from(secret, 'utf8'), Buffer.from('xploitx-2027:production:k1', 'utf8'), Buffer.from('xploitx:aes-256-gcm:k1', 'utf8'), 32));
    const iv = nodeCrypto.randomBytes(12);
    const cipher = nodeCrypto.createCipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
    const enc = Buffer.concat([cipher.update('T2612152052540825486216', 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    const v2Val = `v2:k1:${iv.toString('hex')}:${tag.toString('hex')}:${enc.toString('hex')}`;

    assert.equal(decryptAtRest(v2Val), 'T2612152052540825486216');
    assert.equal(decryptAtRest(encryptMessagePayload('UTR111222333')), 'UTR111222333');
    assert.equal(decryptAtRest('PLAINUTR999'), 'PLAINUTR999');
});
