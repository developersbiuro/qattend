'use strict';

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const store = require('./store');
const sessions = require('./sessions');
const { hashPassword, verifyPassword } = require('./passwords');
const stats = require('./stats');
const exportLib = require('./exports');

const app = express();

/* INIT GATE — the FIRST middleware, before CORS, body parsing and
   every route (health and logins included). store.init() is async
   (mongoose connect + document load) and the serverless entry
   (api/index.js) exports this app WITHOUT awaiting it, so without
   this gate a cold instance serves requests while its initialisation
   is still in flight: getDB() already returns the seed (assigned
   synchronously), so a login can "succeed" against demo data while
   the sessions backend is not yet bound to Mongo — the token lands in
   that instance's private memory and the next request, handled by an
   initialised instance reading the real sessions collection, 401s.
   That was the production login bounce. init() never rejects (it
   catches internally and settles into demo mode), so awaiting the
   ready promise per request is safe; once settled it is a resolved
   promise and the await costs a microtask. */
app.use(async (req, res, next) => {
  try { await store.ready; } catch { /* init never rejects */ }
  next();
});

/* CORS: only the app's own origins (and local dev) may call the API
   from a browser. Non-browser callers send no Origin and are unaffected. */
const ALLOWED_ORIGINS = [
  'https://qattend.malac.pp.ua',
  'https://qattend.vercel.app',
  'https://rollsync.malac.pp.ua',
];
app.use(cors({
  origin(origin, cb) {
    if (!origin) return cb(null, true);
    if (ALLOWED_ORIGINS.includes(origin)) return cb(null, true);
    if (/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)) return cb(null, true);
    return cb(null, false);
  },
}));
app.use(express.json({ limit: '2mb' }));

const db = () => store.getDB();
const todayStr = () => new Date().toISOString().slice(0, 10);
const inScope = (x, f) =>
  (!f.department || x.department === f.department) &&
  (!f.session || x.session === f.session) &&
  (!f.shift || x.shift === f.shift);
const studentById = (id) => db().students.find((s) => s.id === id);
const lectureById = (id) => db().lectures.find((l) => l.id === id);
const studentByRoll = (roll) => db().students.find((s) => s.collegeRoll === roll);
const isActive = (s) => s && s.active !== false;
const SEMESTER_VALUES = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];
const MARK_STATUSES = ['Present', 'Late', 'Absent'];

/* ------------------------- Sessions / auth ------------------------- */
/* Login issues an opaque random token. Sessions live in their OWN
   Mongo collection (sessions.js) — NOT inside the main store
   document. They used to live in the document, and that was the root
   cause of the intermittent session bounce: every serverless instance
   holds its own in-memory copy of the whole document and saves the
   WHOLE document back (last-writer-wins), so an instance whose copy
   predated a login destroyed that session in storage with its next
   save — no reload-on-miss could heal a token that no longer existed
   in the database. Now each session is a small independent document:
   creating or deleting one can never be clobbered by a main-document
   save, and requireAuth validates the token with a direct read of the
   sessions collection. The actor is then resolved from the token
   against the main document's records — the X-Actor-* headers the old
   client sent are not trusted. */

/* Returns the token, or null when the session could not be created.
   When Mongo is expected, sessions.create() PROPAGATES backend errors
   (it must never fall back to memory — see sessions.js); the login
   handlers turn the null into a 500, so a login either yields a token
   that is durable in the real sessions store or fails loudly — never
   a phantom token stranded in one instance's memory. */
async function issueSession(role, id, name) {
  try {
    const sess = await sessions.create({ role, id, name });
    return sess.token;
  } catch (err) {
    console.error(`[RollSync] could not create session (${err.message}).`);
    return null;
  }
}

const SESSION_CREATE_FAILED = { ok: false, error: 'Could not create a session — please try again shortly.' };

/* Public endpoints (health + the three logins) must NEVER be gated by
   this middleware. The public routes are registered before the global
   `app.use(requireAuth)` below, so in the plain local routing they are
   matched first and never reach this code at all. This suffix check is
   the second, independent layer: it matches on the END of the request
   path, so it stays correct whatever prefix the hosting layer puts in
   front of the app (Vercel rewrites /api/(.*) to api/index.js; a future
   mount point would shift the prefix again). Matching the end of
   req.originalUrl — not an exact full-path equality — is what makes
   the gate prefix-proof. Both login spellings are public: the
   canonical hyphen form (/api/auth/admin-login) and the slash form
   (/api/auth/admin/login), which are registered as aliases below. */
const PUBLIC_PATH_RE = /\/(?:health|auth\/(?:admin|teacher|student)(?:-login|\/login))\/?$/;

function isPublicPath(url) {
  const p = String(url || '').split('?')[0];
  return PUBLIC_PATH_RE.test(p);
}

async function requireAuth(req, res, next) {
  if (isPublicPath(req.originalUrl || req.url)) return next();
  const m = /^Bearer\s+(.+)$/.exec(String(req.headers.authorization || ''));
  const token = m ? m[1] : null;
  /* The token is validated against the SESSIONS COLLECTION (a direct
     database read per request — fine at this scale), never against
     this instance's in-memory copy of the main document: that copy may
     be arbitrarily stale, and sessions are not in the document at all
     any more. No reload-on-miss, no spacing limiter — a miss here is a
     genuinely unknown or expired token. */
  let sess = null;
  if (token) {
    try {
      sess = await sessions.get(token);
    } catch (err) {
      /* The session STORE failed (e.g. Mongo unreachable while
         MONGO_URI is set). That is a server problem, not a bad token:
         answer 503 — never a 401 (which would make the client drop a
         possibly-valid session) and never a memory lookup (which
         would strand/validate tokens per-instance). */
      console.error(`[RollSync] session lookup failed (${err.message}).`);
      return res.status(503).json({ ok: false, error: 'Session store unavailable — please try again shortly.' });
    }
  }
  if (!sess) {
    return res.status(401).json({ ok: false, error: 'Not signed in — please log in again.' });
  }
  let record = null;
  if (sess.role === 'admin') record = (db().admins || []).find((a) => a.id === sess.id);
  else if (sess.role === 'teacher') record = db().teachers.find((t) => t.teacherId === sess.id);
  else if (sess.role === 'student') record = db().students.find((s) => s.id === sess.id);
  if (!record) return res.status(401).json({ ok: false, error: 'Session no longer valid — please log in again.' });
  req.actor = { role: sess.role, id: sess.id, name: record.name || sess.name, record, token: sess.token };
  next();
}

