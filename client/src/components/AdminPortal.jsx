import React, { useEffect, useState } from 'react';
import { api, DEPARTMENTS, SESSIONS, SHIFTS, SEMESTER_VALUES, academicLists, programmesForDepartment, semestersForProgramme, fixSemesterFor } from '../api.js';
import { Dashboard, Register, QrCards, Leaves, Scanner, LecturesView, ChangePassword } from './TeacherPortal.jsx';
import { todayLocal } from './Dashboard.jsx';
import ReportsCenter from './ReportsCenter.jsx';

/* Super Admin: the audit trail — attendance corrections (with old/new
   status and the required reason), card reissues and student
   deactivations/reactivations, each with who did it and when. */
function AuditLog() {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  useEffect(() => {
    api.get('/api/audit').then((r) => setRows(r.audit)).catch((ex) => setErr(ex.message));
  }, []);
  const label = {
    'login-success': 'Signed in',
    'login-failed': 'Failed sign-in attempt',
    'logout': 'Signed out',
    'student-create': 'Student registered (card issued)',
    'student-import': 'CSV import',
    'class-semester-promotion': 'Class promoted to next semester',
    'attendance-correction': 'Attendance corrected',
    'card-reissue': 'Card reissued',
    'student-deactivate': 'Student deactivated',
    'student-reactivate': 'Student reactivated',
    'leave-decision': 'Leave decided',
    'leave-conversion': 'Absent converted to Leave (approved leave)',
    'mark-all-absent': 'Mark All Unmarked Absent',
    'timetable-create': 'Timetable entry created',
    'timetable-update': 'Timetable entry updated',
    'timetable-deactivate': 'Timetable entry deactivated',
    'timetable-reactivate': 'Timetable entry reactivated',
    'lecture-generate': 'Lectures generated from timetable',
    'lecture-open': 'Lecture opened',
    'lecture-close': 'Lecture closed',
    'lecture-cancel': 'Lecture cancelled',
    'lecture-reopen': 'Lecture reopened',
    'student-activation': 'Student account activated',
    'student-password-reset': 'Student password reset (staff code)',
    'student-reset-code-issued': 'Student reset code issued',
    'password-change': 'Password changed',
    'teacher-create': 'Teacher created',
    'teacher-update': 'Teacher updated (assignments / permissions)',
    'teacher-deactivate': 'Teacher deactivated',
    'teacher-reactivate': 'Teacher reactivated',
    'teacher-password-reset': 'Teacher password reset by Admin',
    'student-edit': 'Student record edited',
    'settings-change': 'Settings changed',
    'leave-override': 'Leave decision overridden by Admin',
    'leave-reversal': 'Leave attendance effect reversed',
    'leave-submitted': 'Leave applied',
    'dispute-decided': 'Correction request decided',
    'attendance-dispute': 'Correction requested by student',
    'academic-create': 'Academic record created',
    'academic-update': 'Academic record updated',
    'academic-deactivate': 'Academic record deactivated',
    'academic-reactivate': 'Academic record reactivated',
  };
  if (err) return <div className="card"><h3>Audit Log</h3><div className="error">{err}</div></div>;
  if (!rows) return <div className="card">Loading…</div>;
  const typeOptions = [...new Set(rows.map((a) => a.type))].sort();
  const shown = typeFilter ? rows.filter((a) => a.type === typeFilter) : rows;
  return (
    <div className="card">
      <h3>Audit Log — {shown.length}{typeFilter ? ` of ${rows.length}` : ''}</h3>
      <p className="muted">Every attendance change made after marking is recorded here with the old status, new status, the reason given, who made it and when. Sign-ins (successful and failed), registrations, imports, card reissues, settings changes and student deactivations are recorded too. Entries are append-only — they cannot be edited or deleted.</p>
      <div className="row" style={{ marginBottom: 10 }}>
        <label className="muted">Filter by action
          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} style={{ marginLeft: 8 }}>
            <option value="">All actions</option>
            {typeOptions.map((t) => <option key={t} value={t}>{label[t] || t}</option>)}
          </select>
        </label>
      </div>
      <div className="tbl-wrap">
      <table><thead><tr><th>When</th><th>Action</th><th>Student</th><th>Change</th><th>Reason</th><th>By</th></tr></thead>
        <tbody>{shown.map((a) => (
          <tr key={a.id}>
            <td style={{ whiteSpace: 'nowrap' }}>{new Date(a.at).toLocaleString([], { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</td>
            <td>{label[a.type] || a.type}</td>
            <td>{a.studentName ? <>{a.studentName}<br /><span className="muted">{a.collegeRoll}</span></> : '—'}</td>
            <td>{a.oldStatus ? `${a.oldStatus} → ${a.newStatus}` : a.count ? `${a.count} student(s)` : a.decision || '—'}</td>
            <td>{a.reason || '—'}</td>
            <td>{a.actorName || a.actorId || a.actorRole || '—'}</td>
          </tr>))}
        </tbody></table>
      </div>
      {rows.length === 0 && <p className="muted">No audit entries yet — corrections, reissues and deactivations will appear here.</p>}
    </div>
  );
}

const PERMISSION_LABELS = {
  canRegisterStudents: 'Register students',
  canImportStudents: 'Import students (CSV)',
  canReissueCards: 'Reissue ID cards',
  canApproveLeaves: 'Approve / reject leaves',
  canViewReports: 'View reports & exports',
  canCreateLectures: 'Create lectures directly (ad-hoc marking)',
};

/* Phase 2 (GAP-006): one teacher's assigned classes + permission
   toggles. A teacher only sees / marks / manages students inside his
   assigned classes (Department + Session + Shift, optionally limited
   to the listed subjects — empty subjects = all subjects of the
   class). Saved through PUT /api/teachers/:id (Super Admin only). */
function TeacherAccessEditor({ teacher, data, onSaved }) {
  /* Phase 3 (GAP-016): assignment dropdowns read the database-managed
     academic structure delivered in the bootstrap. */
  const deptList = academicLists(data).departments;
  const sessList = academicLists(data).sessions;
  const [assignments, setAssignments] = useState(() => (teacher.assignments || []).map((a) => ({ ...a, subjects: [...(a.subjects || [])] })));
  const [permissions, setPermissions] = useState(() => ({ ...(teacher.permissions || {}) }));
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  function setRow(i, patch) { setAssignments((rows) => rows.map((r, j) => (j === i ? { ...r, ...patch } : r))); }
  function toggleSubject(i, name) {
    setAssignments((rows) => rows.map((r, j) => {
      if (j !== i) return r;
      const has = r.subjects.includes(name);
      return { ...r, subjects: has ? r.subjects.filter((s) => s !== name) : [...r.subjects, name] };
    }));
  }
  async function save() {
    setMsg(''); setErr(''); setBusy(true);
    try {
      const r = await api.put(`/api/teachers/${teacher.teacherId}`, { assignments, permissions });
      onSaved(r.teacher);
      setMsg(`Saved — ${teacher.name} now has ${r.teacher.assignments.length} assigned class(es).`);
    } catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  }

  return (
    <div style={{ background: 'var(--panel2, #f6f8fb)', border: '1px solid var(--line, #dde3ec)', borderRadius: 10, padding: 12, margin: '6px 0' }}>
      <b>Assigned Classes</b>
      <p className="muted" style={{ margin: '2px 0 8px' }}>{teacher.name} can only view, mark and manage students in these classes. No class assigned = no student access.</p>
      {assignments.map((a, i) => (
        <div key={i} style={{ borderTop: '1px dashed var(--line, #dde3ec)', padding: '8px 0' }}>
          <div className="row" style={{ alignItems: 'end' }}>
            <div><label>Department</label>
              <select value={a.department} onChange={(e) => setRow(i, { department: e.target.value, subjects: [] })}>
                {deptList.map((d) => <option key={d} value={d}>{d}</option>)}
              </select></div>
            <div><label>Session</label>
              <select value={a.session} onChange={(e) => setRow(i, { session: e.target.value })}>
                {sessList.map((s) => <option key={s} value={s}>{s}</option>)}
              </select></div>
            <div><label>Shift</label>
              <select value={a.shift} onChange={(e) => setRow(i, { shift: e.target.value })}>
                {SHIFTS.map((s) => <option key={s} value={s}>{s}</option>)}
              </select></div>
            <div style={{ flex: '0 0 auto' }}>
              <button type="button" className="btn small red" onClick={() => setAssignments((rows) => rows.filter((_, j) => j !== i))}>Remove class</button>
            </div>
          </div>
          <div style={{ marginTop: 6 }}>
            <span className="muted">Subjects (none ticked = all subjects of this class): </span>
            {data.subjects.filter((s) => s.department === a.department).map((s) => (
              <label key={s.id} style={{ display: 'inline-flex', gap: 4, alignItems: 'center', marginRight: 12, fontWeight: 400 }}>
                <input type="checkbox" checked={a.subjects.includes(s.name)} onChange={() => toggleSubject(i, s.name)} /> {s.name}
              </label>
            ))}
            {data.subjects.filter((s) => s.department === a.department).length === 0 && <span className="muted">no subjects in this department yet</span>}
          </div>
        </div>
      ))}
      <button type="button" className="btn small" onClick={() => setAssignments((rows) => [...rows, { department: teacher.department || deptList[0], session: sessList[3] || sessList[0], shift: teacher.shift || 'Morning', subjects: [] }])}>+ Add a class</button>

      <div style={{ marginTop: 12 }}>
        <b>Permissions</b>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 18px', marginTop: 4 }}>
          {Object.entries(PERMISSION_LABELS).map(([key, label]) => (
            <label key={key} style={{ display: 'inline-flex', gap: 6, alignItems: 'center', fontWeight: 400 }}>
              <input type="checkbox" checked={permissions[key] !== false} onChange={(e) => setPermissions((p) => ({ ...p, [key]: e.target.checked }))} /> {label}
            </label>
          ))}
        </div>
      </div>

      {msg && <div className="success">{msg}</div>}
      {err && <div className="error">{err}</div>}
      <button type="button" className="btn amber" style={{ marginTop: 10 }} onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save Assignments & Permissions'}</button>
    </div>
  );
}

/* Super Admin — teacher management: list, assignments + permission
   toggles, reset password, deactivate/reactivate, remove.
   (Adding a teacher is done from the Register tab, same as for teachers.) */
function TeacherManagement({ data, refresh }) {
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [newPw, setNewPw] = useState({});
  const [openId, setOpenId] = useState('');

  async function resetPassword(t) {
    const pw = (newPw[t.teacherId] || '').trim();
    if (!pw) { setErr(`Type a new password for ${t.name} first.`); return; }
    setMsg(''); setErr('');
    try {
      await api.post(`/api/teachers/${t.teacherId}/reset-password`, { password: pw });
      setMsg(`Password reset for ${t.name} (${t.teacherId}) — he/she logs in with the new password now.`);
      setNewPw((m) => ({ ...m, [t.teacherId]: '' }));
    } catch (ex) { setErr(ex.message); }
  }

  async function setActive(t, active) {
    if (!active && !window.confirm(`Deactivate teacher "${t.name}" (${t.teacherId})?\n\nHe/she will be logged out everywhere and cannot log in until reactivated. Past lectures stay in the reports.`)) return;
    setMsg(''); setErr('');
    try {
      await api.put(`/api/teachers/${t.teacherId}`, { active });
      setMsg(active ? `Teacher "${t.name}" reactivated.` : `Teacher "${t.name}" deactivated — all his/her sessions were closed.`);
      refresh();
    } catch (ex) { setErr(ex.message); }
  }

  async function removeTeacher(t) {
    if (!window.confirm(`Remove teacher "${t.name}" (${t.teacherId})?\n\nHe/she will no longer be able to log in. Past lectures already recorded under his/her name stay in the reports.`)) return;
    setMsg(''); setErr('');
    try {
      await api.del(`/api/teachers/${t.teacherId}`);
      setMsg(`Teacher "${t.name}" removed.`);
      refresh();
    } catch (ex) { setErr(ex.message); }
  }

  return (
    <div className="card">
      <h3>Manage Teachers — {data.teachers.length}</h3>
      <p className="muted">Add a new teacher from the <b>Register</b> tab. Here you manage each teacher's <b>assigned classes</b> and <b>permissions</b>, reset passwords, deactivate/reactivate accounts, or remove a teacher.</p>
      {msg && <div className="success">{msg}</div>}
      {err && <div className="error">{err}</div>}
      <div className="tbl-wrap">
      <table><thead><tr><th>Teacher</th><th>Teacher ID</th><th>Home Department</th><th>Shift</th><th>Status</th><th>Last Login</th><th>Reset Password</th><th>Actions</th></tr></thead>
        <tbody>{data.teachers.map((t) => (
          <React.Fragment key={t.teacherId}>
          <tr>
            <td><b>{t.name}</b></td><td>{t.teacherId}</td><td>{t.department}</td><td>{t.shift}</td>
            <td>{t.active === false ? <span style={{ color: 'var(--red, #c0392b)' }}><b>Deactivated</b></span> : <span style={{ color: 'var(--green, #1e8449)' }}><b>Active</b></span>}</td>
            <td>{t.lastLogin ? new Date(t.lastLogin).toLocaleString([], { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'Never'}</td>
            <td>
              <span style={{ display: 'flex', gap: 6 }}>
                <input type="text" placeholder="New password" value={newPw[t.teacherId] || ''}
                  onChange={(e) => setNewPw((m) => ({ ...m, [t.teacherId]: e.target.value }))} />
                <button className="btn small amber" onClick={() => resetPassword(t)}>Reset</button>
              </span>
            </td>
            <td>
              <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button className="btn small" onClick={() => setOpenId(openId === t.teacherId ? '' : t.teacherId)}>{openId === t.teacherId ? 'Close' : 'Classes & Permissions'}</button>
                {t.active === false
                  ? <button className="btn small amber" onClick={() => setActive(t, true)}>Reactivate</button>
                  : <button className="btn small" onClick={() => setActive(t, false)}>Deactivate</button>}
                <button className="btn small red" onClick={() => removeTeacher(t)}>Remove</button>
              </span>
            </td>
          </tr>
          {openId === t.teacherId && (
            <tr><td colSpan={8}><TeacherAccessEditor teacher={t} data={data} onSaved={() => refresh()} /></td></tr>
          )}
          </React.Fragment>))}
        </tbody></table>
      </div>
      {data.teachers.length === 0 && <p className="muted">No teachers registered yet.</p>}
    </div>
  );
}

/* Super Admin marking attendance: the same scanner console teachers use,
   opened on behalf of a chosen teacher (lectures are recorded under that
   teacher, exactly as when the teacher marks them himself). */
function AdminScanner({ data }) {
  const [teacherId, setTeacherId] = useState('');
  const teacher = data.teachers.find((t) => t.teacherId === teacherId) || null;
  return (
    <div>
      <div className="card" style={{ marginBottom: 16 }}>
        <h3>Mark Attendance — Super Admin</h3>
        <p className="muted">Choose the teacher whose lecture you are marking. The scanner console below is the teacher's own console — the lecture is recorded under the selected teacher.</p>
        <div style={{ maxWidth: 340 }}>
          <label>Teacher</label>
          <select value={teacherId} onChange={(e) => setTeacherId(e.target.value)}>
            <option value="">Select a teacher…</option>
            {data.teachers.map((t) => <option key={t.teacherId} value={t.teacherId}>{t.name} ({t.teacherId}) — {t.department} • {t.shift}</option>)}
          </select>
        </div>
      </div>
      {teacher
        ? <Scanner key={teacher.teacherId} data={data} teacher={teacher} />
        : <div className="card"><p className="muted">Select a teacher above to open the scanner console.</p></div>}
    </div>
  );
}

/* Attendance policy (Phase 5): the defaulter threshold AND the two
   calculation toggles live together — one card, one save. The
   toggles are read by the single shared calculation service on the
   server, so the dashboards, Reports Center, exports and the
   student portal all follow them at once. Both default ON, which is
   the behaviour the system has always had. */
function ThresholdSetting() {
  const [value, setValue] = useState('');
  const [lateCounts, setLateCounts] = useState(true);
  const [leaveExcluded, setLeaveExcluded] = useState(true);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => {
    api.get('/api/settings').then((r) => {
      setValue(String(r.defaulterThreshold));
      setLateCounts(r.lateCountsAsAttended !== false);
      setLeaveExcluded(r.excludeApprovedLeave !== false);
    }).catch(() => {});
  }, []);
  async function save() {
    setMsg(''); setErr('');
    try {
      const r = await api.post('/api/settings', {
        defaulterThreshold: Number(value),
        lateCountsAsAttended: lateCounts,
        excludeApprovedLeave: leaveExcluded,
      });
      setValue(String(r.defaulterThreshold));
      setLateCounts(r.lateCountsAsAttended !== false);
      setLeaveExcluded(r.excludeApprovedLeave !== false);
      setMsg('Attendance policy saved — every dashboard, report, export and student page now uses it.');
    } catch (ex) { setErr(ex.message); }
  }
  return (
    <div className="card" style={{ marginTop: 16 }}>
      <h3>Attendance Policy &amp; Defaulter Threshold</h3>
      <p className="muted">Students whose attendance percentage falls below the threshold appear in the Defaulter Report and defaulter exports. The two policy switches change how every percentage in the system is calculated.</p>
      {msg && <div className="success">{msg}</div>}
      {err && <div className="error">{err}</div>}
      <div className="row" style={{ alignItems: 'end' }}>
        <div style={{ maxWidth: 220 }}>
          <label>Defaulter Threshold (%)</label>
          <input type="number" min="1" max="100" value={value} onChange={(e) => setValue(e.target.value)} />
        </div>
      </div>
      <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginTop: 12 }}>
        <input type="checkbox" checked={lateCounts} onChange={(e) => setLateCounts(e.target.checked)} style={{ marginTop: 3 }} />
        <span><b>Late counts as attended</b><br /><span className="muted">ON: percentage = (Present + Late) ÷ Eligible. OFF: Late no longer counts — percentage = Present ÷ Eligible.</span></span>
      </label>
      <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginTop: 10 }}>
        <input type="checkbox" checked={leaveExcluded} onChange={(e) => setLeaveExcluded(e.target.checked)} style={{ marginTop: 3 }} />
        <span><b>Exclude approved leave from eligible lectures</b><br /><span className="muted">ON: a lecture on an approved-leave day is left out of the student&apos;s total. OFF: approved-leave lectures count in the total (shown as Leave, not attended).</span></span>
      </label>
      <div style={{ marginTop: 14 }}>
        <button className="btn amber" onClick={save}>Save Attendance Policy</button>
      </div>
    </div>
  );
}

