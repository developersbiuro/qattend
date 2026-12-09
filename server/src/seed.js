'use strict';

const { hashPassword } = require('./passwords');

/**
 * Seed data for RollSync demo mode.
 *
 * Attendance model: LECTURE-WISE.
 * A class scope = Department + Session + Shift.
 * Each lecture = one Subject + the Teacher who teaches it, on one date.
 * Teachers are ASSIGNED to class scopes (Phase 2, GAP-006): Prof. Ayesha
 * Khan (T-101) is assigned across IT / CS / SE scopes, Morning and
 * Evening — her seed assignments below are derived from these plans.
 */

const DEPARTMENTS = [
  'Information Technology',
  'Computer Science',
  'Software Engineering',
  'English',
  'Mathematics',
];

function rnd(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function iso(d) {
  return d.toISOString().slice(0, 10);
}

function buildSeed() {
  // Super Admin — one college-wide account, not tied to any department/shift.
  // Passwords are stored as scrypt hashes from the start (see passwords.js).
  const admins = [
    { id: 'admin', name: 'Super Admin', role: 'superadmin', password: hashPassword('Admin#123') },
  ];

  const teachers = [
    { id: 'T-101', teacherId: 'T-101', name: 'Prof. Ayesha Khan', department: 'Information Technology', shift: 'Morning', password: hashPassword('Ayesha#101') },
    { id: 'T-102', teacherId: 'T-102', name: 'Bilal Ahmed', department: 'Computer Science', shift: 'Morning', password: hashPassword('Bilal#102') },
    { id: 'T-103', teacherId: 'T-103', name: 'Fatima Noor', department: 'Information Technology', shift: 'Evening', password: hashPassword('Fatima#103') },
  ];

  const subjects = [
    { id: 'SUB-1', name: 'Programming Fundamentals', department: 'Information Technology' },
    { id: 'SUB-2', name: 'Database Systems', department: 'Information Technology' },
    { id: 'SUB-3', name: 'Web Development', department: 'Information Technology' },
    { id: 'SUB-4', name: 'Data Structures', department: 'Computer Science' },
    { id: 'SUB-5', name: 'Operating Systems', department: 'Computer Science' },
    { id: 'SUB-6', name: 'Software Engineering', department: 'Software Engineering' },
    { id: 'SUB-7', name: 'English Composition', department: 'English' },
    { id: 'SUB-8', name: 'Calculus', department: 'Mathematics' },
  ];

  const students = [
    { id: 'ST-1', name: 'Muhammad Abdullah', collegeRoll: '232838', gcRoll: '113536', phone: '0303-6253428', department: 'Information Technology', program: 'BS-IT', session: '2023-2027', shift: 'Evening' },
    { id: 'ST-2', name: 'Ali Raza', collegeRoll: '232839', gcRoll: '113537', phone: '0321-5550132', department: 'Information Technology', program: 'BS-IT', session: '2023-2027', shift: 'Evening' },
    { id: 'ST-3', name: 'Zain Ul Abideen', collegeRoll: '232840', gcRoll: '113538', phone: '0333-5550147', department: 'Information Technology', program: 'BS-IT', session: '2023-2027', shift: 'Evening' },
    { id: 'ST-4', name: 'Usman Tariq', collegeRoll: '232841', gcRoll: '113539', phone: '0300-5550198', department: 'Information Technology', program: 'BS-IT', session: '2023-2027', shift: 'Evening' },
    { id: 'ST-5', name: 'Hassan Javed', collegeRoll: '232842', gcRoll: '113540', phone: '0345-5550110', department: 'Information Technology', program: 'BS-IT', session: '2023-2027', shift: 'Morning' },
    { id: 'ST-6', name: 'Ahmed Nawaz', collegeRoll: '232843', gcRoll: '113541', phone: '0312-5550163', department: 'Information Technology', program: 'BS-IT', session: '2023-2027', shift: 'Morning' },
    { id: 'ST-7', name: 'Areeba Khan', collegeRoll: '232844', gcRoll: '113542', phone: '0322-5550175', department: 'Computer Science', program: 'BS-CS', session: '2022-2026', shift: 'Morning' },
    { id: 'ST-8', name: 'Daniyal Sheikh', collegeRoll: '232845', gcRoll: '113543', phone: '0334-5550129', department: 'Computer Science', program: 'BS-CS', session: '2023-2027', shift: 'Evening' },
  ];

  // Lecture plans per class scope: rotating { subject, teacherId } combos.
  const plans = {
    'Information Technology|2023-2027|Evening': [
      { subject: 'Programming Fundamentals', teacherId: 'T-101' },
      { subject: 'Database Systems', teacherId: 'T-103' },
      { subject: 'Web Development', teacherId: 'T-101' },
      { subject: 'Database Systems', teacherId: 'T-101' },
      { subject: 'Programming Fundamentals', teacherId: 'T-103' },
    ],
    'Information Technology|2023-2027|Morning': [
      { subject: 'Programming Fundamentals', teacherId: 'T-101' },
      { subject: 'Data Structures', teacherId: 'T-102' },
      { subject: 'Web Development', teacherId: 'T-101' },
    ],
    'Computer Science|2022-2026|Morning': [
      { subject: 'Data Structures', teacherId: 'T-102' },
      { subject: 'Programming Fundamentals', teacherId: 'T-101' },
      { subject: 'Operating Systems', teacherId: 'T-102' },
    ],
    'Computer Science|2023-2027|Evening': [
      { subject: 'Web Development', teacherId: 'T-103' },
      { subject: 'Database Systems', teacherId: 'T-103' },
      { subject: 'Software Engineering', teacherId: 'T-101' },
    ],
  };

  students.forEach((s) => {
    s.active = true; s.cardVersion = 1; s.semester = '7th';
    /* Phase 2 student auth (GAP-001): demo students are seeded
       ACTIVATED, with their password set to their GC Roll No. — so the
       published demo login (College Roll + GC Roll number, now entered
       as the password) keeps working unchanged. Real students added
       later start unactivated and set their own password through the
       first-time activation flow. */
    s.passwordHash = hashPassword(s.gcRoll);
    s.authStatus = 'active';
  });

  /* Phase 2 teacher model (GAP-006): each demo teacher's assignments
     are derived from the lecture plans above — the scopes and subjects
     he actually teaches — and every permission toggle starts enabled.
     The Super Admin can narrow both in Teacher Management. */
  const TEACHER_PERMISSIONS = { canRegisterStudents: true, canImportStudents: true, canReissueCards: true, canApproveLeaves: true, canViewReports: true };
  teachers.forEach((t) => {
    const byScope = new Map();
    Object.entries(plans).forEach(([key, combos]) => {
      const [department, session, shift] = key.split('|');
      combos.filter((c) => c.teacherId === t.teacherId).forEach((c) => {
        if (!byScope.has(key)) byScope.set(key, { department, session, shift, subjects: [] });
        const a = byScope.get(key);
        if (!a.subjects.includes(c.subject)) a.subjects.push(c.subject);
      });
    });
    t.assignments = [...byScope.values()];
    t.permissions = { ...TEACHER_PERMISSIONS };
    t.active = true;
    t.lastLogin = null;
  });

  const scopeOf = (s) => `${s.department}|${s.session}|${s.shift}`;
  const scopes = [...new Set(students.map(scopeOf))];

  // Last 13 class days (skip Sundays), oldest first, including today.
  const days = [];
  const cursor = new Date();
  while (days.length < 13) {
    if (cursor.getDay() !== 0) days.unshift(iso(new Date(cursor)));
    cursor.setDate(cursor.getDate() - 1);
  }

  const lectures = [];
  const attendance = [];
  let lecSeq = 0;
  let attSeq = 0;

  days.forEach((date, dayIdx) => {
    const isToday = dayIdx === days.length - 1;
    scopes.forEach((scopeKey, scopeIdx) => {
      const plan = plans[scopeKey];
      if (!plan) return;
      const classStudents = students.filter((s) => scopeOf(s) === scopeKey);
      const perDay = isToday ? 2 : 3; // today: only the lectures already held
      for (let k = 0; k < perDay; k++) {
        const combo = plan[(dayIdx + k + scopeIdx) % plan.length];
        const [department, session, shift] = scopeKey.split('|');
        const lecture = {
          id: `LEC-${++lecSeq}`,
          date,
          department,
          session,
          shift,
          subject: combo.subject,
          teacherId: combo.teacherId,
          teacherName: (teachers.find((t) => t.teacherId === combo.teacherId) || {}).name || '',
        };
        lectures.push(lecture);
        classStudents.forEach((st, sIdx) => {
          let status = 'Present';
          const r = rnd(dayIdx * 1000 + scopeIdx * 100 + k * 10 + sIdx);
          if (st.id === 'ST-3' && combo.subject === 'Database Systems') {
            status = r < 0.75 ? 'Absent' : 'Present'; // Zain: subject-level defaulter in DB Systems
          } else if (st.id === 'ST-2' && dayIdx === 5 && k === 0) {
            status = 'Leave';
          } else if (r < 0.12) {
            status = 'Absent';
          }
          attendance.push({ id: `ATT-${++attSeq}`, lectureId: lecture.id, studentId: st.id, status });
        });
      }
    });
  });

  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const leaves = [
    {
      id: 'LV-1',
      studentId: 'ST-2',
      studentName: 'Ali Raza',
      collegeRoll: '232839',
      gcRoll: '113537',
      department: 'Information Technology',
      session: '2023-2027',
      shift: 'Evening',
      semester: '7th Semester',
      leaveType: 'Casual Leave',
      fromDate: iso(tomorrow),
      toDate: iso(tomorrow),
      totalDays: 1,
      reason: 'Family Function',
      reasonDetail: 'Family function at home',
      contact: '0321-5550132',
      status: 'Pending',
      decidedBy: '',
      appliedOn: iso(new Date()),
      signedBy: 'Ali Raza',
      signedAt: new Date().toISOString(),
    },
  ];

  return {
    admins,
    teachers,
    subjects,
    students,
    lectures,
    attendance,
    leaves,
    audit: [],
    // NOTE: no `sessions` here — login tokens live in their own store
    // (see sessions.js), never inside this document.
    exports: [], // export history
    settings: { defaulterThreshold: 75 },
    counters: { student: students.length, subject: subjects.length, lecture: lecSeq, attendance: attSeq, leave: leaves.length, audit: 0, export: 0 },
  };
}

module.exports = { buildSeed, DEPARTMENTS };
