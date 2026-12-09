'use strict';

/* ------------------------------------------------------------------ */
/* Shared attendance computation — ONE implementation of the college  */
/* policy, used by the overview, defaulters, student summary, the     */
/* reports query and every export, so all of them always agree.       */
/*                                                                    */
/*   Attendance % = (Present + Late) / Eligible Lectures × 100        */
/*                                                                    */
/* Eligible Lectures for a student = lectures held for his class      */
/* scope (Department + Session + Shift) that have at least one        */
/* attendance record (i.e. the lecture actually took place),          */
/* EXCLUDING lectures on dates covered by his APPROVED leave          */
/* (pending / rejected leave has no effect), and excluding lectures   */
/* held after his deactivation date, if he was deactivated.           */
/* Phase 4: Cancelled lectures and not-yet-held Scheduled lectures    */
/* are never eligible (see isEligible).                               */
/* A held, eligible lecture with no record for the student counts in  */
/* the denominator and is reported as "Not Marked".                   */
/* ------------------------------------------------------------------ */

/* Phase 5: the two Admin-configurable attendance policies. Both
   default to the behaviour the system has always had (Late counts as
   attended; approved leave removes its lectures from the eligible
   denominator), so an untouched settings record changes nothing.
   This helper is the ONLY place the settings are read — every
   surface (overview, defaulters, student summary, reports, exports)
   computes through the functions below and therefore follows. */
function policyOf(db) {
  const s = (db && db.settings) || {};
  return {
    lateCountsAsAttended: s.lateCountsAsAttended !== false,
    excludeApprovedLeave: s.excludeApprovedLeave !== false,
  };
}

function pct(attended, eligible) {
  return eligible ? Math.round((attended / eligible) * 1000) / 10 : 0;
}

const scopeKey = (x) => `${x.department}|${x.session}|${x.shift}`;
const sameScope = (a, b) => a.department === b.department && a.session === b.session && a.shift === b.shift;

/* Every date from `from` to `to` inclusive (YYYY-MM-DD), capped so a
   malformed leave range can never loop forever. */
