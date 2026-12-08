'use strict';

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const store = require('./store');

const app = express();
app.use(cors());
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

/* The client sends the signed-in actor's role/id/name on every request
   (from its login session). Permissions are enforced here on the server —
   e.g. only the Super Admin may deactivate or delete a student. */
function actor(req) {
  const role = String(req.headers['x-actor-role'] || '').toLowerCase();
  return {
    role: ['admin', 'teacher', 'student'].includes(role) ? role : '',
    id: String(req.headers['x-actor-id'] || ''),
    name: String(req.headers['x-actor-name'] || ''),
  };
}
function requireAdmin(req, res) {
  if (actor(req).role === 'admin') return true;
  res.status(403).json({ ok: false, error: 'Forbidden — only the Super Admin can do this.' });
  return false;
}

/* Attendance / card audit trail: who did what, when, and (for attendance
   corrections) the old status, new status and the required reason. */
function addAudit(entry) {
  if (!Array.isArray(db().audit)) db().audit = [];
  if (!db().counters) db().counters = {};
  db().counters.audit = (db().counters.audit || 0) + 1;
  const e = { id: `AUD-${db().counters.audit}`, at: new Date().toISOString(), ...entry };
  db().audit.push(e);
  return e;
}

function pct(present, total) {
  return total ? Math.round((present / total) * 1000) / 10 : 0;
}

/* ------------------------------- Auth ------------------------------- */

app.post('/api/auth/teacher-login', (req, res) => {
  const { teacherId, password } = req.body || {};
  const t = db().teachers.find((x) => x.teacherId === String(teacherId || '').trim());
  if (!t || t.password !== password) {
    return res.status(401).json({ ok: false, error: 'Invalid Teacher ID or password' });
  }
  const { password: _pw, ...safe } = t;
  res.json({ ok: true, teacher: safe });
});

app.post('/api/auth/admin-login', (req, res) => {
  const { adminId, password } = req.body || {};
  const a = (db().admins || []).find((x) => x.id === String(adminId || '').trim());
  if (!a || a.password !== password) {
    return res.status(401).json({ ok: false, error: 'Invalid Super Admin ID or password' });
  }
  const { password: _pw, ...safe } = a;
  res.json({ ok: true, admin: { ...safe, role: 'superadmin' } });
});

app.post('/api/auth/student-login', (req, res) => {
  const { collegeRoll, gcRoll } = req.body || {};
  const s = db().students.find(
    (x) => x.collegeRoll === String(collegeRoll || '').trim() && x.gcRoll === String(gcRoll || '').trim()
  );
  if (!s) return res.status(401).json({ ok: false, error: 'Student not found — check both roll numbers' });
  res.json({ ok: true, student: s });
});

/* ---------------------------- Bootstrap ----------------------------- */

app.get('/api/bootstrap', (req, res) => {
  const { teachers, subjects, students } = db();
  res.json({
    teachers: teachers.map(({ password, ...t }) => t),
    subjects,
    students,
  });
});

/* --------------------------- Registration --------------------------- */

