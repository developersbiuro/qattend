'use strict';

/* Phase 2 security tests (production-readiness programme):
   - DP-B: opt-in TOTP MFA for Super Admin / HOD (enrol, login step,
     wrong code, replay refusal, recovery codes single-use, disable,
     other-session revocation, audit entries, demo not forced).
   - DP-H: staff password policy (8+ with letter+digit) at creation
     and change/reset; students keep 6; existing passwords keep
     working until changed.
   - DP-D: AES-256-GCM encrypted backups (round-trip, wrong
     passphrase, tamper refusal, plain mode unchanged, history).
   - Verification pass: reports/exports role gates, student own-only,
     teacher assigned-only, logout invalidation, and the
     defaulters/absent-today raw-record leak fix.
   Demo mode only — no production data is touched. */

delete process.env.MONGO_URI; // force demo mode before the app loads

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const app = require('../src/index');
const mfa = require('../src/mfa');
const backupLib = require('../scripts/backup-lib');
const store = require('../src/store');

let server;
let base;

async function req(method, p, { token, body } = {}) {
  const res = await fetch(`${base}${p}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* downloads */ }
  return { status: res.status, json, text };
}

async function loginAdmin(extra = {}) {
  return req('POST', '/api/auth/admin-login', { body: { adminId: 'admin', password: 'Admin#123', ...extra } });
}

before(async () => {
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

/* ------------------------- MFA primitives ------------------------- */

test('mfa unit: RFC 4226 vectors, window, recovery codes', () => {
  // RFC 4226 test secret "12345678901234567890" in base32.
  const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
  assert.equal(mfa.hotp(secret, 0), '755224');
  assert.equal(mfa.hotp(secret, 1), '287082');
  assert.equal(mfa.hotp(secret, 2), '359152');
  const now = Date.now();
  const code = mfa.totp(secret, now);
  assert.equal(mfa.verifyTotp(secret, code, now), Math.floor(now / 30000));
  assert.equal(mfa.verifyTotp(secret, '000000', now) === null
    || mfa.totp(secret, now) === '000000', true);
  assert.equal(mfa.verifyTotp(secret, 'not-a-code', now), null);
  assert.equal(mfa.verifyTotp(secret, '12345', now), null);
  const { codes, hashes } = mfa.generateRecoveryCodes();
  assert.equal(codes.length, 8);
  assert.equal(hashes.length, 8);
  assert.ok(codes.every((c) => /^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/.test(c)));
  assert.ok(!hashes.some((h) => codes.includes(h)), 'only hashes are stored');
  assert.equal(mfa.matchRecoveryCode(hashes, codes[3]), 3);
  assert.equal(mfa.matchRecoveryCode(hashes, codes[3].replace(/-/g, '').toLowerCase()), 3);
  assert.equal(mfa.matchRecoveryCode(hashes, 'AAAA-BBBB-CCCC'), -1);
});

/* --------------------------- MFA flow ----------------------------- */

test('mfa flow: enrol → login step → wrong/replay → recovery → disable; demo never forced', async () => {
  await app.throttle._clearForTest();
  // Demo admin signs in with password only — MFA is opt-in.
  const first = await loginAdmin();
  assert.equal(first.status, 200);
  const token = first.json.token;
  assert.equal(first.json.admin.mfaEnabled, false);
  // A second session, to prove enrolment revokes OTHER sessions.
  const second = await loginAdmin();
  assert.equal(second.status, 200);

  const status0 = await req('GET', '/api/auth/mfa/status', { token });
  assert.deepEqual(
    { enabled: status0.json.enabled, left: status0.json.recoveryCodesRemaining },
    { enabled: false, left: 0 },
  );

  // Setup requires the password.
  assert.equal((await req('POST', '/api/auth/mfa/setup', { token, body: { password: 'wrong' } })).status, 401);
  const setup = await req('POST', '/api/auth/mfa/setup', { token, body: { password: 'Admin#123' } });
  assert.equal(setup.status, 200);
  assert.ok(setup.json.secret, 'setup returns the text secret key');
  // Owner 2026-12-11: no QR code in MFA — setup must not return an
  // otpauth URL (the QR payload) at all; enrolment is key + OTP only.
  assert.equal(setup.json.otpauthUrl, undefined, 'MFA setup must not return an otpauth/QR payload');
  const secret = setup.json.secret;

  // Wrong verification code does not enable MFA.
  const badEnable = await req('POST', '/api/auth/mfa/enable', { token, body: { code: '000000' } });
  if (mfa.totp(secret) !== '000000') assert.equal(badEnable.status, 401);
  assert.equal((await req('GET', '/api/auth/mfa/status', { token })).json.enabled, false);

  // Correct code enables; recovery codes shown once.
  const enable = await req('POST', '/api/auth/mfa/enable', { token, body: { code: mfa.totp(secret) } });
  assert.equal(enable.status, 200, JSON.stringify(enable.json));
  assert.equal(enable.json.recoveryCodes.length, 8);
  const recoveryCodes = enable.json.recoveryCodes;
  const status1 = await req('GET', '/api/auth/mfa/status', { token });
  assert.equal(status1.json.enabled, true);
  assert.equal(status1.json.recoveryCodesRemaining, 8);

  // The other pre-MFA session is revoked; the enrolling one survives.
  assert.equal((await req('GET', '/api/bootstrap', { token: second.json.token })).status, 401);
  assert.equal((await req('GET', '/api/bootstrap', { token })).status, 200);

  // No MFA secret material leaks through admin listings / bootstrap.
  const admins = await req('GET', '/api/admins', { token });
  assert.ok(!JSON.stringify(admins.json).includes(secret), 'admins list leaks MFA secret');
  assert.ok(!JSON.stringify(admins.json).includes('mfaSecret'));
  assert.ok(!JSON.stringify(admins.json).includes('scrypt$'));
  assert.equal(admins.json.admins[0].mfaEnabled, true);

  // Password alone no longer opens the account.
  const noCode = await loginAdmin();
  assert.equal(noCode.status, 401);
  assert.equal(noCode.json.mfaRequired, true);
  assert.ok(!noCode.json.token);

  // Wrong code refused (and throttled like a wrong password).
  const wrongCode = mfa.totp(secret, Date.now() + 10 * 60000) === mfa.totp(secret)
    ? '111111' : mfa.totp(secret, Date.now() + 10 * 60000);
  const wrong = await loginAdmin({ mfaCode: wrongCode });
  assert.equal(wrong.status, 401);
  assert.equal(wrong.json.mfaRequired, true);

  // Replay: the enrolment code itself cannot be reused.
  const replay = await loginAdmin({ mfaCode: mfa.totp(secret) });
  assert.equal(replay.status, 401, 'same TOTP code must not work twice');

  // Next-step code (inside the ±1 window, fresh counter) signs in.
  const okLogin = await loginAdmin({ mfaCode: mfa.totp(secret, Date.now() + 30000) });
  assert.equal(okLogin.status, 200, JSON.stringify(okLogin.json));
  assert.ok(okLogin.json.token);

  // Recovery code signs in once — and only once.
  const recLogin = await loginAdmin({ mfaCode: recoveryCodes[0] });
  assert.equal(recLogin.status, 200);
  const recReuse = await loginAdmin({ mfaCode: recoveryCodes[0] });
  assert.equal(recReuse.status, 401, 'recovery code must be single-use');
  assert.equal((await req('GET', '/api/auth/mfa/status', { token })).json.recoveryCodesRemaining, 7);

  // Disable needs password AND a valid code.
  assert.equal((await req('POST', '/api/auth/mfa/disable', {
    token, body: { password: 'Admin#123', code: wrongCode },
  })).status, 401);
  assert.equal((await req('GET', '/api/auth/mfa/status', { token })).json.enabled, true);
  // A recovery code also satisfies the disable proof.
  const disable = await req('POST', '/api/auth/mfa/disable', {
    token, body: { password: 'Admin#123', code: recoveryCodes[1] },
  });
  assert.equal(disable.status, 200, JSON.stringify(disable.json));
  assert.equal((await req('GET', '/api/auth/mfa/status', { token })).json.enabled, false);

  // Back to password-only login; audit trail carries the MFA events.
  assert.equal((await loginAdmin()).status, 200);
  const audit = await req('GET', '/api/audit?limit=200', { token });
  const types = audit.json.audit.map((e) => e.type);
  for (const t of ['mfa-enrolled', 'mfa-failed', 'mfa-recovery-used', 'mfa-disabled']) {
    assert.ok(types.includes(t), `audit missing ${t}`);
  }
  assert.ok(!JSON.stringify(audit.json).includes(secret), 'audit leaks MFA secret');
});

test('mfa: teacher/student cannot use MFA endpoints', async () => {
  const teacher = await req('POST', '/api/auth/teacher-login', { body: { teacherId: 'T-101', password: 'Ayesha#101' } });
  assert.equal(teacher.status, 200);
  assert.equal((await req('GET', '/api/auth/mfa/status', { token: teacher.json.token })).status, 403);
  assert.equal((await req('POST', '/api/auth/mfa/setup', { token: teacher.json.token, body: { password: 'Ayesha#101' } })).status, 403);
  const student = await req('POST', '/api/auth/student-login', { body: { collegeRoll: '232838', password: '113536' } });
  assert.equal(student.status, 200);
  assert.equal((await req('GET', '/api/auth/mfa/status', { token: student.json.token })).status, 403);
});

/* ----------------------- password policy -------------------------- */

test('password policy: staff 8+ letter+digit at create/change/reset; students keep 6; existing keep working', async () => {
  await app.throttle._clearForTest();
  const admin = (await loginAdmin()).json.token;

  // Teacher creation: short / letters-only / digits-only all refused
  // with the bilingual message; a compliant password works.
  for (const weak of ['Abc123', 'abcdefgh', '12345678']) {
    const r = await req('POST', '/api/teachers', {
      token: admin,
      body: { name: 'Policy Teacher', teacherId: 'T-777', department: 'English', shift: 'Morning', password: weak },
    });
    assert.equal(r.status, 400, `weak teacher password "${weak}" refused`);
    assert.match(r.json.error, /at least 8 characters/);
    assert.match(r.json.error, /kam az kam 8/);
  }
  const created = await req('POST', '/api/teachers', {
    token: admin,
    body: { name: 'Policy Teacher', teacherId: 'T-777', department: 'English', shift: 'Morning', password: 'College2026' },
  });
  assert.equal(created.status, 200, JSON.stringify(created.json));

  // HOD creation + resets enforce the same policy.
  assert.equal((await req('POST', '/api/admins', {
    token: admin,
    body: { name: 'Policy HOD', loginId: 'hod-policy', department: 'English', password: 'onlyletters' },
  })).status, 400);
  assert.equal((await req('POST', '/api/teachers/T-777/reset-password', {
    token: admin, body: { password: 'short1' },
  })).status, 400);
  assert.equal((await req('POST', '/api/teachers/T-777/reset-password', {
    token: admin, body: { password: 'Reset2026' },
  })).status, 200);

  // Self-service change: staff weak refused, compliant accepted.
  const tLogin = await req('POST', '/api/auth/teacher-login', { body: { teacherId: 'T-777', password: 'Reset2026' } });
  assert.equal(tLogin.status, 200);
  const tToken = tLogin.json.token;
  const weakChange = await req('POST', '/api/auth/change-password', {
    token: tToken, body: { currentPassword: 'Reset2026', newPassword: 'abcdefgh' },
  });
  assert.equal(weakChange.status, 400);
  assert.match(weakChange.json.error, /letter and one number/);
  assert.equal((await req('POST', '/api/auth/change-password', {
    token: tToken, body: { currentPassword: 'Reset2026', newPassword: 'MyNew2026' },
  })).status, 200);

  // Students unchanged: a 6-character password still works end to end.
  const student = await req('POST', '/api/auth/student-login', { body: { collegeRoll: '232838', password: '113536' } });
  assert.equal(student.status, 200);
  assert.equal((await req('POST', '/api/auth/change-password', {
    token: student.json.token, body: { currentPassword: '113536', newPassword: 'abc123' },
  })).status, 200);
  // …and back, so later groups see the demo password.
  const student2 = await req('POST', '/api/auth/student-login', { body: { collegeRoll: '232838', password: 'abc123' } });
  assert.equal(student2.status, 200);
  assert.equal((await req('POST', '/api/auth/change-password', {
    token: student2.json.token, body: { currentPassword: 'abc123', newPassword: '113536' },
  })).status, 200);

  // Existing demo passwords (set before the policy) keep working.
  assert.equal((await req('POST', '/api/auth/teacher-login', { body: { teacherId: 'T-101', password: 'Ayesha#101' } })).status, 200);
  assert.equal((await loginAdmin()).status, 200);
});

/* ---------------------- encrypted backups ------------------------- */

test('encrypted backups: AES-GCM round-trip, wrong passphrase, tamper, plain mode, listing', async () => {
  const data = store.getDB();
  const snap = backupLib.buildSnapshot({ method: 'test', source: 'security-phase2', data });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rollsync-backup-test-'));
  try {
    // Encrypted write → .json.enc, ciphertext only (no student names).
    const { file, encrypted } = backupLib.writeSnapshotFile(dir, snap, { passphrase: 'test-passphrase-123' });
    assert.equal(encrypted, true);
    assert.ok(file.endsWith('.json.enc'));
    const raw = fs.readFileSync(file, 'utf8');
    assert.ok(!raw.includes('Muhammad Abdullah'), 'encrypted file must not contain plaintext data');
    assert.ok(!raw.includes('scrypt$'), 'encrypted file must not contain password hashes');
    const envelope = JSON.parse(raw);
    assert.equal(envelope.kind, 'rollsync-backup-encrypted');
    assert.equal(envelope.encryption.algorithm, 'AES-256-GCM');
    assert.deepEqual(envelope.counts, snap.counts);

    // Round-trip: decrypt → identical counts and dataset (restore input).
    const loaded = backupLib.readSnapshotFile(file, 'test-passphrase-123');
    assert.deepEqual(loaded.counts, snap.counts);
    assert.deepEqual(loaded.data.students, snap.data.students);
    const recount = backupLib.countData(loaded.data, null);
    assert.equal(recount.students, snap.counts.students);
    assert.equal(recount.teachers, snap.counts.teachers);

    // Wrong passphrase and missing passphrase both refuse.
    assert.throws(() => backupLib.readSnapshotFile(file, 'wrong-passphrase'), /wrong passphrase/);
    assert.throws(() => backupLib.readSnapshotFile(file, ''), /encrypted/);

    // Tampered ciphertext refuses (GCM authentication tag).
    const tampered = { ...envelope, ciphertext: Buffer.from('tampered-ciphertext').toString('base64') };
    assert.throws(() => backupLib.decryptSnapshot(tampered, 'test-passphrase-123'), /wrong passphrase|damaged/);

    // Plain mode unchanged when no passphrase is configured.
    const plain = backupLib.writeSnapshotFile(dir, snap);
    assert.equal(plain.encrypted, false);
    assert.ok(plain.file.endsWith('.json') && !plain.file.endsWith('.enc'));
    assert.deepEqual(backupLib.readSnapshotFile(plain.file).counts, snap.counts);

    // History listing sees both, newest first, with encryption state.
    const list = backupLib.listSnapshots(dir);
    assert.equal(list.length, 2);
    assert.ok(list.some((x) => x.encrypted === true));
    assert.ok(list.some((x) => x.encrypted === false));
    assert.ok(list.every((x) => x.counts && typeof x.counts.students === 'number'));

    // Prune covers encrypted files too.
    const old = new Date(Date.now() - 30 * 24 * 3600 * 1000);
    fs.utimesSync(file, old, old);
    const pruned = backupLib.pruneSnapshots(dir, 14);
    assert.equal(pruned.length, 1);
    assert.ok(pruned[0].endsWith('.json.enc'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('backup status history: encrypted flag + history in System Health payload', async () => {
  const admin = (await loginAdmin()).json.token;
  const report = await req('POST', '/api/admin/backup-status', {
    token: admin, body: { status: 'success', method: 'api', encrypted: true },
  });
  assert.equal(report.status, 200);
  assert.equal(report.json.backupStatus.lastEncrypted, true);
  const storage = await req('GET', '/api/admin/storage', { token: admin });
  assert.equal(storage.status, 200);
  assert.ok(Array.isArray(storage.json.backupHistory));
  assert.equal(storage.json.backupHistory[0].status, 'success');
  assert.equal(storage.json.backupHistory[0].encrypted, true);
  // Failure still alerts (Phase 9A behaviour verified, not assumed).
  const fail = await req('POST', '/api/admin/backup-status', {
    token: admin, body: { status: 'failure', error: 'test failure' },
  });
  assert.equal(fail.status, 200);
  const notes = await req('GET', '/api/notifications', { token: admin });
  assert.ok(JSON.stringify(notes.json).includes('Backup failed'), 'failure raises an admin notification');
});

/* ------------------- permission verification ---------------------- */

test('verification: reports/exports gates, own-only student, assigned-only teacher, logout invalidation', async () => {
  await app.throttle._clearForTest();
  const admin = (await loginAdmin()).json.token;
  const teacher = (await req('POST', '/api/auth/teacher-login', { body: { teacherId: 'T-101', password: 'Ayesha#101' } })).json.token;
  const studentLogin = await req('POST', '/api/auth/student-login', { body: { collegeRoll: '232838', password: '113536' } });
  const student = studentLogin.json.token;
  const ownId = studentLogin.json.student.id;

  // Students: no reports, no exports, no other student's summary.
  assert.equal((await req('GET', '/api/reports/query', { token: student })).status, 403);
  assert.equal((await req('GET', '/api/reports/defaulters', { token: student })).status, 403);
  assert.equal((await req('GET', '/api/exports/download?type=summary&format=csv', { token: student })).status, 403);
  assert.equal((await req('GET', '/api/exports/preview?type=summary', { token: student })).status, 403);
  const boot = await req('GET', '/api/bootstrap', { token: admin });
  const other = boot.json.students.find((s) => s.id !== ownId);
  assert.equal((await req('GET', `/api/student/${other.id}/summary`, { token: student })).status, 403);
  assert.equal((await req('GET', `/api/student/${ownId}/summary`, { token: student })).status, 200);

  // Leak fix: teacher-facing defaulter/absent lists carry no password
  // hash and no GC Roll (they embedded the raw record before).
  for (const p of ['/api/reports/defaulters', '/api/reports/absent-today']) {
    const r = await req('GET', p, { token: teacher });
    assert.equal(r.status, 200, p);
    assert.ok(!r.text.includes('scrypt$'), `${p} leaks a password hash`);
    assert.ok(!r.text.includes('gcRoll'), `${p} leaks GC Roll to a teacher`);
    assert.ok(!r.text.includes('passwordHash'), `${p} leaks passwordHash field`);
  }

  // Teacher assigned-only: a fresh teacher with NO assignments cannot
  // read a student's summary (after clearing mustChangePassword).
  await req('POST', '/api/teachers', {
    token: admin,
    body: { name: 'Unassigned Teacher', teacherId: 'T-778', department: 'English', shift: 'Morning', password: 'College2026' },
  });
  const unassignedLogin = await req('POST', '/api/auth/teacher-login', { body: { teacherId: 'T-778', password: 'College2026' } });
  assert.equal(unassignedLogin.status, 200);
  const unassigned = unassignedLogin.json.token;
  assert.equal((await req('POST', '/api/auth/change-password', {
    token: unassigned, body: { currentPassword: 'College2026', newPassword: 'College2027' },
  })).status, 200);
  assert.equal((await req('GET', `/api/student/${ownId}/summary`, { token: unassigned })).status, 403);

  // Logout invalidates the token immediately.
  const temp = (await loginAdmin()).json.token;
  assert.equal((await req('GET', '/api/bootstrap', { token: temp })).status, 200);
  assert.equal((await req('POST', '/api/auth/logout', { token: temp })).status, 200);
  assert.equal((await req('GET', '/api/bootstrap', { token: temp })).status, 401);
});
