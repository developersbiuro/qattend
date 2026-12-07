// Small fetch wrapper for the QAttend API.
async function call(path, options = {}) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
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

export function qrTextForStudent(s) {
  return [
    'SMART ATTENDANCE',
    'STUDENT',
    `Name: ${s.name}`,
    `College Roll No: ${s.collegeRoll}`,
    `GC Roll No: ${s.gcRoll}`,
    `Phone: ${s.phone}`,
    `Department: ${s.department}`,
    `Session: ${s.session}`,
    `Shift: ${s.shift}`,
    `Code: QR-${s.collegeRoll}`,
  ].join(' | ');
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