function requireAdmin(req, res) {
  if (req.actor && req.actor.role === 'admin') return true;
  res.status(403).json({ ok: false, error: 'Forbidden — only the Super Admin can do this.' });
  return false;
}
function requireStaff(req, res) {
  if (req.actor && (req.actor.role === 'admin' || req.actor.role === 'teacher')) return true;
  res.status(403).json({ ok: false, error: 'Forbidden — staff only.' });
  return false;
}

/* For marking endpoints: a teacher always marks as himself (the token
   decides — any teacherId in the body is ignored); the Super Admin acts
   on behalf of the teacher he explicitly chose in the console. */
function markingTeacherId(req, res) {
  if (req.actor.role === 'teacher') return req.actor.id;
  const tid = String((req.body && req.body.teacherId) || '').trim();
  if (!tid || !db().teachers.some((t) => t.teacherId === tid)) {
    res.status(400).json({ ok: false, error: 'Select a teacher first — the Super Admin marks on behalf of a chosen teacher.' });
    return null;
  }
  return tid;
}

/* Attendance / card audit trail: who did what, when, and (for attendance
   corrections) the old status, new status and the required reason.
   Correction entries also carry a snapshot of the lecture (subject,
   date, teacher) so the log stays meaningful if data changes later. */
function addAudit(entry) {
  if (!Array.isArray(db().audit)) db().audit = [];
  if (!db().counters) db().counters = {};
  db().counters.audit = (db().counters.audit || 0) + 1;
  const e = { id: `AUD-${db().counters.audit}`, at: new Date().toISOString(), ...entry };
  db().audit.push(e);
  return e;
}
const lectureSnapshot = (lec) => (lec ? { subject: lec.subject, date: lec.date, teacherName: lec.teacherName || '' } : {});
const auditActor = (req) => ({ actorRole: req.actor.role, actorId: req.actor.id, actorName: req.actor.name });

function defaulterThreshold() {
  const t = Number(db().settings && db().settings.defaulterThreshold);
  return Number.isFinite(t) && t > 0 ? t : 75;
}

/* --------------------------- Public routes -------------------------- */

app.get('/api/health', (req, res) => res.json({ ok: true, app: 'RollSync', date: todayStr(), db: store.useMongo() ? 'mongo' : 'demo' }));

/* Every login awaits issueSession() BEFORE responding: the session
   write to the sessions collection must be durable first, otherwise
   the client's very next request can hit an instance that has never
   seen the token and bounce straight back to the login screen (the
   intermittent "login nhi ho raha" bug). Because sessions live in
   their own collection, no main-document save is involved here at
   all — nothing another instance does to the main document can
   destroy the token. */

app.post(['/api/auth/teacher-login', '/api/auth/teacher/login'], async (req, res) => {
  const { teacherId, password } = req.body || {};
  const t = db().teachers.find((x) => x.teacherId === String(teacherId || '').trim());
  if (!t || !verifyPassword(password, t.password)) {
    return res.status(401).json({ ok: false, error: 'Invalid Teacher ID or password' });
  }
  const { password: _pw, ...safe } = t;
  const token = await issueSession('teacher', t.teacherId, t.name);
  if (!token) return res.status(500).json(SESSION_CREATE_FAILED);
  res.json({ ok: true, teacher: safe, token });
});

app.post(['/api/auth/admin-login', '/api/auth/admin/login'], async (req, res) => {
  const { adminId, password } = req.body || {};
  const a = (db().admins || []).find((x) => x.id === String(adminId || '').trim());
  if (!a || !verifyPassword(password, a.password)) {
    return res.status(401).json({ ok: false, error: 'Invalid Super Admin ID or password' });
  }
  const { password: _pw, ...safe } = a;
  const token = await issueSession('admin', a.id, a.name);
  if (!token) return res.status(500).json(SESSION_CREATE_FAILED);
  res.json({ ok: true, admin: { ...safe, role: 'superadmin' }, token });
});

app.post(['/api/auth/student-login', '/api/auth/student/login'], async (req, res) => {
  const { collegeRoll, gcRoll } = req.body || {};
  const s = db().students.find(
    (x) => x.collegeRoll === String(collegeRoll || '').trim() && x.gcRoll === String(gcRoll || '').trim()
  );
  if (!s) return res.status(401).json({ ok: false, error: 'Student not found — check both roll numbers' });
  const token = await issueSession('student', s.id, s.name);
  if (!token) return res.status(500).json(SESSION_CREATE_FAILED);
  res.json({ ok: true, student: s, token });
});

/* Everything below this line requires a valid session token. */
app.use(requireAuth);

app.post('/api/auth/logout', async (req, res) => {
  // The invalidation (a delete in the sessions collection) must be
  // durable before we confirm it — same serverless reasoning as the
  // logins.
  await sessions.remove(req.actor.token);
  res.json({ ok: true });
});

/* Self-service password change (Teacher / Super Admin). The caller must
   prove the CURRENT password; the new one is stored as a scrypt hash and
   every OTHER session of this user is signed out (so a session left open
   somewhere else dies), while the session making the change stays valid.
   Students have no password — they sign in with their two roll numbers —
   so a student token gets a clear 400. (The Super Admin's reset-password
   endpoint for teachers is separate and unchanged.) */
app.post('/api/auth/change-password', async (req, res) => {
  const a = req.actor;
  if (a.role === 'student') {
    return res.status(400).json({ ok: false, error: 'Students do not have a password — students sign in with their College Roll No. and GC Roll No.' });
  }
  const { currentPassword, newPassword } = req.body || {};
  if (!currentPassword || !newPassword) {
    return res.status(400).json({ ok: false, error: 'Enter your current password and a new password.' });
  }
  if (!verifyPassword(currentPassword, a.record.password)) {
    return res.status(401).json({ ok: false, error: 'Current password is incorrect.' });
  }
  if (String(newPassword).length < 8) {
    return res.status(400).json({ ok: false, error: 'New password must be at least 8 characters long.' });
  }
  if (String(newPassword) === String(currentPassword)) {
    return res.status(400).json({ ok: false, error: 'New password must be different from your current password.' });
  }
  a.record.password = hashPassword(newPassword);
  store.persist();
  // The password change (main document) and the invalidation of the
  // user's other sessions (sessions collection) must both be durable
  // before we confirm them.
  await sessions.removeForUser(a.role, a.id, a.token);
  await store.saveNow();
  res.json({ ok: true });
});

