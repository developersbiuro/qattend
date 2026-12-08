import React, { useEffect, useState } from 'react';
import { api } from '../api.js';
import { Dashboard, Register, QrCards, Reports, Leaves } from './TeacherPortal.jsx';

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
  };
  if (err) return <div className="card"><h3>Audit Log</h3><div className="error">{err}</div></div>;
  if (!rows) return <div className="card">Loading…</div>;
  return (
    <div className="card">
      <h3>Audit Log — {rows.length}</h3>
      <p className="muted">Every attendance change made after marking is recorded here with the old status, new status, the reason given, who made it and when. Card reissues and student deactivations are recorded too.</p>
      <table><thead><tr><th>When</th><th>Action</th><th>Student</th><th>Change</th><th>Reason</th><th>By</th></tr></thead>
        <tbody>{rows.map((a) => (
          <tr key={a.id}>
            <td style={{ whiteSpace: 'nowrap' }}>{new Date(a.at).toLocaleString([], { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</td>
            <td>{label[a.type] || a.type}</td>
            <td>{a.studentName ? <>{a.studentName}<br /><span className="muted">{a.collegeRoll}</span></> : '—'}</td>
            <td>{a.oldStatus ? `${a.oldStatus} → ${a.newStatus}` : '—'}</td>
            <td>{a.reason || '—'}</td>
            <td>{a.actorName || a.actorId || a.actorRole || '—'}</td>
          </tr>))}
        </tbody></table>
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
      {data.teachers.length === 0 && <p className="muted">No teachers registered yet.</p>}
    </div>
  );
}

/* Super Admin portal: everything a teacher sees (unrestricted — Dashboard and
   Reports already span all departments/sessions/shifts), plus teacher
   management and the demo-data reset. */
export default function AdminPortal({ data, refresh }) {
  const [tab, setTab] = useState('dashboard');
  const [epoch, setEpoch] = useState(0);
  const [msg, setMsg] = useState('');
  const tabs = [
    ['dashboard', 'Dashboard'], ['teachers', 'Teachers'], ['register', 'Register'],
    ['cards', 'QR Cards'], ['reports', 'Reports'], ['leaves', 'Leaves'], ['audit', 'Audit Log'],
  ];

  async function resetDemo() {
    if (!window.confirm('Reset ALL demo data back to the original seed?\n\nEvery registration, attendance record and leave added since will be lost.')) return;
    await api.post('/api/admin/reset-demo', {});
    setMsg('Demo data has been reset to the original seed.');
    setEpoch((e) => e + 1);
    refresh();
  }

  return (
    <div>
      <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <div>
          <h3 style={{ margin: 0 }}>Super Admin — Whole College</h3>
          <span className="muted">All departments, sessions, shifts, subjects and lectures — no restriction.</span>
        </div>
        <button className="btn red" onClick={resetDemo}>↺ Reset Demo Data</button>
      </div>
      {msg && <div className="success">{msg}</div>}
      <div className="tabs no-print">
        {tabs.map(([k, lbl]) => <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{lbl}</button>)}
      </div>
      <div key={epoch}>
        {tab === 'dashboard' && <Dashboard data={data} />}
        {tab === 'teachers' && <TeacherManagement data={data} refresh={refresh} />}
        {tab === 'register' && <Register data={data} refresh={refresh} role="admin" />}
        {tab === 'cards' && <QrCards data={data} refresh={refresh} />}
        {tab === 'reports' && <Reports data={data} />}
        {tab === 'leaves' && <Leaves approverName="Super Admin" />}
        {tab === 'audit' && <AuditLog />}
      </div>
    </div>
  );
}
