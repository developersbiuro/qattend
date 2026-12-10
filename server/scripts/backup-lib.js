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
async function snapshotFromApi(baseUrl, adminId, password) {
  const login = await apiCall(baseUrl, '/api/auth/admin-login', { method: 'POST', body: { adminId, password } });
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

/* ------------------------------ files -------------------------------- */

function snapshotFilename(date = new Date()) {
  const stamp = date.toISOString().replace(/[:.]/g, '-');
  return `rollsync-backup-${stamp}.json`;
}

function writeSnapshotFile(dir, snapshot) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, snapshotFilename(new Date(snapshot.createdAt)));
  fs.writeFileSync(file, JSON.stringify(snapshot, null, 2));
  return file;
}

function readSnapshotFile(file) {
  const snap = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!snap || snap.kind !== 'rollsync-backup') throw new Error(`${file} is not a RollSync backup snapshot`);
  return snap;
}

/* Delete snapshot files older than keepDays (by file mtime). Returns
   the list of removed file names. Only rollsync-backup-*.json files
   in the given directory are considered. */
function pruneSnapshots(dir, keepDays) {
  if (!fs.existsSync(dir)) return [];
  const cutoff = Date.now() - keepDays * 24 * 60 * 60 * 1000;
  const removed = [];
  fs.readdirSync(dir).forEach((name) => {
    if (!/^rollsync-backup-.*\.json$/.test(name)) return;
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
};
