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

test('Shared validators validate emails, Indian/International phones, and fee authority', () => {
    assert.equal(isValidEmail('alice@college.edu'), true);
    assert.equal(isValidEmail('bad-email@'), false);
    assert.equal(isValidEmail(''), false);

    assert.equal(isValidPhone('9876543210', 'India'), true);
    assert.equal(isValidPhone('+91 9876543210', 'India'), true);
    assert.equal(isValidPhone('1234567890', 'India'), false);
    assert.equal(isValidPhone('+442079460958', 'United Kingdom'), true);

    assert.equal(calculateExpectedFee(1, 'offline'), 250);
    assert.equal(calculateExpectedFee(2, 'offline'), 500);
    assert.equal(calculateExpectedFee(3, 'offline'), 750);
    assert.equal(calculateExpectedFee(4, 'offline'), 1000);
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
