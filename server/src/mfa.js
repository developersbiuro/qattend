'use strict';

/* Email-OTP multi-factor authentication (Phase 2 security, DP-B;
   owner 2026-12-11: "authenticator app wala chakkar khatam kr do" —
   no authenticator app, no QR code, no secret key; the second
   factor is a plain 6-digit OTP emailed to the account's address).

   - OTPs are 6 digits from crypto.randomInt, valid 10 minutes,
     single-use, with a per-code attempt limit enforced by the
     caller. Only a scrypt hash is stored (passwords.js format) —
     a leaked database cannot be brute-forced for a live code
     inside its 10-minute window.
   - Recovery codes are single-use fallbacks for a lost mailbox:
     8 codes of 12 hex characters (48 bits each), shown to the owner
     exactly once at enrolment; only SHA-256 hashes are stored (the
     codes themselves are high-entropy random, so a fast hash is the
     right storage — unlike human passwords, which stay scrypt).

   The old TOTP implementation is gone. Accounts enrolled under it
   are migrated by the caller (index.js): TOTP is switched off and
   the owner is prompted to enrol email OTP — login is never blocked
   by the migration. */

const crypto = require('crypto');
const { hashPassword, verifyPassword } = require('./passwords');

const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const OTP_RESEND_COOLDOWN_MS = 60 * 1000;

function generateOtp() {
  return String(crypto.randomInt(0, 1000000)).padStart(6, '0');
}

function hashOtp(code) {
  return hashPassword(String(code || '').trim());
}

/* Constant-shape check: a malformed code is simply no match. */
function verifyOtp(code, storedHash) {
  const presented = String(code || '').trim();
  if (!/^\d{6}$/.test(presented) || !storedHash) return false;
  return verifyPassword(presented, storedHash);
}

/* "developersbiuro@gmail.com" → "de***@gmail.com" — enough for the
   owner to recognise his mailbox on the login screen, not enough
   for a stranger who guessed the password to learn the address. */
function maskEmail(email) {
  const e = String(email || '').trim();
  const at = e.indexOf('@');
  if (at <= 0) return '';
  const local = e.slice(0, at);
  const shown = local.slice(0, Math.min(2, local.length));
  return `${shown}***@${e.slice(at + 1)}`;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function isValidEmail(email) {
  return EMAIL_RE.test(String(email || '').trim());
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
  OTP_TTL_MS, OTP_MAX_ATTEMPTS, OTP_RESEND_COOLDOWN_MS,
  generateOtp, hashOtp, verifyOtp,
  maskEmail, isValidEmail,
  RECOVERY_CODE_COUNT, generateRecoveryCodes, matchRecoveryCode,
  hashRecoveryCode, normalizeRecoveryCode,
};
