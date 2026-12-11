'use strict';

/**
 * RollSync backup library (Phase 3, DP-2 / GAP-014).
 *
 * A snapshot is one JSON document holding the FULL dataset:
 *   - the main store document (admins, teachers, students, subjects,
 *     leaves, exports, settings, counters — plus, pre-Phase-3, the
 *     embedded lectures / attendance / audit arrays),
 *   - the Phase 3 collections (lectures, attendance, auditlogs) when
 *     they exist as separate MongoDB collections,
 *   - the SESSIONS and LOGINATTEMPTS counts (counts only — live
 *     sessions are ephemeral credentials and are never exported).
 *
 * Two producers:
 *   - snapshotFromMongo(uri): bit-faithful read of the database. This
 *     is the production path; it runs wherever MONGO_URI is available.
 *   - snapshotFromApi(baseUrl, ...): a logical backup assembled from
 *     the Super Admin API. Used where no direct database credential
 *     exists (e.g. the ops sandbox). Fidelity limits are recorded in
 *     snapshot.fidelity — admin password hashes are never exposed by
 *     the API, attendance record ids / markedBy are reconstructed,
 *     and session counts are not API-visible.
 *
 * Snapshots contain password hashes and student GC Roll numbers:
 * they are operational secrets. Keep them out of git and out of any
 * shared storage (see BACKUP-RECOVERY.md).
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MAIN_COLLECTION = 'qattenddbs'; // mongoose model QAttendDB (store.js) — do not rename
const RECORD_COLLECTIONS = { lectures: 'lectures', attendance: 'attendance', audit: 'auditlogs', offerings: 'offerings', teachingAssignments: 'teachingassignments', teacherAttendance: 'teacherattendance' };

/* ------------------------------ counting ------------------------------ */

function countData(data, records) {
  const d = data || {};
  const r = records || null;
  return {
    admins: (d.admins || []).length,
    teachers: (d.teachers || []).length,
    students: (d.students || []).length,
    subjects: (d.subjects || []).length,
    lectures: r ? r.lectures.length : (d.lectures || []).length,
    attendance: r ? r.attendance.length : (d.attendance || []).length,
    leaves: (d.leaves || []).length,
    audit: r ? r.audit.length : (d.audit || []).length,
    exports: (d.exports || []).length,
    /* Phase 10B: subject offerings — from the collection when the
       snapshot carries records, else the document/API copy. */
    offerings: r && Array.isArray(r.offerings) ? r.offerings.length : (d.offerings || []).length,
    teachingAssignments: r && Array.isArray(r.teachingAssignments) ? r.teachingAssignments.length : (d.teachingAssignments || []).length,
    teacherAttendance: r && Array.isArray(r.teacherAttendance) ? r.teacherAttendance.length : (d.teacherAttendance || []).length,
  };
}

function buildSnapshot({ data, records = null, sessionsCount = null, loginAttemptsCount = null, method, source, fidelity = [] }) {
  return {
    app: 'RollSync',
    kind: 'rollsync-backup',
    version: 2,
    createdAt: new Date().toISOString(),
    method,
    source,
    fidelity,
    counts: { ...countData(data, records), sessions: sessionsCount, loginAttempts: loginAttemptsCount },
    data,
    records,
  };
}

/* --------------------------- mongo producer --------------------------- */

async function connect(uri, dbName) {
  const mongoose = require('mongoose');
  const conn = mongoose.createConnection(uri, { serverSelectionTimeoutMS: 10000, dbName: dbName || undefined });
  await conn.asPromise();
  return conn;
}