/* Phase 5: Admin announcement — posts a real notification to every
   active teacher and/or student in the chosen audience. */
function AnnouncementCard() {
  const [audience, setAudience] = useState('all');
  const [message, setMessage] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function post() {
    setMsg(''); setErr('');
    if (!message.trim()) { setErr('Write the announcement first.'); return; }
    setBusy(true);
    try {
      const r = await api.post('/api/notifications/announce', { audience, message: message.trim() });
      setMsg(`Announcement sent to ${r.sent} recipient(s). It appears under their bell icon.`);
      setMessage('');
    } catch (ex) { setErr(ex.message); }
    finally { setBusy(false); }
  }
  return (
    <div className="card" style={{ marginTop: 16 }}>
      <h3>Post an Announcement</h3>
      <p className="muted">The announcement is delivered as a notification to the chosen audience — it appears under their bell icon.</p>
      {msg && <div className="success">{msg}</div>}
      {err && <div className="error">{err}</div>}
      <div className="row" style={{ alignItems: 'end' }}>
        <div style={{ maxWidth: 220 }}>
          <label>Audience</label>
          <select value={audience} onChange={(e) => setAudience(e.target.value)}>
            <option value="all">All (Teachers + Students)</option>
            <option value="teachers">Teachers only</option>
            <option value="students">Students only</option>
          </select>
        </div>
        <div>
          <label>Announcement</label>
          <input value={message} onChange={(e) => setMessage(e.target.value)} placeholder="e.g. College will remain closed tomorrow" />
        </div>
        <div style={{ flex: '0 0 auto' }}>
          <button className="btn amber" onClick={post} disabled={busy}>{busy ? 'Sending…' : 'Post Announcement'}</button>
        </div>
      </div>
    </div>
  );
}