/* ---------------------------- Bootstrap ----------------------------- */
/* Scoped per role: a student receives only his own record; a teacher
   receives students WITHOUT GC Roll numbers (the GC Roll is half of the
   student login, so it is never broadcast); the Super Admin sees all. */
app.get('/api/bootstrap', (req, res) => {
  const { teachers, subjects, students } = db();
  const a = req.actor;
  if (a.role === 'admin') {
    return res.json({ teachers: teachers.map(({ password, ...t }) => t), subjects, students });
  }
  if (a.role === 'teacher') {
    return res.json({
      teachers: teachers.map((t) => ({ id: t.id, teacherId: t.teacherId, name: t.name, department: t.department, shift: t.shift })),
      subjects,
      students: students.map(({ gcRoll, ...s }) => s),
    });
  }
  return res.json({
    teachers: teachers.map((t) => ({ id: t.id, teacherId: t.teacherId, name: t.name })),
    subjects,
    students: students.filter((s) => s.id === a.id),
  });
});

/* --------------------------- Registration --------------------------- */

app.post('/api/students', (req, res) => {
  if (!requireStaff(req, res)) return;
  const b = req.body || {};
  const required = ['name', 'collegeRoll', 'gcRoll', 'phone', 'department', 'session', 'shift'];
  for (const f of required) if (!b[f] || !String(b[f]).trim()) return res.status(400).json({ ok: false, error: `Missing field: ${f}` });
  if (db().students.some((s) => s.collegeRoll === String(b.collegeRoll).trim()))
    return res.status(400).json({ ok: false, error: 'A student with this College Roll No already exists' });
  const st = {
    id: `ST-${++db().counters.student}`,
    name: String(b.name).trim(),
    collegeRoll: String(b.collegeRoll).trim(),
    gcRoll: String(b.gcRoll).trim(),
    phone: String(b.phone).trim(),
    department: String(b.department).trim(),
    program: String(b.program || '').trim() || 'BS-IT',
    semester: SEMESTER_VALUES.includes(String(b.semester || '').trim()) ? String(b.semester).trim() : '7th',
    session: String(b.session).trim(),
    shift: String(b.shift).trim(),
    active: true,
    cardVersion: 1,
  };
  db().students.push(st);
  store.persist();
  res.json({ ok: true, student: st });
});

/* Bulk CSV import. The client previews and flags rows first; this endpoint
   re-validates every row on the server, imports the valid ones and reports
   each skipped row — duplicates (existing or repeated inside the file) and
   incomplete rows never corrupt the student list. */
app.post('/api/students/bulk', (req, res) => {
  if (!requireStaff(req, res)) return;
  const rows = Array.isArray(req.body && req.body.students) ? req.body.students : [];
  const required = ['name', 'collegeRoll', 'gcRoll', 'phone', 'department', 'session', 'shift'];
  const seen = new Set(db().students.map((s) => s.collegeRoll));
  const results = [];
  let imported = 0;
  rows.forEach((b, i) => {
    const row = i + 1;
    const missing = required.filter((f) => !b || !String(b[f] ?? '').trim());
    if (missing.length) {
      results.push({ row, ok: false, error: `Missing field(s): ${missing.join(', ')}` });
      return;
    }
    const roll = String(b.collegeRoll).trim();
    if (seen.has(roll)) {
      results.push({ row, collegeRoll: roll, ok: false, error: `Duplicate College Roll No. ${roll} — already registered or repeated in this file` });
      return;
    }
    seen.add(roll);
    const st = {
      id: `ST-${++db().counters.student}`,
      name: String(b.name).trim(),
      collegeRoll: roll,
      gcRoll: String(b.gcRoll).trim(),
      phone: String(b.phone).trim(),
      department: String(b.department).trim(),
      program: String(b.program || '').trim() || 'BS-IT', // optional in CSV — defaults to BS-IT
      semester: SEMESTER_VALUES.includes(String(b.semester || '').trim()) ? String(b.semester).trim() : '7th', // optional in CSV
      session: String(b.session).trim(),
      shift: String(b.shift).trim(),
      active: true,
      cardVersion: 1,
    };
    db().students.push(st);
    imported++;
    results.push({ row, collegeRoll: roll, ok: true, student: st });
  });
  if (imported) store.persist();
  res.json({ ok: true, imported, skipped: results.length - imported, results });
});

/* Super Admin only: permanently remove a student (left the college, or
   registered by mistake). His QR card disappears with his record, and his
   attendance records and leave applications are deleted with him.
   Teachers cannot do this — they ask the Super Admin. Prefer deactivation
   (below), which keeps the student's history intact. */
app.delete('/api/students/:id', async (req, res) => {
  if (!requireAdmin(req, res)) return;
  const st = studentById(req.params.id);
  if (!st) return res.status(404).json({ ok: false, error: 'Student not found' });
  db().students = db().students.filter((s) => s.id !== st.id);
  db().attendance = db().attendance.filter((a) => a.studentId !== st.id);
  db().leaves = db().leaves.filter((l) => l.studentId !== st.id);
  store.persist();
  // The student's sessions are stripped from the sessions collection,
  // and the record deletion is flushed — both durable before we reply.
  await sessions.removeForUser('student', st.id);
  await store.saveNow();
  res.json({ ok: true, removed: { id: st.id, name: st.name, collegeRoll: st.collegeRoll } });
});

/* Super Admin only: deactivate a student. The record and all history stay;
   a deactivated student is clearly labelled and cannot be marked present
   or absent, and his QR card no longer marks attendance. */
app.post('/api/students/:id/deactivate', (req, res) => {
  if (!requireAdmin(req, res)) return;
  const st = studentById(req.params.id);
  if (!st) return res.status(404).json({ ok: false, error: 'Student not found' });
  st.active = false;
  st.deactivatedAt = new Date().toISOString();
  addAudit({
    type: 'student-deactivate', ...auditActor(req),
    studentId: st.id, studentName: st.name, collegeRoll: st.collegeRoll,
    reason: (req.body && req.body.reason) || '',
  });
  store.persist();
  res.json({ ok: true, student: st });
});

/* Super Admin only: reactivate a previously deactivated student. */
app.post('/api/students/:id/reactivate', (req, res) => {
  if (!requireAdmin(req, res)) return;
  const st = studentById(req.params.id);
  if (!st) return res.status(404).json({ ok: false, error: 'Student not found' });
  st.active = true;
  delete st.deactivatedAt;
  addAudit({
    type: 'student-reactivate', ...auditActor(req),
    studentId: st.id, studentName: st.name, collegeRoll: st.collegeRoll,
  });
  store.persist();
  res.json({ ok: true, student: st });
});

