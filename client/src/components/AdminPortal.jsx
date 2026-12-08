import React, { useEffect, useState } from 'react';
import { api } from '../api.js';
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

/* Super Admin — teacher management: list, reset password, remove.
   (Adding a teacher is done from the Register tab, same as for teachers.) */
function TeacherManagement({ data, refresh }) {
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [newPw, setNewPw] = useState({});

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
      <p className="muted">Add a new teacher from the <b>Register</b> tab. Here you can reset a teacher's password or remove a teacher.</p>
      {msg && <div className="success">{msg}</div>}
      {err && <div className="error">{err}</div>}
      <div className="tbl-wrap">
      <table><thead><tr><th>Teacher</th><th>Teacher ID</th><th>Home Department</th><th>Shift</th><th>Reset Password</th><th>Action</th></tr></thead>
        <tbody>{data.teachers.map((t) => (
          <tr key={t.teacherId}>
            <td><b>{t.name}</b></td><td>{t.teacherId}</td><td>{t.department}</td><td>{t.shift}</td>
            <td>
              <span style={{ display: 'flex', gap: 6 }}>
                <input type="text" placeholder="New password" value={newPw[t.teacherId] || ''}
                  onChange={(e) => setNewPw((m) => ({ ...m, [t.teacherId]: e.target.value }))} />
                <button className="btn small amber" onClick={() => resetPassword(t)}>Reset</button>
              </span>
            </td>
            <td><button className="btn small red" onClick={() => removeTeacher(t)}>Remove</button></td>
          </tr>))}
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

/* Settings: own password + defaulter threshold + demo-data reset + audit log. */
function Settings({ onReset, msg }) {
  return (
    <div>
      <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <div>
          <h3 style={{ margin: 0 }}>Demo Data</h3>
          <span className="muted">Restore the original demo seed — every registration, attendance record and leave added since will be lost.</span>
        </div>
        <button className="btn red" onClick={onReset}>↺ Reset Demo Data</button>
      </div>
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