/* Phase 3 (GAP-016): Academic Structure — the Super Admin manages
   Departments, Programmes, Sessions, Semesters and Subjects as
   database records. Values are created, edited and DEACTIVATED —
   never deleted: a deactivated value stays on every historical
   record and report, it simply stops being selectable in forms.
   Duplicate names (and subject codes within their context) are
   rejected by the server with a clear message. */
const ACADEMIC_KIND_META = [
  { kind: 'departments', label: 'Departments' },
  { kind: 'programmes', label: 'Programmes' },
  { kind: 'sessions', label: 'Sessions' },
  { kind: 'semesters', label: 'Semesters' },
  { kind: 'subjects', label: 'Subjects' },
];
function AcademicStructure({ data, refresh }) {
  const [kind, setKind] = useState('departments');
  const [form, setForm] = useState({ name: '', department: '', code: '', programme: '', semester: '', session: '', teacherId: '' });
  const [editingId, setEditingId] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [onlyUnassigned, setOnlyUnassigned] = useState(false);
  const acad = data.academic || {};
  const lists = academicLists(data);
  const allRows = kind === 'subjects' ? (data.subjects || []) : (acad[kind] || []);
  const unassignedCount = kind === 'subjects' ? allRows.filter((r) => !r.teacherId).length : 0;
  const rows = (kind === 'subjects' && onlyUnassigned) ? allRows.filter((r) => !r.teacherId) : allRows;
  const teacherById = (id) => (data.teachers || []).find((t) => t.teacherId === id) || null;
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const blank = { name: '', department: '', code: '', programme: '', semester: '', session: '', teacherId: '' };

  function switchKind(k) { setKind(k); setEditingId(''); setForm(blank); setMsg(''); setErr(''); setOnlyUnassigned(false); }
  function startEdit(r) {
    setEditingId(r.id);
    setForm({ name: r.name || '', department: r.department || '', code: r.code || '', programme: r.programme || '', semester: r.semester || '', session: r.session || '', teacherId: r.teacherId || '' });
    setMsg(''); setErr('');
  }
  async function submit(e) {
    e.preventDefault();
    setMsg(''); setErr(''); setBusy(true);
    try {
      if (editingId) { await api.put(`/api/academic/${kind}/${editingId}`, form); setMsg(`"${form.name}" updated.`); }
      else { await api.post(`/api/academic/${kind}`, form); setMsg(`"${form.name}" added.`); }
      setEditingId(''); setForm(blank);
      refresh();
    } catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  }
  async function setActive(r, active) {
    setMsg(''); setErr('');
    try {
      const res = await api.post(`/api/academic/${kind}/${r.id}/${active ? 'reactivate' : 'deactivate'}`, {});
      const deps = res.dependencies && Object.keys(res.dependencies).length
        ? ` (${Object.entries(res.dependencies).map(([k, v]) => `${v} ${k}`).join(', ')} on record — history is kept)`
        : '';
      setMsg(`"${r.name}" ${active ? 'reactivated' : 'deactivated'}${active ? '' : deps}.`);
      refresh();
    } catch (ex) { setErr(ex.message); }
  }

  return (
    <div className="card" style={{ marginTop: 16 }}>
      <h3>Academic Structure</h3>
      <p className="muted">Departments, programmes, sessions, semesters and subjects are managed here — registration forms, filters and reports read these records. Deactivate a value that is no longer offered; it stays on historical records and is never deleted.</p>
      <div className="tabs">
        {ACADEMIC_KIND_META.map((m) => (
          <button key={m.kind} className={kind === m.kind ? 'active' : ''} onClick={() => switchKind(m.kind)}>{m.label}</button>
        ))}
      </div>
      {msg && <div className="success">{msg}</div>}
      {err && <div className="error">{err}</div>}
      <form onSubmit={submit}>
        <div className="row">
          <div><label>Name</label><input value={form.name} onChange={(e) => set('name', e.target.value)} required /></div>
          {kind === 'subjects' && (
            <>
              <div><label>Department</label>
                <select value={form.department} onChange={(e) => set('department', e.target.value)} required>
                  <option value="">Select…</option>
                  {lists.departments.map((d) => <option key={d} value={d}>{d}</option>)}
                </select></div>
              <div><label>Code</label><input value={form.code} onChange={(e) => set('code', e.target.value)} placeholder="e.g. IT-301" /></div>
              <div><label>Programme</label><input value={form.programme} onChange={(e) => set('programme', e.target.value)} placeholder="e.g. BS-IT" /></div>
              <div><label>Semester</label>
                <select value={form.semester} onChange={(e) => set('semester', e.target.value)}>
                  <option value="">—</option>
                  {lists.semesters.map((x) => <option key={x} value={x}>{x}</option>)}
                </select></div>
              <div><label>Session</label><input value={form.session} onChange={(e) => set('session', e.target.value)} placeholder="e.g. 2023-2027" /></div>
              <div><label>Assigned Teacher</label>
                <select value={form.teacherId} onChange={(e) => set('teacherId', e.target.value)}>
                  <option value="">No teacher assigned</option>
                  {(data.teachers || []).map((t) => <option key={t.teacherId} value={t.teacherId}>{t.name} ({t.teacherId}){t.active === false ? ' — deactivated' : ''}</option>)}
                </select></div>
            </>
          )}
          {kind === 'programmes' && (
            <div><label>Department</label>
              <select value={form.department} onChange={(e) => set('department', e.target.value)}>
                {/* Phase 7 (C23): this explicit empty choice exists ONLY
                    here — an unassigned programme shows in no form
                    dropdown until the Admin assigns it a department. */}
                <option value="">— No department —</option>
                {lists.departments.map((d) => <option key={d} value={d}>{d}</option>)}
              </select></div>
          )}
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          <button className="btn amber" disabled={busy}>{busy ? 'Saving…' : editingId ? 'Save Changes' : 'Add'}</button>
          {editingId && <button type="button" className="btn ghost" onClick={() => { setEditingId(''); setForm(blank); }}>Cancel edit</button>}
        </div>
      </form>
      {kind === 'subjects' && (
        <p style={{ marginTop: 12 }}>
          <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', fontWeight: 400 }}>
            <input type="checkbox" checked={onlyUnassigned} onChange={(e) => setOnlyUnassigned(e.target.checked)} />
            Show only subjects with no teacher assigned ({unassignedCount} of {allRows.length})
          </label>
        </p>
      )}
      <div className="tbl-wrap" style={{ marginTop: 12 }}>
      <table><thead><tr><th>Name</th>{kind === 'subjects' && <><th>Department</th><th>Code</th><th>Programme</th><th>Semester</th><th>Session</th><th>Assigned Teacher</th></>}{kind === 'programmes' && <th>Department</th>}<th>Status</th><th>Actions</th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.id} style={r.active === false ? { opacity: 0.65 } : {}}>
            <td><b>{r.name}</b></td>
            {kind === 'subjects' && <><td>{r.department}</td><td>{r.code || '—'}</td><td>{r.programme || '—'}</td><td>{r.semester || '—'}</td><td>{r.session || '—'}</td>
              <td>{!r.teacherId
                ? <span className="chip absent">No teacher assigned</span>
                : (() => { const t = teacherById(r.teacherId); return t
                    ? (t.active === false ? <span className="chip absent">{t.name} — deactivated</span> : <span>{t.name} ({t.teacherId})</span>)
                    : <span className="chip absent">Unknown teacher ({r.teacherId})</span>; })()}</td></>}
            {kind === 'programmes' && <td>{r.department || <span className="chip warn">No department assigned</span>}</td>}
            <td>{r.active === false ? <span className="chip absent">Inactive</span> : <span className="chip present">Active</span>}</td>
            <td><span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button type="button" className="btn small" onClick={() => startEdit(r)}>Edit</button>
              {r.active === false
                ? <button type="button" className="btn small green" onClick={() => setActive(r, true)}>Reactivate</button>
                : <button type="button" className="btn small red" onClick={() => setActive(r, false)}>Deactivate</button>}
            </span></td>
          </tr>))}
        </tbody></table>
      </div>
      {rows.length === 0 && <p className="muted">No records yet.</p>}
    </div>
  );
}