/* Super Admin / authorized Teacher: reissue a student's QR ID card (lost or
   damaged card). The QR payload never changes — it is still only the
   student's College Roll No. — the reissue is recorded in the audit log. */
app.post('/api/students/:id/reissue-card', (req, res) => {
  if (!requireStaff(req, res)) return;
  const st = studentById(req.params.id);
  if (!st) return res.status(404).json({ ok: false, error: 'Student not found' });
  st.cardVersion = (st.cardVersion || 1) + 1;
  st.cardReissuedAt = new Date().toISOString();
  addAudit({
    type: 'card-reissue', ...auditActor(req),
    studentId: st.id, studentName: st.name, collegeRoll: st.collegeRoll,
    reason: `Card reissued (version ${st.cardVersion})`,
  });
  store.persist();
  res.json({ ok: true, student: st, cardVersion: st.cardVersion });
});

/* Teacher creation is a Super Admin action (audit P0). The password is
   stored only as a scrypt hash. */
app.post('/api/teachers', (req, res) => {
  if (!requireAdmin(req, res)) return;
  const b = req.body || {};
  const required = ['name', 'teacherId', 'department', 'shift', 'password'];
  for (const f of required) if (!b[f] || !String(b[f]).trim()) return res.status(400).json({ ok: false, error: `Missing field: ${f}` });
  if (db().teachers.some((t) => t.teacherId === String(b.teacherId).trim()))
    return res.status(400).json({ ok: false, error: 'A teacher with this Teacher ID already exists' });
  const t = {
    id: String(b.teacherId).trim(),
    teacherId: String(b.teacherId).trim(),
    name: String(b.name).trim(),
    department: String(b.department).trim(),
    shift: String(b.shift).trim(),
    password: hashPassword(String(b.password)),
  };
  db().teachers.push(t);
  store.persist();
  const { password: _pw, ...safe } = t;
  res.json({ ok: true, teacher: safe });
});

/* --------------------- Super Admin: teacher control -------------------- */

app.get('/api/admin/teachers', (req, res) => {
  if (!requireAdmin(req, res)) return;
  res.json({ ok: true, teachers: db().teachers.map(({ password, ...t }) => t) });
});

app.delete('/api/teachers/:id', async (req, res) => {
  if (!requireAdmin(req, res)) return;
  const t = db().teachers.find((x) => x.id === req.params.id || x.teacherId === req.params.id);
  if (!t) return res.status(404).json({ ok: false, error: 'Teacher not found' });
  db().teachers = db().teachers.filter((x) => x.teacherId !== t.teacherId);
  store.persist();
  // The teacher's sessions are stripped from the sessions collection,
  // and the record deletion is flushed — both durable before we reply.
  await sessions.removeForUser('teacher', t.teacherId);
  await store.saveNow();
  res.json({ ok: true, removed: { teacherId: t.teacherId, name: t.name } });
});

app.post('/api/teachers/:id/reset-password', async (req, res) => {
  if (!requireAdmin(req, res)) return;
  const t = db().teachers.find((x) => x.id === req.params.id || x.teacherId === req.params.id);
  if (!t) return res.status(404).json({ ok: false, error: 'Teacher not found' });
  const password = req.body && req.body.password;
  if (!password || !String(password).trim()) return res.status(400).json({ ok: false, error: 'New password is required' });
  t.password = hashPassword(String(password));
  store.persist();
  // A reset replaces the credential, so every session the teacher
  // holds (authenticated under the old password) is signed out in the
  // sessions collection before we confirm.
  await sessions.removeForUser('teacher', t.teacherId);
  res.json({ ok: true, teacherId: t.teacherId });
});

app.post('/api/admin/reset-demo', async (req, res) => {
  if (!requireAdmin(req, res)) return;
  const adminRecord = req.actor.record;
  store.reset();
  // The reset wipes ALL sessions (including the caller's) from the
  // sessions collection — then hands back a fresh token for the same
  // Super Admin so his console keeps working.
  await sessions.clear();
  const token = await issueSession('admin', adminRecord.id, adminRecord.name);
  if (!token) return res.status(500).json(SESSION_CREATE_FAILED);
  // The wiped main document must be durable before the client starts
  // working against the fresh seed (the fresh session is already
  // durable — it lives in the sessions collection, not this document).
  await store.saveNow();
  const { password: _pw, ...safe } = (db().admins || [])[0] || adminRecord;
  res.json({ ok: true, message: 'Demo data has been reset to the original seed.', token, admin: { ...safe, role: 'superadmin' } });
});

app.post('/api/subjects', (req, res) => {
  if (!requireStaff(req, res)) return;
  const b = req.body || {};
  if (!b.name || !b.department) return res.status(400).json({ ok: false, error: 'Missing field: name/department' });
  const sub = { id: `SUB-${++db().counters.subject}`, name: String(b.name).trim(), department: String(b.department).trim() };
  db().subjects.push(sub);
  store.persist();
  res.json({ ok: true, subject: sub });
});

/* ----------------------------- Settings ----------------------------- */

app.get('/api/settings', (req, res) => {
  if (!requireStaff(req, res)) return;
  res.json({ ok: true, defaulterThreshold: defaulterThreshold() });
});

app.post('/api/settings', (req, res) => {
  if (!requireAdmin(req, res)) return;
  const t = Number(req.body && req.body.defaulterThreshold);
  if (!Number.isFinite(t) || t < 1 || t > 100) return res.status(400).json({ ok: false, error: 'Defaulter threshold must be a number between 1 and 100.' });
  if (!db().settings) db().settings = {};
  db().settings.defaulterThreshold = t;
  store.persist();
  res.json({ ok: true, defaulterThreshold: t });
});

/* ----------------------------- Lectures ----------------------------- */

function approvedLeaveCovers(studentId, date) {
  return db().leaves.some((l) => l.studentId === studentId && l.status === 'Approved' && l.fromDate <= date && date <= l.toDate);
}

/* When a lecture comes into existence, students of that class who are on
   APPROVED leave for that date immediately get their Leave record — the
   approval may have happened before the lecture was ever opened. */
