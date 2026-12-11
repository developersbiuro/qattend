'use strict';

/* TOTP multi-factor authentication (Phase 2 security, DP-B) —
   RFC 4226 (HOTP) / RFC 6238 (TOTP), implemented on Node's built-in
   crypto only (no extra dependency, same rule as passwords.js).

   - Secrets are 20 random bytes, base32-encoded (the format every
     authenticator app — Google Authenticator, Microsoft
     Authenticator, Authy — accepts via the otpauth:// QR URL or by
     manual entry).
   - Codes are 6 digits, 30-second step, HMAC-SHA1 (the interoperable
     default). Verification accepts the previous, current and next
     step (±30 s clock skew) and reports WHICH counter matched so the
     caller can refuse a replay of the same code inside its window.
   - Recovery codes are single-use fallbacks for a lost phone:
     8 codes of 12 hex characters (48 bits each), shown to the owner
     exactly once at enrolment; only SHA-256 hashes are stored (the
     codes themselves are high-entropy random, so a fast hash is the
     right storage — unlike human passwords, which stay scrypt). */

const crypto = require('crypto');

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Encode(buf) {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

function base32Decode(str) {
  const clean = String(str || '').toUpperCase().replace(/[\s=-]/g, '');
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) return null;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function generateSecret() {
  return base32Encode(crypto.randomBytes(20));
}

const STEP_MS = 30000;

function hotp(secretBase32, counter) {
  const key = base32Decode(secretBase32);
  if (!key || key.length === 0) return null;
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const digest = crypto.createHmac('sha1', key).update(msg).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary = ((digest[offset] & 0x7f) << 24)
    | ((digest[offset + 1] & 0xff) << 16)
    | ((digest[offset + 2] & 0xff) << 8)
    | (digest[offset + 3] & 0xff);
  return String(binary % 1000000).padStart(6, '0');
}

function totp(secretBase32, atMs = Date.now()) {
  return hotp(secretBase32, Math.floor(atMs / STEP_MS));
}

/* Verify a presented code. Returns the matched counter (so the caller
   can store it and refuse the same code twice), or null. Comparison
   is constant-time; a malformed code is simply no match. */
function verifyTotp(secretBase32, code, atMs = Date.now()) {
  const presented = String(code || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(presented)) return null;
  const counter = Math.floor(atMs / STEP_MS);
  for (const delta of [0, -1, 1]) {
    const expected = hotp(secretBase32, counter + delta);
    if (expected
      && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(presented))) {
      return counter + delta;
    }
  }
  return null;
}

function otpauthUrl({ secret, account, issuer = 'RollSync' }) {
  const label = encodeURIComponent(`${issuer}:${account}`);
  const params = new URLSearchParams({
    secret, issuer, algorithm: 'SHA1', digits: '6', period: '30',
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

/* ------------------------- recovery codes ------------------------- */

const RECOVERY_CODE_COUNT = 8;

function normalizeRecoveryCode(code) {
  return String(code || '').toUpperCase().replace(/[^0-9A-F]/g, '');
}

function hashRecoveryCode(code) {
  return crypto.createHash('sha256').update(normalizeRecoveryCode(code)).digest('hex');
}

/* Returns { codes: [plaintext…], hashes: [sha256…] } — the plaintext
   list is shown to the owner once and never stored. */
function generateRecoveryCodes() {
  const codes = [];
  const hashes = [];
  for (let i = 0; i < RECOVERY_CODE_COUNT; i += 1) {
    const raw = crypto.randomBytes(6).toString('hex').toUpperCase(); // 12 hex chars
    const code = `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
    codes.push(code);
    hashes.push(hashRecoveryCode(code));
  }
  return { codes, hashes };
}

/* If `code` matches one of the stored hashes, returns its index (the
   caller removes that hash — single use); otherwise -1. */
function matchRecoveryCode(hashes, code) {
  if (!Array.isArray(hashes) || normalizeRecoveryCode(code).length !== 12) return -1;
  const presented = Buffer.from(hashRecoveryCode(code), 'hex');
  for (let i = 0; i < hashes.length; i += 1) {
    const stored = Buffer.from(String(hashes[i] || ''), 'hex');
    if (stored.length === presented.length && crypto.timingSafeEqual(stored, presented)) return i;
  }
  return -1;
}

module.exports = {
  base32Encode, base32Decode, generateSecret,
  hotp, totp, verifyTotp, otpauthUrl,
  RECOVERY_CODE_COUNT, generateRecoveryCodes, matchRecoveryCode,
  hashRecoveryCode, normalizeRecoveryCode,
};
