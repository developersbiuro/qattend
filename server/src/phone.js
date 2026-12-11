/* Pakistani mobile numbers — one canonical shape everywhere.
   Owner (2026-12-11): "phone number ka format bhi laga do".
   Stored format: 03XX-XXXXXXX (e.g. 0303-6253428) — the shape the
   seed data already used. Inputs in any common form (+92…, 92…,
   0092…, 03xxxxxxxxx, 3xxxxxxxxx, with spaces/dashes) normalize to
   it. A valid PK mobile is 03 followed by 9 digits. The client twin
   is client/src/phone.js — keep the two in step. */

function digitsOf(raw) {
  return String(raw ?? '').replace(/\D/g, '');
}

/* Any accepted input form → 11 local digits '03XXXXXXXXX', or ''
   when it cannot be a valid Pakistani mobile. */
function normalizePkMobile(raw) {
  let d = digitsOf(raw);
  if (d.startsWith('0092')) d = `0${d.slice(4)}`; // 00923xx… → 03xx…
  else if (d.startsWith('92') && d.length === 12) d = `0${d.slice(2)}`; // 923xx… → 03xx…
  else if (d.length === 10 && d.startsWith('3')) d = `0${d}`; // 3xxxxxxxxx → 03xxxxxxxxx
  if (!/^03\d{9}$/.test(d)) return '';
  return d;
}

function isValidPkMobile(raw) {
  return normalizePkMobile(raw) !== '';
}

/* Canonical stored/display form '03XX-XXXXXXX', or '' when invalid. */
function canonicalPkPhone(raw) {
  const d = normalizePkMobile(raw);
  return d ? `${d.slice(0, 4)}-${d.slice(4)}` : '';
}

/* Display form: canonical when the number is a valid PK mobile,
   otherwise the value as stored (legacy records are never hidden
   or mangled), '' when empty. */
function formatPkPhone(raw) {
  const v = String(raw ?? '').trim();
  if (!v) return '';
  return canonicalPkPhone(v) || v;
}

const PHONE_ERROR = 'Phone number theek nahi hai — 03XX-XXXXXXX format me likhein (11 digits, e.g. 0303-6253428).';

module.exports = { normalizePkMobile, isValidPkMobile, canonicalPkPhone, formatPkPhone, PHONE_ERROR };