/* Settings: own password + defaulter threshold + demo-data reset + audit log.
   GAP-013: the Reset Demo Data card only exists when the server says
   the demo reset is enabled (non-production). In production the
   endpoint 404s and this card never renders. */
function Settings({ onReset, msg, data, refresh }) {
  const [demoReset, setDemoReset] = useState(false);
  useEffect(() => {
    fetch('/api/health').then((r) => r.json()).then((h) => setDemoReset(!!h.demoReset)).catch(() => setDemoReset(false));
  }, []);
  return (
    <div>
      {demoReset && (
        <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div>
            <h3 style={{ margin: 0 }}>Demo Data</h3>
            <span className="muted">Restore the original demo seed — every registration, attendance record and leave added since will be lost.</span>
          </div>
          <button className="btn red" onClick={onReset}>↺ Reset Demo Data</button>
        </div>
      )}
      {msg && <div className="success">{msg}</div>}
      <ThresholdSetting />
      <AnnouncementCard />
      <AcademicStructure data={data} refresh={refresh} />
      <ChangePassword />
      <AuditLog />
    </div>
  );
}

/* Super Admin portal: everything a teacher sees (unrestricted — Dashboard and
   Reports already span all departments/sessions/shifts), plus teacher
   management, the scanner, lectures and settings. Tab state lives in the
   app shell (sidebar navigation). */
