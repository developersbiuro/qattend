/* Pakistani mobile numbers — one canonical shape everywhere.
   Owner (2026-12-11): "phone number ka format bhi laga do".
   Stored/display format: 03XX-XXXXXXX (e.g. 0303-6253428).
   The server twin is server/src/phone.js — keep the two in step. */

function digitsOf(raw) {
  return String(raw ?? '').replace(/\D/g, '');
}

/* Any accepted input form → 11 local digits '03XXXXXXXXX', or ''
   when it cannot be a valid Pakistani mobile. */
export function normalizePkMobile(raw) {
  let d = digitsOf(raw);
  if (d.startsWith('0092')) d = `0${d.slice(4)}`; // 00923xx… → 03xx…
  else if (d.startsWith('92') && d.length === 12) d = `0${d.slice(2)}`; // 923xx… → 03xx…
  else if (d.length === 10 && d.startsWith('3')) d = `0${d}`; // 3xxxxxxxxx → 03xxxxxxxxx
  if (!/^03\d{9}$/.test(d)) return '';
  return d;
}

export function isValidPkMobile(raw) {
  return normalizePkMobile(raw) !== '';
}

/* Canonical stored/display form '03XX-XXXXXXX', or '' when invalid. */
export function canonicalPkPhone(raw) {
  const d = normalizePkMobile(raw);
  return d ? `${d.slice(0, 4)}-${d.slice(4)}` : '';
}

/* Display form: canonical when valid, otherwise the value as stored
   (legacy records stay visible), '' when empty. */
export function formatPkPhone(raw) {
  const v = String(raw ?? '').trim();
  if (!v) return '';
  return canonicalPkPhone(v) || v;
}

/* While-typing formatter for phone inputs: keeps digits only,
   converts a pasted +92 / 0092 number to the local 03… form, caps
   at 11 digits and inserts the dash after the 4th digit, so the
   field always reads 03XX-XXXXXXX as the user types. */
export function formatPhoneInput(raw) {
  let d = digitsOf(raw);
  if (d.startsWith('0092')) d = `0${d.slice(4)}`;
  else if (d.startsWith('92') && d.length > 10) d = `0${d.slice(2)}`;
  else if (d.length === 10 && d.startsWith('3')) d = `0${d}`;
  d = d.slice(0, 11);
  return d.length > 4 ? `${d.slice(0, 4)}-${d.slice(4)}` : d;
}

export const PHONE_ERROR = 'Phone number theek nahi hai — 03XX-XXXXXXX format me likhein (11 digits, e.g. 0303-6253428).';
export const PHONE_PLACEHOLDER = '03XX-XXXXXXX';