function backfillLeaveForLecture(lecture) {
  db().students
    .filter((s) => s.department === lecture.department && s.session === lecture.session && s.shift === lecture.shift && isActive(s))
    .forEach((s) => {
      if (!approvedLeaveCovers(s.id, lecture.date)) return;
      const exists = db().attendance.some((a) => a.lectureId === lecture.id && a.studentId === s.id);
      if (!exists) db().attendance.push({ id: `ATT-${++db().counters.attendance}`, lectureId: lecture.id, studentId: s.id, status: 'Leave' });
    });
}

function findOrCreateLecture({ date, department, session, shift, subject, teacherId }) {
  let lec = db().lectures.find(
    (l) => l.date === date && l.department === department && l.session === session &&
      l.shift === shift && l.subject === subject && l.teacherId === teacherId
  );
  if (!lec) {
    const t = db().teachers.find((x) => x.teacherId === teacherId);
    lec = {
      id: `LEC-${++db().counters.lecture}`,
      date, department, session, shift, subject,
      teacherId, teacherName: t ? t.name : '',
    };
    db().lectures.push(lec);
    backfillLeaveForLecture(lec);
  }
  return lec;
}

function rosterFor(lecture) {
  return db().students
    .filter((s) => s.department === lecture.department && s.session === lecture.session && s.shift === lecture.shift)
    .map((s) => {
      const rec = db().attendance.find((a) => a.lectureId === lecture.id && a.studentId === s.id);
      return { ...s, status: rec ? rec.status : null };
    });
}

/* Teachers never receive GC Roll numbers (half of the student login). */
function scopeRosterForActor(lecture, actorRole) {
  const roster = rosterFor(lecture);
  if (actorRole !== 'teacher') return roster;
  return roster.map(({ gcRoll, ...s }) => s);
}

// Roster for one lecture (teacher selects Department + Session + Shift + Subject).
app.post('/api/lectures/roster', (req, res) => {
  if (!requireStaff(req, res)) return;
  const teacherId = markingTeacherId(req, res);
  if (!teacherId) return;
  const b = req.body || {};
  const date = b.date || todayStr();
  const existing = db().lectures.find(
    (l) => l.date === date && l.department === b.department && l.session === b.session &&
      l.shift === b.shift && l.subject === b.subject && l.teacherId === teacherId
  );
  const scopeStudents = db().students.filter(
    (s) => s.department === b.department && s.session === b.session && s.shift === b.shift
  );
  if (!existing) {
    const roster = scopeStudents.map((s) => ({ ...s, status: null }));
    return res.json({ ok: true, lecture: null, roster: req.actor.role === 'teacher' ? roster.map(({ gcRoll, ...s }) => s) : roster });
  }
  res.json({ ok: true, lecture: existing, roster: scopeRosterForActor(existing, req.actor.role) });
});

app.post('/api/attendance/mark', (req, res) => {
  if (!requireStaff(req, res)) return;
  const teacherId = markingTeacherId(req, res);
  if (!teacherId) return;
  const b = req.body || {};
  const student = studentById(b.studentId);
  if (!student) return res.status(404).json({ ok: false, error: 'Student not found' });
  if (!isActive(student))
    return res.status(400).json({ ok: false, error: `${student.name} is deactivated and cannot be marked. Ask the Super Admin to reactivate the student first.` });
  if (student.department !== b.department || student.session !== b.session || student.shift !== b.shift)
    return res.status(400).json({ ok: false, error: 'This student is not in the selected class (Department + Session + Shift)' });
  const newStatus = b.status || 'Present';
  if (!MARK_STATUSES.includes(newStatus))
    return res.status(400).json({ ok: false, error: `Invalid attendance status "${newStatus}" — use Present, Late or Absent.` });
  const lecture = findOrCreateLecture({
    date: b.date || todayStr(), department: b.department, session: b.session,
    shift: b.shift, subject: b.subject, teacherId,
  });
  let rec = db().attendance.find((a) => a.lectureId === lecture.id && a.studentId === student.id);
  if (rec) {
    if (rec.status === newStatus) {
      // Same status again — no second record, no change.
      return res.json({ ok: true, lecture, record: rec, studentName: student.name, alreadyMarked: true });
    }
    // Changing attendance that is already marked is a CORRECTION: a reason
    // is required and the change is written to the audit log.
    const reason = String(b.reason || '').trim();
    if (!reason)
      return res.status(400).json({ ok: false, error: 'A reason is required to change attendance that is already marked.' });
    const oldStatus = rec.status;
    rec.status = newStatus;
    addAudit({
      type: 'attendance-correction', ...auditActor(req),
      studentId: student.id, studentName: student.name, collegeRoll: student.collegeRoll,
      lectureId: lecture.id, ...lectureSnapshot(lecture), oldStatus, newStatus, reason,
    });
    store.persist();
    return res.json({ ok: true, lecture, record: rec, studentName: student.name, corrected: true });
  }
  rec = { id: `ATT-${++db().counters.attendance}`, lectureId: lecture.id, studentId: student.id, status: newStatus, markedBy: teacherId };
  db().attendance.push(rec);
  store.persist();
  res.json({ ok: true, lecture, record: rec, studentName: student.name });
});

/* QR scan marking. The QR code contains ONLY the student's College Roll
   No. — the server resolves it against the student records. Unknown or
   deactivated rolls are rejected; a second scan in the same lecture
   reports "already marked" and never creates a duplicate record. */
app.post('/api/attendance/scan', (req, res) => {
  if (!requireStaff(req, res)) return;
  const teacherId = markingTeacherId(req, res);
  if (!teacherId) return;
  const b = req.body || {};
  let roll = String(b.roll ?? b.text ?? '').trim();
  // Tolerate cards printed with the old multi-field format: pull the roll out.
  const legacy = roll.match(/College Roll No:\s*([0-9A-Za-z-]+)/);
  if (legacy) roll = legacy[1];
  const student = roll ? studentByRoll(roll) : null;
  if (!student)
    return res.status(404).json({ ok: false, error: `QR code not recognised — no student with College Roll No. "${roll || '?'}" is registered. Attendance not marked.` });
  if (!isActive(student))
    return res.status(400).json({ ok: false, error: `${student.name} (College Roll ${student.collegeRoll}) is deactivated — attendance cannot be marked for this student.` });
  if (student.department !== b.department || student.session !== b.session || student.shift !== b.shift)
    return res.status(400).json({ ok: false, error: `${student.name} is not in the selected class (Department + Session + Shift) — scan refused.` });
  const lecture = findOrCreateLecture({
    date: b.date || todayStr(), department: b.department, session: b.session,
    shift: b.shift, subject: b.subject, teacherId,
  });
  let rec = db().attendance.find((a) => a.lectureId === lecture.id && a.studentId === student.id);
  if (rec && rec.status === 'Present') {
    return res.json({ ok: true, alreadyMarked: true, lecture, record: rec, studentName: student.name, message: `${student.name} is already marked present for this lecture.` });
  }
  if (rec) {
    // Was marked something else earlier (e.g. Absent) and the student has
    // now presented his card — correct it and audit the change.
    const oldStatus = rec.status;
    rec.status = 'Present';
    addAudit({
      type: 'attendance-correction', ...auditActor(req),
      studentId: student.id, studentName: student.name, collegeRoll: student.collegeRoll,
      lectureId: lecture.id, ...lectureSnapshot(lecture), oldStatus, newStatus: 'Present', reason: 'Student presented QR card in the lecture (scan)',
    });
    store.persist();
    return res.json({ ok: true, corrected: true, lecture, record: rec, studentName: student.name });
  }
  rec = { id: `ATT-${++db().counters.attendance}`, lectureId: lecture.id, studentId: student.id, status: 'Present', markedBy: teacherId };
  db().attendance.push(rec);
  store.persist();
  res.json({ ok: true, lecture, record: rec, studentName: student.name });
});