async function snapshotFromMongo(uri, dbName) {
  const conn = await connect(uri, dbName);
  try {
    const db = conn.db;
    const mainDoc = await db.collection(MAIN_COLLECTION).findOne({ key: 'main' });
    if (!mainDoc || !mainDoc.data) throw new Error(`No main store document found in database "${db.databaseName}"`);
    const data = mainDoc.data;
    let records = null;
    const names = await db.listCollections().toArray().then((xs) => xs.map((x) => x.name));
    if (names.includes(RECORD_COLLECTIONS.attendance) || names.includes(RECORD_COLLECTIONS.lectures) || names.includes(RECORD_COLLECTIONS.audit) || names.includes(RECORD_COLLECTIONS.offerings) || names.includes(RECORD_COLLECTIONS.teachingAssignments) || names.includes(RECORD_COLLECTIONS.teacherAttendance)) {
      const strip = (docs) => docs.map(({ _id, ...rest }) => rest);
      const readColl = async (name) => (names.includes(name) ? strip(await db.collection(name).find({}).toArray()) : []);
      records = {
        lectures: await readColl(RECORD_COLLECTIONS.lectures),
        attendance: await readColl(RECORD_COLLECTIONS.attendance),
        audit: await readColl(RECORD_COLLECTIONS.audit),
        /* Phase 10B: offerings collection (absent on a pre-10B
           database — reads as empty, never an error). */
        offerings: await readColl(RECORD_COLLECTIONS.offerings),
        teachingAssignments: await readColl(RECORD_COLLECTIONS.teachingAssignments),
        teacherAttendance: await readColl(RECORD_COLLECTIONS.teacherAttendance),
      };
    }
    const sessionsCount = names.includes('sessions') ? await db.collection('sessions').countDocuments() : 0;
    const loginAttemptsCount = names.includes('loginattempts') ? await db.collection('loginattempts').countDocuments() : 0;
    return buildSnapshot({
      data, records, sessionsCount, loginAttemptsCount,
      method: 'mongo', source: { database: db.databaseName },
    });
  } finally {
    await conn.close();
  }
}

/* Restore a snapshot into the database named by the connection.
   Writes the main document and, when the snapshot carries separate
   record collections, those collections (cleared first INSIDE THE
   TARGET DATABASE ONLY). Callers must pass an explicit target
   database — this function never guesses one. */
async function restoreToMongo(uri, dbName, snapshot) {
  if (!dbName) throw new Error('restoreToMongo requires an explicit target database name');
  const conn = await connect(uri, dbName);
  try {
    const db = conn.db;
    await db.collection(MAIN_COLLECTION).updateOne(
      { key: 'main' },
      { $set: { key: 'main', data: snapshot.data } },
      { upsert: true }
    );
    if (snapshot.records) {
      for (const [kind, coll] of Object.entries(RECORD_COLLECTIONS)) {
        await db.collection(coll).deleteMany({});
        const docs = snapshot.records[kind] || [];
        if (docs.length) await db.collection(coll).insertMany(docs.map((d) => ({ ...d })));
      }
    }
    return { database: db.databaseName };
  } finally {
    await conn.close();
  }
}

/* Read a database back and compare its counts with a snapshot's.
   Returns { match, expected, actual } — match is true only when every
   comparable count is identical (null counts in the snapshot, e.g.
   API-mode session counts, are reported but not compared). */
async function verifyMongo(uri, dbName, snapshot) {
  const actual = await snapshotFromMongo(uri, dbName);
  const expected = snapshot.counts;
  const got = actual.counts;
  const keys = Object.keys(expected);
  const mismatches = keys.filter((k) => expected[k] !== null && expected[k] !== undefined && got[k] !== expected[k]);
  return { match: mismatches.length === 0, mismatches, expected, actual: got };
}

/* ---------------------------- api producer ---------------------------- */

