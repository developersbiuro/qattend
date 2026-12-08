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

module.exports = { hashPassword, isHashed, verifyPassword };