/* Phase 4 (GAP-009): the weekly timetable — recurring entries from
   which actual lectures are generated (30-day horizon, idempotent;
   generated lectures appear in the teacher's My Lectures as Scheduled).
   Super Admin only. Every rule — end after start, teacher / class
   conflicts, duplicates, inactive teacher or subject — is enforced by
   the server, and its error message is shown as-is. */
const TT_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const ttPlusDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

function TimetableManager({ data }) {
  const lists = academicLists(data);
  const teachers = data.teachers || [];
  const subjectNames = (data.subjects || []).map((s) => (typeof s === 'string' ? s : s.name)).filter(Boolean);
  const [entries, setEntries] = useState(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(null); // null | 'new' | entry id
  const blank = () => ({
    department: lists.departments[0] || '', programme: programmesForDepartment(data, lists.departments[0])[0] || '',
    session: lists.sessions[0] || '', semester: SEMESTER_VALUES[0], shift: SHIFTS[0],
    subject: subjectNames[0] || '', teacherId: teachers[0] ? teachers[0].teacherId : '',
    day: 'Monday', startTime: '09:00', endTime: '10:00', room: '',
    effectiveFrom: todayLocal(), effectiveTo: ttPlusDays(90),
  });
  const [form, setForm] = useState(null);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  /* Phase 6 cascade: programme follows department, semester follows
     programme — an invalid child resets instead of staying stale. */
  const onDept = (dept) => {
    const progs = programmesForDepartment(data, dept);
    const programme = progs.includes(form.programme) ? form.programme : (progs[0] || form.programme);
    set({ department: dept, programme, semester: fixSemesterFor(programme, form.semester) });
  };
  const onProg = (p) => set({ programme: p, semester: fixSemesterFor(p, form.semester) });
  /* Phase 6: the subject list prefers this class's own subjects
     (programme + semester), then the department's, then all — and
     picking a subject pre-fills its assigned teacher (overridable). */
  const subjectRecords = (data.subjects || []).filter((s) => s && typeof s === 'object');
  const exactSubjects = form ? subjectRecords.filter((s) => (s.programme || '') === form.programme && (s.semester || '') === form.semester) : [];
  const deptSubjects = form ? subjectRecords.filter((s) => s.department === form.department) : [];
  const subjectChoices = form
    ? (exactSubjects.length ? exactSubjects : (deptSubjects.length ? deptSubjects : subjectRecords)).map((s) => s.name)
    : subjectNames;
  const onSubject = (name) => {
    const rec = subjectRecords.find((s) => s.name === name);
    set(rec && rec.teacherId ? { subject: name, teacherId: rec.teacherId } : { subject: name });
  };
  /* Phase 6: weekly grid view state (by teacher / by class). */
  const [gridMode, setGridMode] = useState('teacher');
  const [gridTeacher, setGridTeacher] = useState('');
  const [gridClass, setGridClass] = useState({ department: '', programme: '', session: '', semester: '', shift: '' });
  const setGridClassField = (k, v) => setGridClass((c) => {
    const next = { ...c, [k]: v };
    if (k === 'department') {
      const progs = programmesForDepartment(data, v);
      if (!progs.includes(next.programme)) next.programme = '';
      next.semester = fixSemesterFor(next.programme, next.semester);
    }
    if (k === 'programme') next.semester = fixSemesterFor(v, next.semester);
    return next;
  });

  async function load() {
    try { const r = await api.get('/api/timetable'); setEntries(r.timetable); }
    catch (ex) { setErr(ex.message); }
  }
  useEffect(() => { load(); }, []);

  function genNote(g) {
    if (!g) return '';
    return ` Lectures: ${g.created} created, ${g.updated} updated, ${g.removed} removed, ${g.skipped + g.existing} already up to date.`;
  }

  async function save() {
    setErr(''); setMsg(''); setBusy(true);
    try {
      const r = editing === 'new'
        ? await api.post('/api/timetable', form)
        : await api.put(`/api/timetable/${editing}`, form);
      setMsg(`Timetable entry saved.${genNote(r.generation)}`);
      setEditing(null); setForm(null);
      await load();
    } catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  }

  async function act(entry, action) {
    setErr(''); setMsg(''); setBusy(true);
    try {
      if (action === 'generate') {
        const r = await api.post(`/api/timetable/${entry.id}/generate`, {});
        setMsg(`Generation re-run for ${entry.subject}.${genNote(r.generation)}`);
      } else {
        if (action === 'deactivate' && !window.confirm(`Deactivate this entry?\n\n${entry.subject} — ${entry.day} ${entry.startTime}–${entry.endTime}\nFuture Scheduled lectures that have not been held will be removed. Lectures already held are never touched.`)) { setBusy(false); return; }
        const r = await api.post(`/api/timetable/${entry.id}/${action}`, {});
        setMsg(`Entry ${action}d.${genNote(r.generation)}`);
      }
      await load();
    } catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  }

  if (entries === null && !err) return <div className="card">Loading…</div>;
  return (
    <div className="card">
      <h3>Timetable</h3>
      <p className="muted">The weekly class schedule. Saving an entry generates its lectures for the next 30 days (re-saving never duplicates a lecture, and a lecture that has been held is never changed). Teachers open each generated lecture from <b>My Lectures</b> when the class starts. A teacher or a class cannot be double-booked — conflicts are refused by the server.</p>
      {err && <div className="error">{err}</div>}
      {msg && <div className="ok">{msg}</div>}

      {editing === null && (
        <p><button className="primary" onClick={() => { setForm(blank()); setEditing('new'); setErr(''); setMsg(''); }}>+ Add Timetable Entry</button></p>
      )}

      {editing !== null && form && (
        <div style={{ background: 'var(--panel2, #f6f8fb)', border: '1px solid var(--line, #dde3ec)', borderRadius: 10, padding: 12, margin: '10px 0' }}>
          <b>{editing === 'new' ? 'New Timetable Entry' : `Edit Timetable Entry ${editing}`}</b>
          <div className="row" style={{ alignItems: 'end', marginTop: 8 }}>
            <div><label>Department</label>
              <select value={form.department} onChange={(e) => onDept(e.target.value)}>{lists.departments.map((d) => <option key={d} value={d}>{d}</option>)}</select></div>
            <div><label>Programme</label>
              <select value={form.programme} onChange={(e) => onProg(e.target.value)}>{programmesForDepartment(data, form.department).map((d) => <option key={d} value={d}>{d}</option>)}</select></div>
            <div><label>Session</label>
              <select value={form.session} onChange={(e) => set({ session: e.target.value })}>{lists.sessions.map((d) => <option key={d} value={d}>{d}</option>)}</select></div>
            <div><label>Semester</label>
              <select value={form.semester} onChange={(e) => set({ semester: e.target.value })}>{semestersForProgramme(SEMESTER_VALUES, form.programme).map((d) => <option key={d} value={d}>{d}</option>)}</select></div>
            <div><label>Shift</label>
              <select value={form.shift} onChange={(e) => set({ shift: e.target.value })}>{SHIFTS.map((d) => <option key={d} value={d}>{d}</option>)}</select></div>
          </div>
          <div className="row" style={{ alignItems: 'end' }}>
            <div><label>Subject</label>
              <select value={form.subject} onChange={(e) => onSubject(e.target.value)}>{[...new Set([...subjectChoices, form.subject].filter(Boolean))].map((d) => <option key={d} value={d}>{d}</option>)}</select></div>
            <div><label>Teacher</label>
              <select value={form.teacherId} onChange={(e) => set({ teacherId: e.target.value })}>{teachers.map((t) => <option key={t.teacherId} value={t.teacherId}>{t.name} ({t.teacherId}){t.active === false ? ' — deactivated' : ''}</option>)}</select></div>
            <div><label>Day</label>
              <select value={form.day} onChange={(e) => set({ day: e.target.value })}>{TT_DAYS.map((d) => <option key={d} value={d}>{d}</option>)}</select></div>
            <div><label>Start Time</label>
              <input type="time" value={form.startTime} onChange={(e) => set({ startTime: e.target.value })} /></div>
            <div><label>End Time</label>
              <input type="time" value={form.endTime} onChange={(e) => set({ endTime: e.target.value })} /></div>
            <div><label>Room (optional)</label>
              <input value={form.room} onChange={(e) => set({ room: e.target.value })} placeholder="e.g. Lab 2" /></div>
          </div>
          <div className="row" style={{ alignItems: 'end' }}>
            <div><label>Effective From</label>
              <input type="date" value={form.effectiveFrom} onChange={(e) => set({ effectiveFrom: e.target.value })} /></div>
            <div><label>Effective To</label>
              <input type="date" value={form.effectiveTo} onChange={(e) => set({ effectiveTo: e.target.value })} /></div>
          </div>
          <p style={{ marginTop: 10 }}>
            <button className="primary" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save Entry'}</button>{' '}
            <button disabled={busy} onClick={() => { setEditing(null); setForm(null); }}>Cancel</button>
          </p>
        </div>
      )}

      {/* Phase 6 (owner item): the weekly timetable TABLE — days as
          columns, time slots as rows, by teacher or by class. */}
      <div style={{ borderTop: '1px dashed var(--line, #dde3ec)', marginTop: 16, paddingTop: 12 }}>
        <b>Weekly Timetable</b>
        <div className="tabs" style={{ marginTop: 8 }}>
          <button className={gridMode === 'teacher' ? 'active' : ''} onClick={() => setGridMode('teacher')}>By Teacher</button>
          <button className={gridMode === 'class' ? 'active' : ''} onClick={() => setGridMode('class')}>By Class</button>
        </div>
        {gridMode === 'teacher' ? (
          <div className="row" style={{ alignItems: 'end' }}>
            <div><label>Teacher</label>
              <select value={gridTeacher} onChange={(e) => setGridTeacher(e.target.value)}>
                <option value="">Select a teacher…</option>
                {teachers.map((t) => <option key={t.teacherId} value={t.teacherId}>{t.name} ({t.teacherId}){t.active === false ? ' — deactivated' : ''}</option>)}
              </select></div>
          </div>
        ) : (
          <div className="row" style={{ alignItems: 'end' }}>
            <div><label>Department</label>
              <select value={gridClass.department} onChange={(e) => setGridClassField('department', e.target.value)}>
                <option value="">Select…</option>{lists.departments.map((d) => <option key={d} value={d}>{d}</option>)}
              </select></div>
            <div><label>Programme</label>
              <select value={gridClass.programme} onChange={(e) => setGridClassField('programme', e.target.value)}>
                <option value="">Select…</option>{programmesForDepartment(data, gridClass.department).map((d) => <option key={d} value={d}>{d}</option>)}
              </select></div>
            <div><label>Session</label>
              <select value={gridClass.session} onChange={(e) => setGridClassField('session', e.target.value)}>
                <option value="">Select…</option>{lists.sessions.map((d) => <option key={d} value={d}>{d}</option>)}
              </select></div>
            <div><label>Semester</label>
              <select value={gridClass.semester} onChange={(e) => setGridClassField('semester', e.target.value)}>
                <option value="">Select…</option>{semestersForProgramme(SEMESTER_VALUES, gridClass.programme).map((d) => <option key={d} value={d}>{d}</option>)}
              </select></div>
            <div><label>Shift</label>
              <select value={gridClass.shift} onChange={(e) => setGridClassField('shift', e.target.value)}>
                <option value="">Select…</option>{SHIFTS.map((d) => <option key={d} value={d}>{d}</option>)}
              </select></div>
          </div>
        )}
        {(() => {
          const active = (entries || []).filter((e) => e.active !== false);
          const shown = gridMode === 'teacher'
            ? (gridTeacher ? active.filter((e) => e.teacherId === gridTeacher) : null)
            : ((gridClass.department && gridClass.programme && gridClass.session && gridClass.semester && gridClass.shift)
              ? active.filter((e) => e.department === gridClass.department && e.programme === gridClass.programme && e.session === gridClass.session && e.semester === gridClass.semester && e.shift === gridClass.shift)
              : null);
          if (shown === null) return <p className="muted" style={{ marginTop: 8 }}>{gridMode === 'teacher' ? 'Select a teacher to see his weekly timetable.' : 'Select the full class (department, programme, session, semester, shift) to see its weekly timetable.'}</p>;
          if (shown.length === 0) return <p className="muted" style={{ marginTop: 8 }}>No timetable entries yet — add the first entry below.</p>;
          const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
          const times = [...new Set(shown.map((e) => e.startTime))].sort();
          return (
            <div className="tbl-wrap" style={{ marginTop: 8 }}>
              <table>
                <thead><tr><th>Time</th>{days.map((d) => <th key={d}>{d}</th>)}</tr></thead>
                <tbody>{times.map((t) => (
                  <tr key={t}>
                    <td style={{ whiteSpace: 'nowrap' }}><b>{t}</b></td>
                    {days.map((d) => {
                      const cell = shown.filter((e) => e.day === d && e.startTime === t);
                      return (
                        <td key={d}>{cell.map((e) => (
                          <div key={e.id} style={{ marginBottom: 6 }}>
                            <b>{e.subject}</b><br />
                            <span className="muted">{gridMode === 'teacher'
                              ? `${e.department} · ${e.programme} · ${e.session} · Sem ${e.semester} · ${e.shift}`
                              : `${e.teacherName} (${e.teacherId})`}{e.room ? ` · Room ${e.room}` : ''}<br />{e.startTime}–{e.endTime}</span>
                          </div>
                        ))}</td>
                      );
                    })}
                  </tr>
                ))}</tbody>
              </table>
            </div>
          );
        })()}
      </div>

      <div className="tbl-wrap">
        <table><thead><tr><th>Day &amp; Time</th><th>Subject</th><th>Class</th><th>Teacher</th><th>Room</th><th>Effective</th><th>Status</th><th></th></tr></thead>
          <tbody>{(entries || []).map((e) => (
            <tr key={e.id} style={e.active === false ? { opacity: 0.55 } : undefined}>
              <td style={{ whiteSpace: 'nowrap' }}>{e.day}<br /><span className="muted">{e.startTime}–{e.endTime}</span></td>
              <td>{e.subject}</td>
              <td>{e.department}<br /><span className="muted">{e.programme} · {e.session} · Sem {e.semester} · {e.shift}</span></td>
              <td>{e.teacherName}<br /><span className="muted">{e.teacherId}</span></td>
              <td>{e.room || '—'}</td>
              <td style={{ whiteSpace: 'nowrap' }}>{e.effectiveFrom} → {e.effectiveTo}</td>
              <td>{e.active === false ? 'Inactive' : 'Active'}</td>
              <td style={{ whiteSpace: 'nowrap' }}>
                <button disabled={busy} onClick={() => { setForm({ ...e }); setEditing(e.id); setErr(''); setMsg(''); }}>Edit</button>{' '}
                <button disabled={busy} onClick={() => act(e, 'generate')}>Regenerate</button>{' '}
                {e.active === false
                  ? <button disabled={busy} onClick={() => act(e, 'reactivate')}>Reactivate</button>
                  : <button disabled={busy} onClick={() => act(e, 'deactivate')}>Deactivate</button>}
              </td>
            </tr>))}
          </tbody></table>
      </div>
      {(entries || []).length === 0 && <p className="muted">No timetable entries yet. Add the first entry above — its lectures for the next 30 days are generated automatically.</p>}
    </div>
  );
}

export default function AdminPortal({ data, refresh, tab = 'dashboard', preset = null, goTo }) {
  const [epoch, setEpoch] = useState(0);
  const [msg, setMsg] = useState('');

  async function resetDemo() {
    if (!window.confirm('Reset ALL demo data back to the original seed?\n\nEvery registration, attendance record and leave added since will be lost.')) return;
    const r = await api.post('/api/admin/reset-demo', {});
    // The reset wipes all sessions; the server returns a fresh token for
    // this Super Admin — swap it into the saved session so the console
    // keeps working without a fresh login.
    if (r && r.token) {
      try {
        const s = JSON.parse(localStorage.getItem('qattend_session') || 'null');
        if (s) { s.token = r.token; if (r.admin) s.admin = r.admin; localStorage.setItem('qattend_session', JSON.stringify(s)); }
      } catch { /* session will simply ask for login again */ }
    }
    setMsg('Demo data has been reset to the original seed.');
    setEpoch((e) => e + 1);
    refresh();
  }

  return (
    <div key={epoch}>
      {tab === 'dashboard' && <Dashboard data={data} goTo={goTo} />}
      {tab === 'scanner' && <AdminScanner data={data} />}
      {tab === 'teachers' && <TeacherManagement data={data} refresh={refresh} />}
      {tab === 'register' && <Register data={data} refresh={refresh} role="admin" preset={preset} />}
      {tab === 'lectures' && <LecturesView />}
      {tab === 'timetable' && <TimetableManager data={data} />}
      {tab === 'cards' && <QrCards data={data} refresh={refresh} />}
      {tab === 'reports' && <ReportsCenter data={data} />}
      {tab === 'leaves' && <Leaves approverName="Super Admin" isAdmin />}
      {tab === 'settings' && <Settings onReset={resetDemo} msg={msg} data={data} refresh={refresh} />}
    </div>
  );
}
