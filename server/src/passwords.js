'use strict';

/* Password storage: Node's built-in scrypt (no extra dependency).
   Stored format:  scrypt$<saltHex>$<hashHex>
   Plaintext passwords found in older data are migrated to this format
   on store load (see store.js) and the seed creates hashes directly. */

const crypto = require('crypto');

const KEYLEN = 64;

function hashPassword(plain) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(plain), salt, KEYLEN).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

function isHashed(stored) {
  return typeof stored === 'string' && stored.startsWith('scrypt$');
}

function verifyPassword(plain, stored) {
  if (stored == null) return false;
  if (!isHashed(stored)) {
    // Legacy plaintext (only reachable before the load-time migration runs).
    return String(plain) === String(stored);
  }
  const [, salt, hashHex] = stored.split('$');
  if (!salt || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(String(plain), salt, expected.length);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

/* Password policy (Phase 2 security, DP-H).
   STAFF accounts (Super Admin / HOD / Teacher): at least 8
   characters with at least one letter and one digit — enforced at
   account creation and at every password change/reset. Existing
   passwords are NOT touched: they keep working until the owner
   changes them, at which point the new one must meet the policy
   (nobody is locked out by this rule).
   STUDENT accounts: unchanged — at least 6 characters.
   Messages are bilingual (English + Roman Urdu) so every staff
   member understands exactly what to fix. */
const STAFF_PASSWORD_ERROR = 'Staff password must be at least 8 characters long and include at least one letter and one number (e.g. College2026). / Staff password kam az kam 8 characters ka ho, aur us me ek letter aur ek number lazmi ho (masalan College2026).';
const STUDENT_PASSWORD_ERROR = 'Password must be at least 6 characters long.';

function staffPasswordError(plain) {
  const p = String(plain || '');
  if (p.length < 8 || !/[A-Za-z]/.test(p) || !/\d/.test(p)) return STAFF_PASSWORD_ERROR;
  return null;
}

function studentPasswordError(plain) {
  if (String(plain || '').length < 6) return STUDENT_PASSWORD_ERROR;
  return null;
}

module.exports = {
  hashPassword, isHashed, verifyPassword,
  staffPasswordError, studentPasswordError,
  STAFF_PASSWORD_ERROR, STUDENT_PASSWORD_ERROR,
};