function eachDate(from, to) {
  const out = [];
  if (!from || !to || to < from) return out;
  const d = new Date(`${from}T12:00:00Z`);
  const end = new Date(`${to}T12:00:00Z`);
  while (d <= end && out.length <= 366) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

/* Precomputed lookups over the whole database. */
function buildIndex(db) {
  const policy = policyOf(db);
  const recMap = new Map(); // `${lectureId}|${studentId}` -> attendance record
  const heldLectureIds = new Set(); // lectures that actually took place
  (db.attendance || []).forEach((a) => {
    recMap.set(`${a.lectureId}|${a.studentId}`, a);
    heldLectureIds.add(a.lectureId);
  });
  const leaveDates = new Map(); // studentId -> Set of approved-leave dates
  /* Phase 5 policy: when the Admin switches "exclude approved leave"
     OFF, approved-leave dates no longer remove lectures from the
     denominator — the set simply stays empty and the Leave records
     count as (unattended) eligible rows like any other status. */
  if (policy.excludeApprovedLeave) {
    (db.leaves || []).filter((l) => l.status === 'Approved').forEach((l) => {
      if (!leaveDates.has(l.studentId)) leaveDates.set(l.studentId, new Set());
      const set = leaveDates.get(l.studentId);
      eachDate(l.fromDate, l.toDate).forEach((d) => set.add(d));
    });
  }
  return { recMap, heldLectureIds, leaveDates };
}

function isEligible(idx, student, lecture) {
  /* Phase 4 lifecycle: a Cancelled lecture is not an attendance
     session at all, and a Scheduled lecture has not been held yet —
     neither ever enters a denominator. (A record created before the
     lifecycle existed carries no status; it was held and marked under
     the old flow, so it reads as Closed.) Open and Closed lectures
     count exactly as lectures always have: once the lecture actually
     took place (at least one attendance record exists). */
  const status = lecture.status || 'Closed';
  if (status === 'Cancelled' || status === 'Scheduled') return false;
  if (!idx.heldLectureIds.has(lecture.id)) return false;
  const leaveSet = idx.leaveDates.get(student.id);
  if (leaveSet && leaveSet.has(lecture.date)) return false;
  if (student.deactivatedAt && lecture.date > String(student.deactivatedAt).slice(0, 10)) return false;
  return true;
}

/* One row per eligible lecture for this student (from the given lecture
   list, which the caller has already filtered). Status is the record's
   status, or "Not Marked" when the lecture was held but this student
   has no record in it. */
function studentRows(idx, student, lectures) {
  const rows = [];
  lectures.forEach((l) => {
    if (!sameScope(l, student)) return;
    if (!isEligible(idx, student, l)) return;
    const rec = idx.recMap.get(`${l.id}|${student.id}`);
    rows.push({ lecture: l, status: rec ? rec.status : 'Not Marked', record: rec || null });
  });
  return rows;
}

function summarise(rows, policy) {
  const lateCounts = !policy || policy.lateCountsAsAttended !== false;
  const s = { present: 0, late: 0, absent: 0, leave: 0, notMarked: 0, eligible: rows.length, attended: 0, percentage: 0 };
  rows.forEach((r) => {
    if (r.status === 'Present') s.present++;
    else if (r.status === 'Late') s.late++;
    else if (r.status === 'Absent') s.absent++;
    else if (r.status === 'Leave') s.leave++;
    else s.notMarked++;
  });
  /* Phase 5 policy: Late joins the numerator only when the Admin's
     "Late counts as attended" setting is on (the default). */
  s.attended = s.present + (lateCounts ? s.late : 0);
  s.percentage = pct(s.attended, s.eligible);
  return s;
}

/* Per-student stats over an already-filtered lecture list. */
function studentStats(db, idx, student, lectures) {
  return summarise(studentRows(idx, student, lectures), policyOf(db));
}

/* ------------------------- Reports query -------------------------- */
/* The single computation behind GET /api/reports/query and all       */
/* exports. `actorTeacherId` (from the caller's session token) forces */
/* teacher scoping; an admin passes null.                             */
function runReportQuery(db, filters = {}, actorTeacherId = null) {
  const idx = buildIndex(db);
  const policy = policyOf(db);
  const f = {
    from: filters.from || '', to: filters.to || '',
    department: filters.department || '', session: filters.session || '',
    semester: filters.semester || '', shift: filters.shift || '',
    subject: filters.subject || '', status: filters.status || '',
    collegeRoll: String(filters.collegeRoll || '').trim(),
  };
  const teacherFilter = actorTeacherId || filters.teacherId || '';

  const lecturePasses = (l, ignoreTeacher) =>
    (!f.from || l.date >= f.from) && (!f.to || l.date <= f.to) &&
    (!f.department || l.department === f.department) &&
    (!f.session || l.session === f.session) &&
    (!f.shift || l.shift === f.shift) &&
    (!f.subject || l.subject === f.subject) &&
    (ignoreTeacher || !teacherFilter || l.teacherId === teacherFilter);

  const lectures = db.lectures.filter((l) => lecturePasses(l, false));
  /* Phase 7 (G-12): the semester FILTER no longer matches the
     student's CURRENT semester. It matches the semester OF THE
     LECTURE each row came from (lecture.semester; lectures created
     before semesters were recorded fall back to the student's
     current semester for that row). After a class promotion, its
     past-semester rows therefore stay in the old semester's report
     instead of moving with the students. */
  const rowSemester = (lecture, s) => lecture.semester || s.semester || '7th';
  const students = db.students.filter((s) =>
    (!f.department || s.department === f.department) &&
    (!f.session || s.session === f.session) &&
    (!f.shift || s.shift === f.shift) &&
    (!f.collegeRoll || s.collegeRoll === f.collegeRoll));

  const detailedAll = [];
  const summary = [];
  students.forEach((s) => {
    /* A student belongs in the summary when his class actually had
       lectures inside the filtered set — in an empty range (e.g. a
       future month) nobody is reported, while a student whose lectures
       were all excluded by approved leave still appears with 0. With
       a semester filter, "his lectures" means lectures OF that
       semester (per-lecture semester, fallback above). */
    if (!lectures.some((l) => sameScope(l, s) && (!f.semester || rowSemester(l, s) === f.semester))) return;
    const rows = studentRows(idx, s, lectures)
      .filter((r) => !f.semester || rowSemester(r.lecture, s) === f.semester);
    const agg = summarise(rows, policy);
    summary.push({
      studentId: s.id, studentName: s.name, collegeRoll: s.collegeRoll,
      department: s.department, session: s.session, semester: s.semester || '7th', shift: s.shift,
      present: agg.present, late: agg.late, absent: agg.absent, leave: agg.leave,
      notMarked: agg.notMarked, eligible: agg.eligible, attended: agg.attended, percentage: agg.percentage,
    });
    rows.forEach((r) => detailedAll.push({
      lectureId: r.lecture.id, date: r.lecture.date, subject: r.lecture.subject,
      teacherId: r.lecture.teacherId, teacherName: r.lecture.teacherName || '',
      department: r.lecture.department, session: r.lecture.session, shift: r.lecture.shift,
      studentId: s.id, studentName: s.name, collegeRoll: s.collegeRoll,
      /* Phase 6 (promotion safety): a detailed row reports the
         LECTURE's semester when the lecture carries one (Phase 4
         timetable-generated lectures do), so promoting a class to
         the next semester never rewrites its past-semester report
         rows. Lectures created before semesters were recorded fall
         back to the student's semester, as before. */
      semester: r.lecture.semester || s.semester || '7th',
      status: r.status,
      /* Phase 7 (G-10): how and when the mark was made. Records
         created before method/markedAt existed read as 'Unknown' /
         null here (the records layer's read defaults) — stored data
         is never rewritten. "Not Marked" rows have no record at
         all, so both stay null. */
      method: r.record ? (r.record.method || 'Unknown') : null,
      markedAt: r.record ? (r.record.markedAt || null) : null,
    }));
  });
  detailedAll.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.subject.localeCompare(b.subject) || a.studentName.localeCompare(b.studentName)));
  summary.sort((a, b) => a.studentName.localeCompare(b.studentName));

  const detailed = f.status ? detailedAll.filter((r) => r.status === f.status) : detailedAll;

  /* Teacher-wise: computed over lectures WITHOUT the teacherId filter
     (so an admin sees every teacher), but a teacher actor stays scoped
     to his own lectures only. */
  const lecturesForTeachers = db.lectures.filter((l) => lecturePasses(l, !actorTeacherId));
  const teacherWiseMap = new Map();
  lecturesForTeachers.forEach((l) => {
    if (!teacherWiseMap.has(l.teacherId)) {
      teacherWiseMap.set(l.teacherId, { teacherId: l.teacherId, teacherName: l.teacherName || '', lectures: 0, rows: [] });
    }
    teacherWiseMap.get(l.teacherId).lectures++;
  });
  students.forEach((s) => {
    studentRows(idx, s, lecturesForTeachers)
      .filter((r) => !f.semester || rowSemester(r.lecture, s) === f.semester)
      .forEach((r) => {
        const t = teacherWiseMap.get(r.lecture.teacherId);
        if (t) t.rows.push(r);
      });
  });
  const teacherWise = [...teacherWiseMap.values()].map((t) => {
    const agg = summarise(t.rows, policy);
    return {
      teacherId: t.teacherId, teacherName: t.teacherName, lectures: t.lectures,
      present: agg.present, late: agg.late, absent: agg.absent, leave: agg.leave,
      eligible: agg.eligible, percentage: agg.percentage,
    };
  }).sort((a, b) => a.teacherName.localeCompare(b.teacherName));

  /* Monthly aggregates over all eligible rows (status filter does not
     distort the monthly trend). */
  const monthMap = new Map();
  detailedAll.forEach((r) => {
    const m = r.date.slice(0, 7);
    if (!monthMap.has(m)) monthMap.set(m, { month: m, lectureIds: new Set(), rows: [] });
    const e = monthMap.get(m);
    e.lectureIds.add(r.lectureId);
    e.rows.push(r);
  });
  const monthly = [...monthMap.values()].map((e) => {
    const agg = summarise(e.rows.map((r) => ({ status: r.status })), policy);
    return {
      month: e.month, lectures: e.lectureIds.size,
      present: agg.present, late: agg.late, absent: agg.absent, leave: agg.leave,
      notMarked: agg.notMarked, eligible: agg.eligible, percentage: agg.percentage,
    };
  }).sort((a, b) => (a.month < b.month ? -1 : 1));

  /* Phase 7 (G-12): semester-wise aggregates, grouped by the
     LECTURE's semester (each detailed row already carries it), in
     the same shape as the monthly aggregates — so the Semester view
     and the semester export attribute past rows to the semester the
     lectures were actually held in, never to the student's current
     (possibly promoted) semester. */
  const semMap = new Map();
  detailedAll.forEach((r) => {
    const sem = r.semester || '7th';
    if (!semMap.has(sem)) semMap.set(sem, { semester: sem, lectureIds: new Set(), rows: [] });
    const e = semMap.get(sem);
    e.lectureIds.add(r.lectureId);
    e.rows.push(r);
  });
  const semesterWise = [...semMap.values()].map((e) => {
    const agg = summarise(e.rows.map((r) => ({ status: r.status })), policy);
    return {
      semester: e.semester, lectures: e.lectureIds.size,
      present: agg.present, late: agg.late, absent: agg.absent, leave: agg.leave,
      notMarked: agg.notMarked, eligible: agg.eligible, percentage: agg.percentage,
    };
  }).sort((a, b) => a.semester.localeCompare(b.semester, undefined, { numeric: true }));

  const totalsAgg = summarise(detailedAll.map((r) => ({ status: r.status })), policy);
  const threshold = Number.isFinite(Number(filters.threshold)) ? Number(filters.threshold) : 75;

  /* Phase 7 (G-19): documented safety cap on the detailed rows sent
     to a client — beyond 10,000 rows the response is truncated and
     flagged (`truncated: true`) rather than streamed unbounded;
     summary/aggregates/totals always cover the FULL result. */
  const DETAILED_CAP = 10000;
  const truncated = detailed.length > DETAILED_CAP;

  return {
    from: f.from, to: f.to,
    lectures: truncated ? detailed.slice(0, DETAILED_CAP) : detailed,
    truncated,
    allRows: detailedAll,
    summary,
    teacherWise,
    monthly,
    semesterWise,
    totals: {
      lectures: new Set(detailedAll.map((r) => r.lectureId)).size,
      students: summary.length,
      present: totalsAgg.present, late: totalsAgg.late, absent: totalsAgg.absent,
      leave: totalsAgg.leave, notMarked: totalsAgg.notMarked,
      eligible: totalsAgg.eligible, percentage: totalsAgg.percentage,
      defaulters: summary.filter((s) => s.eligible > 0 && s.percentage < threshold).length,
    },
    threshold,
    policy,
  };
}

module.exports = { pct, scopeKey, sameScope, eachDate, buildIndex, isEligible, studentRows, summarise, studentStats, runReportQuery, policyOf };