async function apiCall(baseUrl, p, { token, method = 'GET', body } = {}) {
  const res = await fetch(`${baseUrl}${p}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`API ${method} ${p} failed (${res.status}): ${json.error || res.statusText}`);
  return json;
}

/* Assemble a logical backup from the Super Admin API. Lectures and
   attendance are reconstructed from the Reports Center detailed rows
   (the same shared computation the UI shows): a detailed row exists
   for every eligible (lecture, student) pair; rows whose status is
   not "Not Marked" are real attendance records. */
async function snapshotFromApi(baseUrl, adminId, password, mfaCode) {
  /* Phase 2 security (DP-B): if the backup admin account has MFA
     enabled, the caller passes a current authenticator code (the CLI
     derives it from ROLLSYNC_ADMIN_TOTP_SECRET when configured). */
  const login = await apiCall(baseUrl, '/api/auth/admin-login', {
    method: 'POST',
    body: { adminId, password, ...(mfaCode ? { mfaCode } : {}) },
  });
  const token = login.token;
  const [boot, auditRes, leavesRes, histRes, settingsRes, report] = await Promise.all([
    apiCall(baseUrl, '/api/bootstrap', { token }),
    apiCall(baseUrl, '/api/audit', { token }),
    apiCall(baseUrl, '/api/leaves', { token }),
    apiCall(baseUrl, '/api/exports/history', { token }),
    apiCall(baseUrl, '/api/settings', { token }),
    apiCall(baseUrl, '/api/reports/query', { token }),
  ]);
  /* Phase 10B: subject offerings are API-visible to the Admin, so
     the API backup carries them exactly. A pre-10B server has no
     such route — that is recorded in fidelity, never fatal. */
  let offerings = [];
  let offeringsNote = null;
  let teachingAssignments = [];
  let teachingAssignmentsNote = null;
  let teacherAttendance = [];
  let teacherAttendanceNote = null;
  try {
    const offRes = await apiCall(baseUrl, '/api/offerings', { token });
    offerings = offRes.offerings || [];
  } catch (err) {
    offeringsNote = `Subject offerings could not be read from the API (${err.message}) — the snapshot carries none.`;
  }
  try {
    const taRes = await apiCall(baseUrl, '/api/teaching-assignments', { token });
    teachingAssignments = taRes.assignments || [];
  } catch (err) {
    teachingAssignmentsNote = `Teaching assignments could not be read from the API (${err.message}) — the snapshot carries none.`;
  }
  try {
    const taAttRes = await apiCall(baseUrl, '/api/teacher-attendance?all=1', { token });
    teacherAttendance = taAttRes.records || [];
  } catch (err) {
    teacherAttendanceNote = `Teacher attendance could not be read from the API (${err.message}) — the snapshot carries none.`;
  }
  const rows = report.lectures || [];
  const lectureMap = new Map();
  rows.forEach((r) => {
    if (!lectureMap.has(r.lectureId)) {
      lectureMap.set(r.lectureId, {
        id: r.lectureId, date: r.date, department: r.department, session: r.session,
        shift: r.shift, subject: r.subject, teacherId: r.teacherId, teacherName: r.teacherName || '',
      });
    }
  });
  let attSeq = 0;
  const attendance = rows.filter((r) => r.status !== 'Not Marked').map((r) => ({
    id: `ATT-API-${++attSeq}`, lectureId: r.lectureId, studentId: r.studentId, status: r.status, markedBy: r.teacherId,
  }));
  const maxSeq = (items, prefix) => items.reduce((m, x) => {
    const n = Number(String(x.id || '').replace(`${prefix}-`, ''));
    return Number.isFinite(n) && n > m ? n : m;
  }, 0);
  const students = boot.students || [];
  const data = {
    admins: [],
    teachers: boot.teachers || [],
    subjects: boot.subjects || [],
    students,
    lectures: [...lectureMap.values()],
    attendance,
    leaves: leavesRes.leaves || [],
    offerings,
    teachingAssignments,
    teacherAttendance,
    audit: auditRes.audit || [],
    exports: histRes.history || [],
    settings: { defaulterThreshold: settingsRes.defaulterThreshold },
    counters: {
      student: maxSeq(students, 'ST'), subject: (boot.subjects || []).length,
      lecture: lectureMap.size, attendance: attSeq,
      leave: maxSeq(leavesRes.leaves || [], 'LV'), audit: (auditRes.audit || []).length,
      offering: maxSeq(offerings, 'OFF'),
      teachingAssignment: maxSeq(teachingAssignments, 'TA'),
      teacherAttendance: maxSeq(teacherAttendance, 'TATT'),
      export: (histRes.history || []).length,
    },
  };
  return buildSnapshot({
    data,
    method: 'api',
    source: { apiUrl: baseUrl },
    fidelity: [
      'Assembled from the Super Admin API (no direct database credential was available in the producing environment).',
      'Admin accounts are not API-visible: data.admins is empty; admin password hashes are never exported by the API.',
      'Attendance record ids are reconstructed (ATT-API-n) and markedBy is set to the lecture teacher; lecture/student/leave/audit records are exact API values.',
      'Lectures with no eligible students do not appear in report rows and are not reconstructed (they carry no attendance).',
      'Sessions and login-attempt counts are not API-visible (null).',
      'Export history is the API-visible recent history (server returns at most 200 entries).',
      'Subject offerings are exact API values (Admin list, including inactive).',
      'Teaching assignments are exact API values (Admin list, including inactive).',
      'Teacher attendance records are exact API values (Admin register, all dates).',
      ...(offeringsNote ? [offeringsNote] : []),
      ...(teachingAssignmentsNote ? [teachingAssignmentsNote] : []),
      ...(teacherAttendanceNote ? [teacherAttendanceNote] : []),
    ],
  });
}

/* --------------------- encryption (DP-D) ---------------------------
   Phase 2 security: snapshots hold password hashes, GC Rolls and
   (now) MFA secrets, so at rest they can be encrypted with
   AES-256-GCM. The key is derived from a passphrase with scrypt
   (random salt per file); the passphrase comes ONLY from the
   environment (ROLLSYNC_BACKUP_PASSPHRASE) — it is never committed,
   logged, or stored in the snapshot. The envelope keeps the counts
   and timestamp readable (operational metadata) while the dataset
   itself is ciphertext; a wrong passphrase or a tampered file fails
   the GCM authentication tag and decryption refuses. */

const ENCRYPTED_KIND = 'rollsync-backup-encrypted';

function deriveKey(passphrase, salt) {
  return crypto.scryptSync(String(passphrase), salt, 32, { N: 16384, r: 8, p: 1 });
}

function encryptSnapshot(snapshot, passphrase) {
  if (!passphrase) throw new Error('encryptSnapshot requires a passphrase');
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', deriveKey(passphrase, salt), iv);
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(snapshot), 'utf8'),
    cipher.final(),
  ]);
  return {
    app: 'RollSync',
    kind: ENCRYPTED_KIND,
    version: 1,
    createdAt: snapshot.createdAt,
    method: snapshot.method,
    counts: snapshot.counts,
    encryption: {
      algorithm: 'AES-256-GCM',
      kdf: 'scrypt(N=16384,r=8,p=1)',
      salt: salt.toString('base64'),
      iv: iv.toString('base64'),
      authTag: cipher.getAuthTag().toString('base64'),
    },
    ciphertext: ciphertext.toString('base64'),
  };
}

function decryptSnapshot(envelope, passphrase) {
  if (!envelope || envelope.kind !== ENCRYPTED_KIND) {
    throw new Error('Not an encrypted RollSync backup envelope');
  }
  if (!passphrase) {
    throw new Error('This backup is encrypted — set ROLLSYNC_BACKUP_PASSPHRASE to read it');
  }
  const enc = envelope.encryption || {};
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    deriveKey(passphrase, Buffer.from(enc.salt || '', 'base64')),
    Buffer.from(enc.iv || '', 'base64'),
  );
  decipher.setAuthTag(Buffer.from(enc.authTag || '', 'base64'));
  let plain;
  try {
    plain = Buffer.concat([
      decipher.update(Buffer.from(envelope.ciphertext || '', 'base64')),
      decipher.final(),
    ]).toString('utf8');
  } catch {
    throw new Error('Could not decrypt backup — wrong passphrase or the file is damaged/tampered');
  }
  const snap = JSON.parse(plain);
  if (!snap || snap.kind !== 'rollsync-backup') throw new Error('Decrypted content is not a RollSync backup snapshot');
  return snap;
}

function isEncryptedSnapshot(obj) {
  return !!obj && obj.kind === ENCRYPTED_KIND;
}

/* ------------------------------ files -------------------------------- */

function snapshotFilename(date = new Date(), encrypted = false) {
  const stamp = date.toISOString().replace(/[:.]/g, '-');
  return `rollsync-backup-${stamp}.json${encrypted ? '.enc' : ''}`;
}

/* Write a snapshot. With a passphrase the file is an encrypted
   envelope (.json.enc); without one it stays the plain JSON exactly
   as before Phase 2 — encryption is opt-in via the environment so
   existing backup jobs keep working until the owner sets the
   passphrase. Returns { file, encrypted }. */
function writeSnapshotFile(dir, snapshot, { passphrase } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const encrypted = !!passphrase;
  const file = path.join(dir, snapshotFilename(new Date(snapshot.createdAt), encrypted));
  const payload = encrypted ? encryptSnapshot(snapshot, passphrase) : snapshot;
  fs.writeFileSync(file, JSON.stringify(payload, null, 2), { mode: 0o600 });
  return { file, encrypted };
}

/* Read a snapshot file, transparently decrypting an encrypted
   envelope when the passphrase is supplied (argument, else the
   ROLLSYNC_BACKUP_PASSPHRASE environment variable). */
function readSnapshotFile(file, passphrase = process.env.ROLLSYNC_BACKUP_PASSPHRASE) {
  const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (isEncryptedSnapshot(parsed)) return decryptSnapshot(parsed, passphrase);
  if (!parsed || parsed.kind !== 'rollsync-backup') throw new Error(`${file} is not a RollSync backup snapshot`);
  return parsed;
}

/* Backup history listing for a snapshot directory: newest first,
   with each file's encryption state and (readable) counts. */
function listSnapshots(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((name) => /^rollsync-backup-.*\.json(\.enc)?$/.test(name))
    .map((name) => {
      const full = path.join(dir, name);
      const stat = fs.statSync(full);
      let meta = {};
      try {
        const parsed = JSON.parse(fs.readFileSync(full, 'utf8'));
        meta = {
          createdAt: parsed.createdAt || null,
          method: parsed.method || null,
          counts: parsed.counts || null,
          encrypted: isEncryptedSnapshot(parsed),
        };
      } catch { meta = { encrypted: name.endsWith('.enc'), unreadable: true }; }
      return { file: name, bytes: stat.size, modifiedAt: stat.mtime.toISOString(), ...meta };
    })
    .sort((a, b) => String(b.file).localeCompare(String(a.file)));
}

/* Delete snapshot files older than keepDays (by file mtime). Returns
   the list of removed file names. Plain and encrypted snapshots in
   the given directory are both considered. */
function pruneSnapshots(dir, keepDays) {
  if (!fs.existsSync(dir)) return [];
  const cutoff = Date.now() - keepDays * 24 * 60 * 60 * 1000;
  const removed = [];
  fs.readdirSync(dir).forEach((name) => {
    if (!/^rollsync-backup-.*\.json(\.enc)?$/.test(name)) return;
    const full = path.join(dir, name);
    if (fs.statSync(full).mtimeMs < cutoff) { fs.unlinkSync(full); removed.push(name); }
  });
  return removed;
}

module.exports = {
  MAIN_COLLECTION, RECORD_COLLECTIONS,
  countData, buildSnapshot,
  snapshotFromMongo, restoreToMongo, verifyMongo,
  snapshotFromApi,
  snapshotFilename, writeSnapshotFile, readSnapshotFile, pruneSnapshots,
  encryptSnapshot, decryptSnapshot, isEncryptedSnapshot, listSnapshots,
};