app.post('/api/attendance/mark-all-absent', (req, res) => {
  if (!requireStaff(req, res)) return;
  const teacherId = markingTeacherId(req, res);
  if (!teacherId) return;
  const b = req.body || {};
  const lecture = findOrCreateLecture({
    date: b.date || todayStr(), department: b.department, session: b.session,
    shift: b.shift, subject: b.subject, teacherId,
  });
  let marked = 0;
  rosterFor(lecture).forEach((s) => {
    if (!s.status && isActive(s)) {
      db().attendance.push({ id: `ATT-${++db().counters.attendance}`, lectureId: lecture.id, studentId: s.id, status: 'Absent', markedBy: teacherId });
      marked++;
    }
  });
  if (marked > 0) {
    addAudit({
      type: 'mark-all-absent', ...auditActor(req),
      lectureId: lecture.id, ...lectureSnapshot(lecture), count: marked,
      reason: `Lecture closed — ${marked} unmarked student(s) marked Absent`,
    });
  }
  store.persist();
  res.json({ ok: true, lecture, marked });
});

/* Audit log — Super Admin only. */
app.get('/api/audit', (req, res) => {
  if (!requireAdmin(req, res)) return;
  const list = Array.isArray(db().audit) ? [...db().audit].reverse() : [];
  res.json({ ok: true, audit: list });
});

/* ----------------------------- Overview ----------------------------- */
/* Staff only. All percentages come from the shared stats helper, so the
   overview, defaulters, student summary and reports always agree.
   A teacher's overview is scoped to his own lectures. */
app.get('/api/overview', (req, res) => {
  if (!requireStaff(req, res)) return;
  const f = { department: req.query.department || '', session: req.query.session || '', shift: req.query.shift || '' };
  const subject = req.query.subject || '';
  const teacherId = req.actor.role === 'teacher' ? req.actor.id : '';
  const idx = stats.buildIndex(db());
  const students = db().students.filter((s) => inScope(s, f));
  const lectures = db().lectures.filter((l) => inScope(l, f) && (!subject || l.subject === subject) && (!teacherId || l.teacherId === teacherId));

  const aggregate = (lecs) => {
    let attended = 0; let eligible = 0;
    students.forEach((s) => {
      const agg = stats.studentStats(db(), idx, s, lecs);
      attended += agg.attended; eligible += agg.eligible;
    });
    return { present: attended, total: eligible, percentage: stats.pct(attended, eligible) };
  };

  const today = todayStr();
  const todayLectures = lectures.filter((l) => l.date === today);
  const overall = aggregate(lectures);
  const todayAgg = aggregate(todayLectures);

  const groupSummary = (keyFn, keys) =>
    keys.map((key) => {
      const ls = lectures.filter((l) => keyFn(l) === key);
      const agg = aggregate(ls);
      return { name: key, lectures: ls.length, present: agg.present, total: agg.total, percentage: agg.percentage };
    }).filter((x) => x.lectures > 0);

  res.json({
    ok: true,
    counts: {
      students: students.length,
      teachers: db().teachers.length,
      subjects: db().subjects.length,
      lectures: lectures.length,
      todayLectures: todayLectures.length,
    },
    overall,
    today: todayAgg,
    byDepartment: groupSummary((l) => l.department, [...new Set(db().lectures.map((l) => l.department))]),
    bySubject: groupSummary((l) => l.subject, [...new Set(db().lectures.map((l) => l.subject))]),
  });
});

/* ------------------------------ Reports ----------------------------- */

app.get('/api/reports/register', (req, res) => {
  if (!requireStaff(req, res)) return;
  const date = req.query.date || todayStr();
  const f = { department: req.query.department || '', session: req.query.session || '', shift: req.query.shift || '' };
  const subject = req.query.subject || '';
  const teacherId = req.actor.role === 'teacher' ? req.actor.id : '';
  const lectures = db().lectures
    .filter((l) => l.date === date && inScope(l, f) && (!subject || l.subject === subject) && (!teacherId || l.teacherId === teacherId))
    .sort((a, b) => a.subject.localeCompare(b.subject));
  res.json({
    ok: true,
    date,
    lectures: lectures.map((l) => ({ ...l, roster: scopeRosterForActor(l, req.actor.role) })),
  });
});

function scopedStudentPercentages(f, subject, teacherId) {
  const idx = stats.buildIndex(db());
  return db().students.filter((s) => inScope(s, f)).map((s) => {
    const lectures = db().lectures.filter(
      (l) => stats.sameScope(l, s) && (!subject || l.subject === subject) && (!teacherId || l.teacherId === teacherId)
    );
    const agg = stats.studentStats(db(), idx, s, lectures);
    return {
      student: s, present: agg.present, late: agg.late, absent: agg.absent, leave: agg.leave,
      notMarked: agg.notMarked, total: agg.eligible, percentage: agg.percentage,
    };
  });
}

app.get('/api/reports/defaulters', (req, res) => {
  if (!requireStaff(req, res)) return;
  const f = { department: req.query.department || '', session: req.query.session || '', shift: req.query.shift || '' };
  const subject = req.query.subject || '';
  const teacherId = req.actor.role === 'teacher' ? req.actor.id : '';
  const threshold = defaulterThreshold();
  const list = scopedStudentPercentages(f, subject, teacherId)
    .filter((x) => x.total > 0 && x.percentage < threshold)
    .sort((a, b) => a.percentage - b.percentage);
  res.json({ ok: true, defaulters: list, threshold });
});

