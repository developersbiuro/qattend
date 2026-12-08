// Small fetch wrapper for the RollSync API.
const SESSION_KEY = 'qattend_session';

/* The signed-in actor (from the login session) is sent on every request so
   the server can enforce role permissions and write the audit log. */
function actorHeaders() {
  try {
    const s = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    if (!s) return {};
    if (s.type === 'teacher') return { 'X-Actor-Role': 'teacher', 'X-Actor-Id': s.teacher.teacherId || '', 'X-Actor-Name': s.teacher.name || '' };
    if (s.type === 'admin') return { 'X-Actor-Role': 'admin', 'X-Actor-Id': s.admin.id || '', 'X-Actor-Name': s.admin.name || '' };
    if (s.type === 'student') return { 'X-Actor-Role': 'student', 'X-Actor-Id': s.student.collegeRoll || '', 'X-Actor-Name': s.student.name || '' };
  } catch { /* no session yet (login screen) */ }
  return {};
}

async function call(path, options = {}) {
  const res = await fetch(path, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...actorHeaders(), ...(options.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export const api = {
  get: (path) => call(path),
  post: (path, body) => call(path, { method: 'POST', body: JSON.stringify(body || {}) }),
  del: (path) => call(path, { method: 'DELETE' }),
};

export const DEPARTMENTS = [
  'Information Technology',
  'Computer Science',
  'Software Engineering',
  'English',
  'Mathematics',
];

export const SESSIONS = ['2020-2024', '2021-2025', '2022-2026', '2023-2027', '2024-2028', '2025-2029', '2026-2030', '2027-2031', '2028-2032'];
export const SHIFTS = ['Morning', 'Evening'];

/* Degree programmes (dropdown on the student form, shown on the ID card —
   like the real college card, which shows e.g. "BS-IT"). "Other" in the
   dropdown lets staff type any other programme (e.g. an ADP variant). */
export const PROGRAMS = [
  'BS-IT', 'BS-CS', 'BS-SE', 'ADP-IT', 'ADP-CS', 'ADP Commerce',
  'BS English', 'BS Mathematics', 'BBA',
];
export const DEFAULT_PROGRAM = 'BS-IT';

// Standard leave reasons (dropdown on the leave form) and semesters.
export const LEAVE_REASONS = [
  'Fever / Illness',
  'Medical Appointment',
  'Family Function',
  'Family Emergency',
  'Personal Work',
  'Other',
];
export const SEMESTERS = [
  '1st Semester', '2nd Semester', '3rd Semester', '4th Semester',
  '5th Semester', '6th Semester', '7th Semester', '8th Semester',
];

/* QR RULE: the QR code contains the student's College Roll No. ONLY —
   a plain string like "232838". No name, no GC roll, no phone, no other
   personal data. The server resolves the roll number when it is scanned. */
export function qrTextForStudent(s) {
  return String(s.collegeRoll || '');
}

export function downloadCsv(filename, rows) {
  const csv = rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