app.post('/api/students', (req, res) => {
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
app.delete('/api/students/:id', (req, res) => {
  if (!requireAdmin(req, res)) return;
  const st = studentById(req.params.id);
  if (!st) return res.status(404).json({ ok: false, error: 'Student not found' });
  db().students = db().students.filter((s) => s.id !== st.id);
  db().attendance = db().attendance.filter((a) => a.studentId !== st.id);
  db().leaves = db().leaves.filter((l) => l.studentId !== st.id);
  store.persist();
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
  const a = actor(req);
  addAudit({
    type: 'student-deactivate', actorRole: a.role, actorId: a.id, actorName: a.name,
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
  const a = actor(req);
  addAudit({
    type: 'student-reactivate', actorRole: a.role, actorId: a.id, actorName: a.name,
    studentId: st.id, studentName: st.name, collegeRoll: st.collegeRoll,
  });
  store.persist();
  res.json({ ok: true, student: st });
});

/* Super Admin / authorized Teacher: reissue a student's QR ID card (lost or
   damaged card). The QR payload never changes — it is still only the
   student's College Roll No. — the reissue is recorded in the audit log. */
app.post('/api/students/:id/reissue-card', (req, res) => {
  const a = actor(req);
  if (!['admin', 'teacher'].includes(a.role)) {
    return res.status(403).json({ ok: false, error: 'Forbidden — only the Super Admin or a Teacher can reissue a card.' });
  }
  const st = studentById(req.params.id);
  if (!st) return res.status(404).json({ ok: false, error: 'Student not found' });
  st.cardVersion = (st.cardVersion || 1) + 1;
  st.cardReissuedAt = new Date().toISOString();
  addAudit({
    type: 'card-reissue', actorRole: a.role, actorId: a.id, actorName: a.name,
    studentId: st.id, studentName: st.name, collegeRoll: st.collegeRoll,
    reason: `Card reissued (version ${st.cardVersion})`,
  });
  store.persist();
  res.json({ ok: true, student: st, cardVersion: st.cardVersion });
});

app.post('/api/teachers', (req, res) => {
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
    password: String(b.password),
  };
  db().teachers.push(t);
  store.persist();
  const { password: _pw, ...safe } = t;
  res.json({ ok: true, teacher: safe });
});

/* --------------------- Super Admin: teacher control -------------------- */

app.get('/api/admin/teachers', (req, res) => {
  res.json({ ok: true, teachers: db().teachers.map(({ password, ...t }) => t) });
});

app.delete('/api/teachers/:id', (req, res) => {
  const t = db().teachers.find((x) => x.id === req.params.id || x.teacherId === req.params.id);
  if (!t) return res.status(404).json({ ok: false, error: 'Teacher not found' });
  db().teachers = db().teachers.filter((x) => x.teacherId !== t.teacherId);
  store.persist();
  res.json({ ok: true, removed: { teacherId: t.teacherId, name: t.name } });
});

app.post('/api/teachers/:id/reset-password', (req, res) => {
  const t = db().teachers.find((x) => x.id === req.params.id || x.teacherId === req.params.id);
  if (!t) return res.status(404).json({ ok: false, error: 'Teacher not found' });
  const password = req.body && req.body.password;
  if (!password || !String(password).trim()) return res.status(400).json({ ok: false, error: 'New password is required' });
  t.password = String(password);
  store.persist();
  res.json({ ok: true, teacherId: t.teacherId });
});

app.post('/api/admin/reset-demo', (req, res) => {
  store.reset();
  res.json({ ok: true, message: 'Demo data has been reset to the original seed.' });
});

app.post('/api/subjects', (req, res) => {
  const b = req.body || {};
  if (!b.name || !b.department) return res.status(400).json({ ok: false, error: 'Missing field: name/department' });
  const sub = { id: `SUB-${++db().counters.subject}`, name: String(b.name).trim(), department: String(b.department).trim() };
  db().subjects.push(sub);
  store.persist();
  res.json({ ok: true, subject: sub });
});

/* ----------------------------- Lectures ----------------------------- */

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

// Roster for one lecture (teacher selects Department + Session + Shift + Subject).
app.post('/api/lectures/roster', (req, res) => {
  const b = req.body || {};
  const date = b.date || todayStr();
  const existing = db().lectures.find(
    (l) => l.date === date && l.department === b.department && l.session === b.session &&
      l.shift === b.shift && l.subject === b.subject && l.teacherId === b.teacherId
  );
  const scopeStudents = db().students.filter(
    (s) => s.department === b.department && s.session === b.session && s.shift === b.shift
  );
  if (!existing) return res.json({ ok: true, lecture: null, roster: scopeStudents.map((s) => ({ ...s, status: null })) });
  res.json({ ok: true, lecture: existing, roster: rosterFor(existing) });
});

app.post('/api/attendance/mark', (req, res) => {
  const b = req.body || {};
  const student = studentById(b.studentId);
  if (!student) return res.status(404).json({ ok: false, error: 'Student not found' });
  if (!isActive(student))
    return res.status(400).json({ ok: false, error: `${student.name} is deactivated and cannot be marked. Ask the Super Admin to reactivate the student first.` });
  if (student.department !== b.department || student.session !== b.session || student.shift !== b.shift)
    return res.status(400).json({ ok: false, error: 'This student is not in the selected class (Department + Session + Shift)' });
  const newStatus = b.status || 'Present';
  const lecture = findOrCreateLecture({
    date: b.date || todayStr(), department: b.department, session: b.session,
    shift: b.shift, subject: b.subject, teacherId: b.teacherId,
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
    const a = actor(req);
    addAudit({
      type: 'attendance-correction', actorRole: a.role || 'teacher', actorId: b.teacherId || a.id, actorName: a.name,
      studentId: student.id, studentName: student.name, collegeRoll: student.collegeRoll,
      lectureId: lecture.id, oldStatus, newStatus, reason,
    });
    store.persist();
    return res.json({ ok: true, lecture, record: rec, studentName: student.name, corrected: true });
  }
  rec = { id: `ATT-${++db().counters.attendance}`, lectureId: lecture.id, studentId: student.id, status: newStatus, markedBy: b.teacherId || actor(req).id };
  db().attendance.push(rec);
  store.persist();
  res.json({ ok: true, lecture, record: rec, studentName: student.name });
});

/* QR scan marking. The QR code contains ONLY the student's College Roll
   No. — the server resolves it against the student records. Unknown or
   deactivated rolls are rejected; a second scan in the same lecture
   reports "already marked" and never creates a duplicate record. */
app.post('/api/attendance/scan', (req, res) => {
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
    shift: b.shift, subject: b.subject, teacherId: b.teacherId,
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
    const a = actor(req);
    addAudit({
      type: 'attendance-correction', actorRole: a.role || 'teacher', actorId: b.teacherId || a.id, actorName: a.name,
      studentId: student.id, studentName: student.name, collegeRoll: student.collegeRoll,
      lectureId: lecture.id, oldStatus, newStatus: 'Present', reason: 'Student presented QR card in the lecture (scan)',
    });
    store.persist();
    return res.json({ ok: true, corrected: true, lecture, record: rec, studentName: student.name });
  }
  rec = { id: `ATT-${++db().counters.attendance}`, lectureId: lecture.id, studentId: student.id, status: 'Present', markedBy: b.teacherId || actor(req).id };
  db().attendance.push(rec);
  store.persist();
  res.json({ ok: true, lecture, record: rec, studentName: student.name });
});

app.post('/api/attendance/mark-all-absent', (req, res) => {
  const b = req.body || {};
  const lecture = findOrCreateLecture({
    date: b.date || todayStr(), department: b.department, session: b.session,
    shift: b.shift, subject: b.subject, teacherId: b.teacherId,
  });
  let marked = 0;
  rosterFor(lecture).forEach((s) => {
    if (!s.status && isActive(s)) {
      db().attendance.push({ id: `ATT-${++db().counters.attendance}`, lectureId: lecture.id, studentId: s.id, status: 'Absent' });
      marked++;
    }
  });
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

app.get('/api/overview', (req, res) => {
  const f = { department: req.query.department || '', session: req.query.session || '', shift: req.query.shift || '' };
  const subject = req.query.subject || '';
  const students = db().students.filter((s) => inScope(s, f));
  const studentIds = new Set(students.map((s) => s.id));
  const lectures = db().lectures.filter((l) => inScope(l, f) && (!subject || l.subject === subject));
  const lectureIds = new Set(lectures.map((l) => l.id));
  const recs = db().attendance.filter((a) => lectureIds.has(a.lectureId) && studentIds.has(a.studentId));
  const present = recs.filter((a) => a.status === 'Present').length;

  const today = todayStr();
  const todayLectures = db().lectures.filter((l) => l.date === today && inScope(l, f) && (!subject || l.subject === subject));
  const todayIds = new Set(todayLectures.map((l) => l.id));
  const todayRecs = db().attendance.filter((a) => todayIds.has(a.lectureId) && studentIds.has(a.studentId));

  const groupSummary = (keyFn, items) =>
    items.map((key) => {
      const ls = lectures.filter((l) => keyFn(l) === key);
      const ids = new Set(ls.map((l) => l.id));
      const rs = recs.filter((a) => ids.has(a.lectureId));
      const p = rs.filter((a) => a.status === 'Present').length;
      return { name: key, lectures: ls.length, present: p, total: rs.length, percentage: pct(p, rs.length) };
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
    overall: { present, total: recs.length, percentage: pct(present, recs.length) },
    today: {
      present: todayRecs.filter((a) => a.status === 'Present').length,
      total: todayRecs.length,
      percentage: pct(todayRecs.filter((a) => a.status === 'Present').length, todayRecs.length),
    },
    byDepartment: groupSummary((l) => l.department, [...new Set(db().lectures.map((l) => l.department))]),
    bySubject: groupSummary((l) => l.subject, [...new Set(db().lectures.map((l) => l.subject))]),
  });
});

/* ------------------------------ Reports ----------------------------- */

app.get('/api/reports/register', (req, res) => {
  const date = req.query.date || todayStr();
  const f = { department: req.query.department || '', session: req.query.session || '', shift: req.query.shift || '' };
  const subject = req.query.subject || '';
  const lectures = db().lectures
    .filter((l) => l.date === date && inScope(l, f) && (!subject || l.subject === subject))
    .sort((a, b) => a.subject.localeCompare(b.subject));
  res.json({
    ok: true,
    date,
    lectures: lectures.map((l) => ({ ...l, roster: rosterFor(l) })),
  });
});

function studentPercentages(f, subject) {
  const students = db().students.filter((s) => inScope(s, f));
  return students.map((s) => {
    const lectures = db().lectures.filter(
      (l) => l.department === s.department && l.session === s.session && l.shift === s.shift && (!subject || l.subject === subject)
    );
    const ids = new Set(lectures.map((l) => l.id));
    const rs = db().attendance.filter((a) => a.studentId === s.id && ids.has(a.lectureId));
    const p = rs.filter((a) => a.status === 'Present').length;
    const lv = rs.filter((a) => a.status === 'Leave').length;
    return { student: s, present: p, leave: lv, total: rs.length, percentage: pct(p + lv, rs.length) };
  });
}

app.get('/api/reports/defaulters', (req, res) => {
  const f = { department: req.query.department || '', session: req.query.session || '', shift: req.query.shift || '' };
  const subject = req.query.subject || '';
  const list = studentPercentages(f, subject)
    .filter((x) => x.total > 0 && x.percentage < 75)
    .sort((a, b) => a.percentage - b.percentage);
  res.json({ ok: true, defaulters: list });
});

app.get('/api/reports/absent-today', (req, res) => {
  const today = todayStr();
  const f = { department: req.query.department || '', session: req.query.session || '', shift: req.query.shift || '' };
  const todayLectures = db().lectures.filter((l) => l.date === today && inScope(l, f));
  const ids = new Set(todayLectures.map((l) => l.id));
  const absentRecs = db().attendance.filter((a) => ids.has(a.lectureId) && a.status === 'Absent');
  const seen = new Map();
  absentRecs.forEach((a) => {
    const s = studentById(a.studentId);
    if (s && !seen.has(s.id)) seen.set(s.id, { student: s, subject: (lectureById(a.lectureId) || {}).subject || '' });
  });
  res.json({ ok: true, date: today, absent: [...seen.values()] });
});

/* --------------------------- Student view --------------------------- */

app.get('/api/student/:id/summary', (req, res) => {
  const s = studentById(req.params.id);
  if (!s) return res.status(404).json({ ok: false, error: 'Student not found' });
  const lectures = db().lectures
    .filter((l) => l.department === s.department && l.session === s.session && l.shift === s.shift)
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  const recOf = (lecId) => db().attendance.find((a) => a.lectureId === lecId && a.studentId === s.id);
  const withStatus = lectures.map((l) => ({ ...l, status: (recOf(l.id) || {}).status || 'Not Marked' }));
  const marked = withStatus.filter((l) => l.status !== 'Not Marked');
  const p = marked.filter((l) => l.status === 'Present').length;
  const lv = marked.filter((l) => l.status === 'Leave').length;

  const subjects = [...new Set(lectures.map((l) => l.subject))].map((name) => {
    const ls = withStatus.filter((l) => l.subject === name && l.status !== 'Not Marked');
    const pp = ls.filter((l) => l.status === 'Present').length;
    const ll = ls.filter((l) => l.status === 'Leave').length;
    return { name, present: pp, leave: ll, total: ls.length, percentage: pct(pp + ll, ls.length) };
  });

  const today = todayStr();
  res.json({
    ok: true,
    student: s,
    overall: { present: p, leave: lv, total: marked.length, percentage: pct(p + lv, marked.length) },
    subjects,
    todayLectures: withStatus.filter((l) => l.date === today),
    history: withStatus,
    leaves: db().leaves.filter((l) => l.studentId === s.id),
  });
});

/* ------------------------------- Leaves ----------------------------- */

app.get('/api/leaves', (req, res) => res.json({ ok: true, leaves: db().leaves }));

const LEAVE_TYPES = ['Sick Leave', 'Casual Leave', 'Emergency Leave', 'Other'];
const LEAVE_REASONS = ['Fever / Illness', 'Medical Appointment', 'Family Function', 'Family Emergency', 'Personal Work', 'Other'];
const SEMESTERS = ['1st Semester', '2nd Semester', '3rd Semester', '4th Semester', '5th Semester', '6th Semester', '7th Semester', '8th Semester'];

app.post('/api/leaves', (req, res) => {
  const b = req.body || {};
  const s = studentById(b.studentId);
  if (!s) return res.status(404).json({ ok: false, error: 'Student not found' });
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
  const leave = db().leaves.find((l) => l.id === req.params.id);
  if (!leave) return res.status(404).json({ ok: false, error: 'Leave not found' });
  const decision = req.body && req.body.status;
  if (!['Approved', 'Rejected'].includes(decision)) return res.status(400).json({ ok: false, error: 'Invalid decision' });
  leave.status = decision;
  leave.decidedBy = (req.body && req.body.decidedBy) || '';
  if (decision === 'Approved') {
    const s = studentById(leave.studentId);
    if (s) {
      db().lectures
        .filter((l) => l.department === s.department && l.session === s.session && l.shift === s.shift &&
          l.date >= leave.fromDate && l.date <= leave.toDate)
        .forEach((l) => {
          const rec = db().attendance.find((a) => a.lectureId === l.id && a.studentId === s.id);
          if (!rec) db().attendance.push({ id: `ATT-${++db().counters.attendance}`, lectureId: l.id, studentId: s.id, status: 'Leave' });
        });
    }
  }
  store.persist();
  res.json({ ok: true, leave });
});

app.get('/api/health', (req, res) => res.json({ ok: true, app: 'RollSync', date: todayStr() }));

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