app.get('/api/reports/absent-today', (req, res) => {
  if (!requireStaff(req, res)) return;
  const today = todayStr();
  const f = { department: req.query.department || '', session: req.query.session || '', shift: req.query.shift || '' };
  const teacherId = req.actor.role === 'teacher' ? req.actor.id : '';
  const todayLectures = db().lectures.filter((l) => l.date === today && inScope(l, f) && (!teacherId || l.teacherId === teacherId));
  const ids = new Set(todayLectures.map((l) => l.id));
  const absentRecs = db().attendance.filter((a) => ids.has(a.lectureId) && a.status === 'Absent');
  const seen = new Map();
  absentRecs.forEach((a) => {
    const s = studentById(a.studentId);
    if (s && !seen.has(s.id)) seen.set(s.id, { student: s, subject: (lectureById(a.lectureId) || {}).subject || '' });
  });
  res.json({ ok: true, date: today, absent: [...seen.values()] });
});

/* Range report behind the Reports Center: detailed rows (one per student
   per eligible lecture, "Not Marked" rows synthesised), per-student
   summary, teacher-wise and monthly aggregates — all filters combined
   server-side. Teachers are scoped to their own lectures by the token. */
app.get('/api/reports/query', (req, res) => {
  if (!requireStaff(req, res)) return;
  const actorTeacherId = req.actor.role === 'teacher' ? req.actor.id : null;
  const filters = {
    from: req.query.from || '', to: req.query.to || '',
    department: req.query.department || '', session: req.query.session || '',
    semester: req.query.semester || '', shift: req.query.shift || '',
    subject: req.query.subject || '', teacherId: req.query.teacherId || '',
    status: req.query.status || '', collegeRoll: req.query.collegeRoll || '',
    threshold: defaulterThreshold(),
  };
  const result = stats.runReportQuery(db(), filters, actorTeacherId);
  const { allRows, ...pub } = result; // allRows is an internal aggregate input — not sent twice
  res.json({ ok: true, ...pub });
});

/* ------------------------------ Exports ----------------------------- */
/* Server-side, so role scoping applies: staff only (a student token
   gets 403), teachers export only their own lectures' data. Every
   download is written to the export history. */

function exportFiltersFrom(req) {
  return {
    from: req.query.from || '', to: req.query.to || '',
    department: req.query.department || '', session: req.query.session || '',
    semester: req.query.semester || '', shift: req.query.shift || '',
    subject: req.query.subject || '', teacherId: req.query.teacherId || '',
    status: req.query.status || '', collegeRoll: req.query.collegeRoll || '',
    threshold: defaulterThreshold(),
  };
}

app.get('/api/exports/preview', (req, res) => {
  if (!requireStaff(req, res)) return;
  const type = String(req.query.type || 'summary');
  const actorTeacherId = req.actor.role === 'teacher' ? req.actor.id : null;
  const prepared = exportLib.prepareExport(db(), type, exportFiltersFrom(req), actorTeacherId);
  if (!prepared) return res.status(400).json({ ok: false, error: `Unknown export type "${type}"` });
  res.json({ ok: true, type, count: prepared.count, sample: prepared.sample, headers: prepared.headers, filename: prepared.filename, filtersLine: prepared.filtersLine });
});

app.get('/api/exports/download', async (req, res) => {
  if (!requireStaff(req, res)) return;
  const type = String(req.query.type || 'summary');
  const format = String(req.query.format || 'csv').toLowerCase();
  if (!['csv', 'xlsx', 'pdf'].includes(format)) return res.status(400).json({ ok: false, error: `Unknown export format "${format}"` });
  const actorTeacherId = req.actor.role === 'teacher' ? req.actor.id : null;
  const prepared = exportLib.prepareExport(db(), type, exportFiltersFrom(req), actorTeacherId);
  if (!prepared) return res.status(400).json({ ok: false, error: `Unknown export type "${type}"` });

  if (!Array.isArray(db().exports)) db().exports = [];
  if (!db().counters) db().counters = {};
  db().counters.export = (db().counters.export || 0) + 1;
  db().exports.push({
    id: `EXP-${db().counters.export}`,
    at: new Date().toISOString(),
    byRole: req.actor.role, byId: req.actor.id, byName: req.actor.name,
    type, format, filters: prepared.filtersLine, rowCount: prepared.count,
  });
  store.persist();

  const filename = `${prepared.filename}.${format}`;
  try {
    if (format === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      return res.send(exportLib.csvBuffer(prepared));
    }
    if (format === 'xlsx') {
      const buf = await exportLib.xlsxBuffer(prepared);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      return res.send(buf);
    }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return exportLib.pdfToResponse(prepared, res, {
      byName: req.actor.name, byRole: req.actor.role,
      at: new Date().toLocaleString('en-GB', { timeZone: 'Asia/Karachi' }),
    });
  } catch (err) {
    if (!res.headersSent) return res.status(500).json({ ok: false, error: `Export failed: ${err.message}` });
    res.end();
  }
});

app.get('/api/exports/history', (req, res) => {
  if (!requireStaff(req, res)) return;
  const all = Array.isArray(db().exports) ? [...db().exports].reverse() : [];
  const list = req.actor.role === 'admin' ? all : all.filter((e) => e.byId === req.actor.id && e.byRole === req.actor.role);
  res.json({ ok: true, history: list.slice(0, 200) });
});

/* --------------------------- Student view --------------------------- */

