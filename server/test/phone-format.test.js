'use strict';

/* Unit tests for the Pakistani phone format (owner 2026-12-11:
   "phone number ka format bhi laga do") — server helper, client
   helper + typing formatter, and the WhatsApp href staying correct
   for canonical and legacy stored formats. */

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const serverPhone = require('../src/phone');

const loadClient = () => import(pathToFileURL(path.join(__dirname, '..', '..', 'client', 'src', 'phone.js')).href);
const loadWhatsApp = () => import(pathToFileURL(path.join(__dirname, '..', '..', 'client', 'src', 'whatsapp.js')).href);

const VALID_FORMS = [
  '0303-6253428', '03036253428', '0303 6253428', '+92 303 6253428',
  '+923036253428', '923036253428', '00923036253428', '3036253428',
];
const INVALID_FORMS = [
  '', null, undefined, '12345', '042-35781234', '0303-625342',
  '030362534289', 'abcdefghijk', '+1 555 123 4567', '02036253428',
  '0303-62534a8', '0091 3036253428',
];

test('phone-format: server normalize/canonical/validate', () => {
  for (const raw of VALID_FORMS) {
    assert.equal(serverPhone.normalizePkMobile(raw), '03036253428', String(raw));
    assert.equal(serverPhone.canonicalPkPhone(raw), '0303-6253428', String(raw));
    assert.equal(serverPhone.isValidPkMobile(raw), true, String(raw));
  }
  for (const raw of INVALID_FORMS) {
    assert.equal(serverPhone.normalizePkMobile(raw), '', String(raw));
    assert.equal(serverPhone.canonicalPkPhone(raw), '', String(raw));
    assert.equal(serverPhone.isValidPkMobile(raw), false, String(raw));
  }
  // Display: canonical when valid, legacy value untouched, '' when empty.
  assert.equal(serverPhone.formatPkPhone('923036253428'), '0303-6253428');
  assert.equal(serverPhone.formatPkPhone('042-35781234'), '042-35781234');
  assert.equal(serverPhone.formatPkPhone(''), '');
  assert.equal(serverPhone.formatPkPhone(null), '');
});

test('phone-format: client helper matches server + typing formatter', async () => {
  const c = await loadClient();
  for (const raw of VALID_FORMS) assert.equal(c.canonicalPkPhone(raw), '0303-6253428', String(raw));
  for (const raw of INVALID_FORMS) assert.equal(c.canonicalPkPhone(raw), '', String(raw));
  // While typing: dash appears after the 4th digit, capped at 11.
  assert.equal(c.formatPhoneInput(''), '');
  assert.equal(c.formatPhoneInput('0'), '0');
  assert.equal(c.formatPhoneInput('0303'), '0303');
  assert.equal(c.formatPhoneInput('03036'), '0303-6');
  assert.equal(c.formatPhoneInput('03036253428'), '0303-6253428');
  assert.equal(c.formatPhoneInput('03036253428999'), '0303-6253428');
  // Pasted international forms convert to the local shape.
  assert.equal(c.formatPhoneInput('+92 303 6253428'), '0303-6253428');
  assert.equal(c.formatPhoneInput('00923036253428'), '0303-6253428');
  assert.equal(c.formatPhoneInput('923036253428'), '0303-6253428');
  // Junk characters never enter the field.
  assert.equal(c.formatPhoneInput('03a03-625x3428'), '0303-6253428');
});

test('phone-format: WhatsApp href correct for canonical + legacy formats', async () => {
  const { waMeLink } = await loadWhatsApp();
  for (const raw of [...VALID_FORMS, '0303-6253428']) {
    assert.equal(waMeLink(raw, 'hi'), 'https://wa.me/923036253428?text=hi', String(raw));
  }
  assert.equal(waMeLink('042-35781234', 'hi'), '');
});

/* Owner bug report 2026-12-11: red phone error under the EMPTY,
   untouched Student Register field. The component must only show
   the error after blur-with-content or a submit attempt, and must
   forget interaction state when the value empties (clear / form
   reset after save). Browser-verified in the same push; this guard
   keeps the timing rules from regressing in source. */
test('phone-format: PhoneInput error only after content-blur or submit', () => {
  const fs = require('node:fs');
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'client', 'src', 'components', 'PhoneInput.jsx'), 'utf8');
  assert.match(src, /onBlur=\{\(\) => \{ if \(!empty\) setBlurredWithContent\(true\); \}\}/, 'blur on empty must not arm the error');
  assert.match(src, /blurredWithContent && badFormat/, 'error needs blurred-with-content + bad format');
  assert.match(src, /submitAttempted && \(\(required && empty\) \|\| badFormat\)/, 'submit attempt may flag empty/invalid');
  assert.match(src, /if \(empty\) \{ setBlurredWithContent\(false\); setSubmitAttempted\(false\); \}/, 'empty value resets interaction state');
  assert.doesNotMatch(src, /touched && \(\(required/, 'old premature-error rule is gone');
});
