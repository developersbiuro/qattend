import React, { useEffect, useState } from 'react';
import { api, DEPARTMENTS, SESSIONS, SHIFTS } from '../api.js';
import { Dashboard, Register, QrCards, Leaves, Scanner, LecturesView, ChangePassword } from './TeacherPortal.jsx';
import ReportsCenter from './ReportsCenter.jsx';

/* Super Admin: the audit trail — attendance corrections (with old/new
   status and the required reason), card reissues and student
   deactivations/reactivations, each with who did it and when. */
function AuditLog() {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    api.get('/api/audit').then((r) => setRows(r.audit)).catch((ex) => setErr(ex.message));
  }, []);
  const label = {
    'attendance-correction': 'Attendance corrected',
    'card-reissue': 'Card reissued',
    'student-deactivate': 'Student deactivated',
    'student-reactivate': 'Student reactivated',
    'leave-decision': 'Leave decided',
    'leave-conversion': 'Absent converted to Leave (approved leave)',
    'mark-all-absent': 'Lecture closed — mark all absent',
    'student-activation': 'Student account activated',
    'student-password-reset': 'Student password reset (staff code)',
    'student-reset-code-issued': 'Student reset code issued',
    'password-change': 'Password changed',
    'teacher-create': 'Teacher created',
    'teacher-update': 'Teacher updated (assignments / permissions)',
    'teacher-deactivate': 'Teacher deactivated',
    'teacher-reactivate': 'Teacher reactivated',
    'teacher-password-reset': 'Teacher password reset by Admin',
  };
  if (err) return <div className="card"><h3>Audit Log</h3><div className="error">{err}</div></div>;
  if (!rows) return <div className="card">Loading…</div>;
  return (
    <div className="card">
      <h3>Audit Log — {rows.length}</h3>
      <p className="muted">Every attendance change made after marking is recorded here with the old status, new status, the reason given, who made it and when. Card reissues and student deactivations are recorded too.</p>
      <div className="tbl-wrap">
      <table><thead><tr><th>When</th><th>Action</th><th>Student</th><th>Change</th><th>Reason</th><th>By</th></tr></thead>
        <tbody>{rows.map((a) => (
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
};

/* Phase 2 (GAP-006): one teacher's assigned classes + permission
   toggles. A teacher only sees / marks / manages students inside his
   assigned classes (Department + Session + Shift, optionally limited
   to the listed subjects — empty subjects = all subjects of the
   class). Saved through PUT /api/teachers/:id (Super Admin only). */
function TeacherAccessEditor({ teacher, data, onSaved }) {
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
                {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
              </select></div>
            <div><label>Session</label>
              <select value={a.session} onChange={(e) => setRow(i, { session: e.target.value })}>
                {SESSIONS.map((s) => <option key={s} value={s}>{s}</option>)}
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
      <button type="button" className="btn small" onClick={() => setAssignments((rows) => [...rows, { department: teacher.department || DEPARTMENTS[0], session: SESSIONS[3], shift: teacher.shift || 'Morning', subjects: [] }])}>+ Add a class</button>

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

/* Defaulter threshold: students below this attendance % are reported
   as defaulters everywhere (Reports Center, exports, dashboard). */
function ThresholdSetting() {
  const [value, setValue] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => {
    api.get('/api/settings').then((r) => setValue(String(r.defaulterThreshold))).catch(() => {});
  }, []);
  async function save() {
    setMsg(''); setErr('');
    try {
      const r = await api.post('/api/settings', { defaulterThreshold: Number(value) });
      setValue(String(r.defaulterThreshold));
      setMsg(`Defaulter threshold saved — students below ${r.defaulterThreshold}% are now defaulters.`);
    } catch (ex) { setErr(ex.message); }
  }
  return (
    <div className="card" style={{ marginTop: 16 }}>
      <h3>Defaulter Threshold</h3>
      <p className="muted">Students whose attendance percentage falls below this value appear in the Defaulter Report and defaulter exports.</p>
      {msg && <div className="success">{msg}</div>}
      {err && <div className="error">{err}</div>}
      <div className="row" style={{ alignItems: 'end' }}>
        <div style={{ maxWidth: 220 }}>
          <label>Threshold (%)</label>
          <input type="number" min="1" max="100" value={value} onChange={(e) => setValue(e.target.value)} />
        </div>
        <div style={{ flex: '0 0 auto' }}>
          <button className="btn amber" onClick={save}>Save Threshold</button>
        </div>
      </div>
    </div>
  );
}

/* Settings: own password + defaulter threshold + demo-data reset + audit log.
   GAP-013: the Reset Demo Data card only exists when the server says
   the demo reset is enabled (non-production). In production the
   endpoint 404s and this card never renders. */
function Settings({ onReset, msg }) {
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
      <ChangePassword />
      <AuditLog />
    </div>
  );
}

/* Super Admin portal: everything a teacher sees (unrestricted — Dashboard and
   Reports already span all departments/sessions/shifts), plus teacher
   management, the scanner, lectures and settings. Tab state lives in the
   app shell (sidebar navigation). */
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
      {tab === 'cards' && <QrCards data={data} refresh={refresh} />}
      {tab === 'reports' && <ReportsCenter data={data} />}
      {tab === 'leaves' && <Leaves approverName="Super Admin" />}
      {tab === 'settings' && <Settings onReset={resetDemo} msg={msg} />}
    </div>
  );
}