app.get('/api/student/:id/summary', (req, res) => {
  // A student may read only his own summary; staff may read any.
  if (req.actor.role === 'student' && req.actor.id !== req.params.id) {
    return res.status(403).json({ ok: false, error: 'Forbidden — students can only view their own attendance.' });
  }
  const s = studentById(req.params.id);
  if (!s) return res.status(404).json({ ok: false, error: 'Student not found' });
  const idx = stats.buildIndex(db());
  const lectures = db().lectures
    .filter((l) => l.department === s.department && l.session === s.session && l.shift === s.shift)
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  const recOf = (lecId) => db().attendance.find((a) => a.lectureId === lecId && a.studentId === s.id);
  const withStatus = lectures.map((l) => ({ ...l, status: (recOf(l.id) || {}).status || 'Not Marked' }));

  const agg = stats.studentStats(db(), idx, s, lectures);
  const overall = {
    present: agg.present, late: agg.late, absent: agg.absent, leave: agg.leave,
    notMarked: agg.notMarked, total: agg.eligible, percentage: agg.percentage,
  };

  const subjects = [...new Set(lectures.map((l) => l.subject))].map((name) => {
    const sub = stats.studentStats(db(), idx, s, lectures.filter((l) => l.subject === name));
    return {
      name, present: sub.present, late: sub.late, absent: sub.absent, leave: sub.leave,
      total: sub.eligible, percentage: sub.percentage,
    };
  });

  const today = todayStr();
  res.json({
    ok: true,
    student: s,
    overall,
    subjects,
    todayLectures: withStatus.filter((l) => l.date === today),
    history: withStatus,
    leaves: db().leaves.filter((l) => l.studentId === s.id),
  });
});

/* ------------------------------- Leaves ----------------------------- */

app.get('/api/leaves', (req, res) => {
  if (req.actor.role === 'student') {
    return res.json({ ok: true, leaves: db().leaves.filter((l) => l.studentId === req.actor.id) });
  }
  res.json({ ok: true, leaves: db().leaves });
});

const LEAVE_TYPES = ['Sick Leave', 'Casual Leave', 'Emergency Leave', 'Other'];
const LEAVE_REASONS = ['Fever / Illness', 'Medical Appointment', 'Family Function', 'Family Emergency', 'Personal Work', 'Other'];
const SEMESTERS = ['1st Semester', '2nd Semester', '3rd Semester', '4th Semester', '5th Semester', '6th Semester', '7th Semester', '8th Semester'];

app.post('/api/leaves', (req, res) => {
  // Only a student can apply, and only for himself — the record comes
  // from the session token, never from the request body.
  if (req.actor.role !== 'student') return res.status(403).json({ ok: false, error: 'Only students can submit leave applications.' });
  const b = req.body || {};
  const s = req.actor.record;
  if (!b.fromDate || !b.toDate || !b.reason) return res.status(400).json({ ok: false, error: 'Fill all leave fields' });
  if (b.toDate < b.fromDate) return res.status(400).json({ ok: false, error: 'To Date cannot be before From Date' });
  // Total days, inclusive of both the first and the last day.
  const totalDays = Math.round((new Date(b.toDate) - new Date(b.fromDate)) / 86400000) + 1;
  const leave = {
    id: `LV-${++db().counters.leave}`,
    studentId: s.id, studentName: s.name, collegeRoll: s.collegeRoll, gcRoll: s.gcRoll,
    // Department / Session come prefilled from the student's record but are
    // selectable on the form, so honour what was submitted.
    department: b.department ? String(b.department).trim() : s.department,
    session: b.session ? String(b.session).trim() : s.session,
    shift: s.shift,
    semester: SEMESTERS.includes(b.semester) ? b.semester : '',
    leaveType: LEAVE_TYPES.includes(b.leaveType) ? b.leaveType : 'Other',
    fromDate: b.fromDate, toDate: b.toDate, totalDays,
    reason: LEAVE_REASONS.includes(b.reason) ? b.reason : String(b.reason).trim(),
    reasonDetail: b.reasonDetail ? String(b.reasonDetail).trim() : '',
    contact: b.contact ? String(b.contact).trim() : s.phone,
    status: 'Pending', decidedBy: '', appliedOn: todayStr(),
    // Online submission: the application date above is set by the server at
    // submission time (never typed by the student), and the student's full
    // name is applied as his electronic signature with this timestamp.
    signedBy: s.name, signedAt: new Date().toISOString(),
  };
  db().leaves.push(leave);
  store.persist();
  res.json({ ok: true, leave });
});

app.post('/api/leaves/:id/decision', (req, res) => {
  if (!requireStaff(req, res)) return;
  const leave = db().leaves.find((l) => l.id === req.params.id);
  if (!leave) return res.status(404).json({ ok: false, error: 'Leave not found' });
  const decision = req.body && req.body.status;
  if (!['Approved', 'Rejected'].includes(decision)) return res.status(400).json({ ok: false, error: 'Invalid decision' });
  leave.status = decision;
  leave.decidedBy = req.actor.name; // from the token — never the request body
  addAudit({
    type: 'leave-decision', ...auditActor(req),
    leaveId: leave.id, decision,
    studentId: leave.studentId, studentName: leave.studentName, collegeRoll: leave.collegeRoll,
    reason: `Leave ${decision.toLowerCase()} (${leave.fromDate} to ${leave.toDate})`,
  });
  if (decision === 'Approved') {
    const s = studentById(leave.studentId);
    if (s) {
      db().lectures
        .filter((l) => l.department === s.department && l.session === s.session && l.shift === s.shift &&
          l.date >= leave.fromDate && l.date <= leave.toDate)
        .forEach((l) => {
          const rec = db().attendance.find((a) => a.lectureId === l.id && a.studentId === s.id);
          if (!rec) {
            db().attendance.push({ id: `ATT-${++db().counters.attendance}`, lectureId: l.id, studentId: s.id, status: 'Leave' });
          } else if (rec.status === 'Absent') {
            // An Absent recorded before the approval becomes Leave, and
            // the conversion is written to the audit log.
            rec.status = 'Leave';
            addAudit({
              type: 'leave-conversion', ...auditActor(req),
              studentId: s.id, studentName: s.name, collegeRoll: s.collegeRoll,
              lectureId: l.id, ...lectureSnapshot(l), oldStatus: 'Absent', newStatus: 'Leave', reason: 'Approved leave',
            });
          }
        });
    }
  }
  store.persist();
  res.json({ ok: true, leave });
});

/* ------------------------------- Start ------------------------------ */

// Initialise the data store. In demo mode (no MONGO_URI) the seed data is
// loaded synchronously, so the exported app can serve requests straight
// away; with MongoDB Atlas the promise resolves once the data is loaded.
const ready = store.init();

if (require.main === module) {
  // Run directly (`npm start`): serve the API on PORT, exactly as before.
  const PORT = process.env.PORT || 5000;
  ready.then(() => {
    app.listen(PORT, () => console.log(`[RollSync] API server running at http://localhost:${PORT}`));
  });
}

// Exported for Vercel: api/index.js hands every /api/* request to this app
// as a serverless function (an Express app is a valid (req, res) handler).
module.exports = app;
// Exposed for the regression tests: the auth gate's public-path matcher.
app.isPublicPath = isPublicPath;
