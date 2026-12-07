import React, { useEffect, useMemo, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { api, DEPARTMENTS, SESSIONS, SHIFTS, downloadCsv } from '../api.js';
import QrCard from './QrCard.jsx';

const today = () => new Date().toISOString().slice(0, 10);

/* Dropdown with a standard list + values already in data + "Other" free text. */
function ListDropdown({ label, value, onChange, options }) {
  const [other, setOther] = useState(false);
  const isOther = other || (value && !options.includes(value));
  return (
    <div>
      <label>{label}</label>
      {isOther ? (
        <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={`Type ${label}`} />
      ) : (
        <select
          value={value}
          onChange={(e) => {
            if (e.target.value === '__other__') { setOther(true); onChange(''); }
            else onChange(e.target.value);
          }}
        >
          <option value="">Select…</option>
          {options.map((o) => <option key={o} value={o}>{o}</option>)}
          <option value="__other__">Other (type new)</option>
        </select>
      )}
    </div>
  );
}

function ScopeFilters({ data, scope, setScope, includeSubject, allowAll }) {
  const deptOptions = useMemo(() => [...new Set([...DEPARTMENTS, ...data.students.map((s) => s.department), ...data.teachers.map((t) => t.department)])], [data]);
  const sessionOptions = useMemo(() => [...new Set([...SESSIONS, ...data.students.map((s) => s.session)])], [data]);
  const subjectOptions = useMemo(() => data.subjects.filter((s) => !scope.department || s.department === scope.department), [data, scope.department]);
  return (
    <div className="row">
      <div>
        <label>Department</label>
        <select value={scope.department} onChange={(e) => setScope({ ...scope, department: e.target.value, subject: '' })}>
          {allowAll && <option value="">All Departments</option>}
          {deptOptions.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
      </div>
      <div>
        <label>Session</label>
        <select value={scope.session} onChange={(e) => setScope({ ...scope, session: e.target.value })}>
          {allowAll && <option value="">All Sessions</option>}
          {sessionOptions.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>
      <div>
        <label>Shift</label>
        <select value={scope.shift} onChange={(e) => setScope({ ...scope, shift: e.target.value })}>
          {allowAll && <option value="">All Shifts</option>}
          {SHIFTS.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>
      {includeSubject && (
        <div>
          <label>Subject</label>
          <select value={scope.subject} onChange={(e) => setScope({ ...scope, subject: e.target.value })}>
            <option value="">All Subjects / All Lectures</option>
            {subjectOptions.map((s) => <option key={s.id} value={s.name}>{s.name}</option>)}
          </select>
        </div>
      )}
    </div>
  );
}

/* ------------------------------ Dashboard ------------------------------ */
export function Dashboard({ data }) {
  const [scope, setScope] = useState({ department: '', session: '', shift: '', subject: '' });
  const [ov, setOv] = useState(null);
  useEffect(() => {
    const q = new URLSearchParams(scope).toString();
    api.get(`/api/overview?${q}`).then(setOv).catch(() => setOv(null));
  }, [scope.department, scope.session, scope.shift, scope.subject]);
  if (!ov) return <div className="card">Loading…</div>;
  return (
    <div>
      <div className="card">
        <h3>Dashboard</h3>
        <ScopeFilters data={data} scope={scope} setScope={setScope} includeSubject allowAll />
      </div>
      <div className="grid stats">
        <div className="stat"><div className="num">{ov.counts.students}</div><div className="lbl">Students</div></div>
        <div className="stat"><div className="num">{ov.counts.teachers}</div><div className="lbl">Teachers</div></div>
        <div className="stat"><div className="num">{ov.counts.subjects}</div><div className="lbl">Subjects</div></div>
        <div className="stat"><div className="num">{ov.counts.todayLectures}</div><div className="lbl">Lectures Today</div></div>
        <div className="stat"><div className="num">{ov.today.percentage}%</div><div className="lbl">Present Today</div></div>
        <div className="stat"><div className="num">{ov.overall.percentage}%</div><div className="lbl">Overall Attendance</div></div>
      </div>
      <div className="grid two" style={{ marginTop: 14 }}>
        <div className="card">
          <h3>Department-wise Attendance</h3>
          <table><thead><tr><th>Department</th><th>Lectures</th><th>Present</th><th>%</th></tr></thead>
            <tbody>{ov.byDepartment.map((d) => <tr key={d.name}><td>{d.name}</td><td>{d.lectures}</td><td>{d.present}/{d.total}</td><td><b>{d.percentage}%</b></td></tr>)}</tbody></table>
        </div>
        <div className="card">
          <h3>Subject-wise Attendance</h3>
          <table><thead><tr><th>Subject</th><th>Lectures</th><th>Present</th><th>%</th></tr></thead>
            <tbody>{ov.bySubject.map((d) => <tr key={d.name}><td>{d.name}</td><td>{d.lectures}</td><td>{d.present}/{d.total}</td><td><b>{d.percentage}%</b></td></tr>)}</tbody></table>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------ Register ------------------------------- */
export function Register({ data, refresh }) {
  const [kind, setKind] = useState('student');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [form, setForm] = useState({ name: '', collegeRoll: '', gcRoll: '', phone: '', department: '', session: '', shift: '', teacherId: '', password: '' });
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const deptOptions = useMemo(() => [...new Set([...DEPARTMENTS, ...data.students.map((s) => s.department), ...data.teachers.map((t) => t.department), ...data.subjects.map((s) => s.department)])], [data]);
  const sessionOptions = useMemo(() => [...new Set([...SESSIONS, ...data.students.map((s) => s.session)])], [data]);

  async function removeStudent(s) {
    if (!window.confirm(`Remove student "${s.name}" (College Roll ${s.collegeRoll})?\n\nHis QR ID card, attendance records and leave applications will be permanently deleted. This is for a student who left the college or was registered by mistake.`)) return;
    setMsg(''); setErr('');
    try {
      await api.del(`/api/students/${s.id}`);
      setMsg(`Student "${s.name}" removed — his QR card and all his records are deleted.`);
      refresh();
    } catch (ex) { setErr(ex.message); }
  }

  async function submit(e) {
    e.preventDefault();
    setMsg(''); setErr('');
    try {
      if (kind === 'student') { await api.post('/api/students', form); setMsg(`Student "${form.name}" registered — QR ID card is ready in the QR Cards tab.`); }
      if (kind === 'teacher') { await api.post('/api/teachers', form); setMsg(`Teacher "${form.name}" registered with ID ${form.teacherId}.`); }
      if (kind === 'subject') { await api.post('/api/subjects', { name: form.name, department: form.department }); setMsg(`Subject "${form.name}" added.`); }
      setForm({ name: '', collegeRoll: '', gcRoll: '', phone: '', department: '', session: '', shift: '', teacherId: '', password: '' });
      refresh();
    } catch (ex) { setErr(ex.message); }
  }

  return (
    <div className="card">
      <h3>Register</h3>
      <div className="tabs">
        {['student', 'teacher', 'subject'].map((k) => (
          <button key={k} className={kind === k ? 'active' : ''} onClick={() => setKind(k)}>{k[0].toUpperCase() + k.slice(1)}</button>
        ))}
      </div>
      {msg && <div className="success">{msg}</div>}
      {err && <div className="error">{err}</div>}
      <form onSubmit={submit}>
        <label>{kind === 'subject' ? 'Subject Name' : 'Full Name'}</label>
        <input value={form.name} onChange={(e) => set('name', e.target.value)} required />
        {kind === 'student' && (
          <div className="row">
            <div><label>College Roll No</label><input value={form.collegeRoll} onChange={(e) => set('collegeRoll', e.target.value)} required /></div>
            <div><label>GC Roll No</label><input value={form.gcRoll} onChange={(e) => set('gcRoll', e.target.value)} required /></div>
            <div><label>Phone Number</label><input value={form.phone} onChange={(e) => set('phone', e.target.value)} required /></div>
          </div>
        )}
        {kind === 'teacher' && (
          <div className="row">
            <div><label>Teacher ID</label><input value={form.teacherId} onChange={(e) => set('teacherId', e.target.value)} placeholder="e.g. T-104" required /></div>
            <div><label>Password (teacher sets his own)</label><input value={form.password} onChange={(e) => set('password', e.target.value)} required /></div>
          </div>
        )}
        <div className="row">
          <ListDropdown label="Department" value={form.department} onChange={(v) => set('department', v)} options={deptOptions} />
          {kind === 'student' && <ListDropdown label="Session" value={form.session} onChange={(v) => set('session', v)} options={sessionOptions} />}
          {kind !== 'subject' && (
            <div>
              <label>Shift</label>
              <select value={form.shift} onChange={(e) => set('shift', e.target.value)} required>
                <option value="">Select…</option>
                {SHIFTS.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          )}
        </div>
        <button className="btn amber" style={{ marginTop: 14 }}>Register {kind}</button>
      </form>

      <h3 style={{ marginTop: 22 }}>Registered Students — {data.students.length}</h3>
      <p className="muted">Remove a student who left the college or was registered by mistake. Removal deletes his QR ID card and all his attendance records.</p>
      <table><thead><tr><th>Student</th><th>College Roll</th><th>GC Roll</th><th>Department</th><th>Session</th><th>Shift</th><th>Action</th></tr></thead>
        <tbody>{data.students.map((s) => (
          <tr key={s.id}>
            <td><b>{s.name}</b><br /><span className="muted">{s.phone}</span></td>
            <td>{s.collegeRoll}</td><td>{s.gcRoll}</td><td>{s.department}</td><td>{s.session}</td><td>{s.shift}</td>
            <td><button type="button" className="btn small red" onClick={() => removeStudent(s)}>Remove</button></td>
          </tr>))}
        </tbody></table>
      {data.students.length === 0 && <p className="muted">No students registered yet.</p>}
    </div>
  );
}

/* ------------------------------ QR Cards ------------------------------- */
export function QrCards({ data }) {
  const [f, setF] = useState({ department: '', shift: '' });
  const list = data.students.filter((s) => (!f.department || s.department === f.department) && (!f.shift || s.shift === f.shift));
  return (
    <div className="card">
      <h3>QR ID Cards</h3>
      <div className="row no-print">
        <div><label>Department</label>
          <select value={f.department} onChange={(e) => setF({ ...f, department: e.target.value })}>
            <option value="">All</option>{DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
          </select></div>
        <div><label>Shift</label>
          <select value={f.shift} onChange={(e) => setF({ ...f, shift: e.target.value })}>
            <option value="">All</option>{SHIFTS.map((s) => <option key={s} value={s}>{s}</option>)}
          </select></div>
        <div><button className="btn" onClick={() => window.print()}>🖨 Print Cards</button></div>
      </div>
      <div className="cards-grid print-area" style={{ marginTop: 14 }}>
        {list.map((s) => <QrCard key={s.id} student={s} />)}
        {list.length === 0 && <p className="muted">No students in this filter.</p>}
      </div>
    </div>
  );
}

/* ------------------------------- Scanner ------------------------------- */
function Scanner({ data, teacher }) {
  const [scope, setScope] = useState({ department: teacher.department || '', session: '', shift: teacher.shift || '', subject: '' });
  const [roster, setRoster] = useState([]);
  const [status, setStatus] = useState('');
  const [err, setErr] = useState('');
  const [camOn, setCamOn] = useState(false);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const busyRef = useRef(false);

  const ready = scope.department && scope.session && scope.shift && scope.subject;

  async function loadRoster() {
    if (!ready) return;
    const r = await api.post('/api/lectures/roster', { ...scope, teacherId: teacher.teacherId, date: today() });
    setRoster(r.roster);
  }
  useEffect(() => { loadRoster().catch(() => {}); }, [scope.department, scope.session, scope.shift, scope.subject]);

  async function mark(student, st) {
    const r = await api.post('/api/attendance/mark', { ...scope, teacherId: teacher.teacherId, date: today(), studentId: student.id, status: st });
    setStatus(`✔ ${r.studentName} — ${st} (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`);
    if (navigator.vibrate) navigator.vibrate(120);
    loadRoster();
  }

  function handleScanText(text) {
    const m = text.match(/College Roll No:\s*([0-9]+)/);
    const roll = m ? m[1] : text.trim();
    const student = roster.find((s) => s.collegeRoll === roll) || data.students.find((s) => s.collegeRoll === roll);
    if (!student) { setErr(`Scanned code not recognised for this class: ${text.slice(0, 60)}`); return; }
    if (student.department !== scope.department || student.session !== scope.session || student.shift !== scope.shift) {
      setErr(`${student.name} is not in this class (${scope.department} / ${scope.session} / ${scope.shift}) — scan refused.`);
      return;
    }
    setErr('');
    mark(student, 'Present');
  }

  async function startCamera() {
    setErr('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      streamRef.current = stream;
      setCamOn(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play();
          const canvas = document.createElement('canvas');
          const tick = () => {
            const v = videoRef.current;
            if (v && v.readyState === v.HAVE_ENOUGH_DATA && !busyRef.current) {
              canvas.width = v.videoWidth; canvas.height = v.videoHeight;
              const ctx = canvas.getContext('2d');
              ctx.drawImage(v, 0, 0);
              const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const code = jsQR(img.data, img.width, img.height);
              if (code && code.data) { busyRef.current = true; handleScanText(code.data); setTimeout(() => { busyRef.current = false; }, 1500); }
            }
            rafRef.current = requestAnimationFrame(tick);
          };
          tick();
        }
      }, 100);
    } catch (e) {
      setErr('Camera not available here (needs HTTPS / Chrome with camera permission). Use Photo Scan or the roster below.');
    }
  }
  function stopCamera() {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop());
    setCamOn(false);
  }
  useEffect(() => () => stopCamera(), []);

  function photoScan(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width; canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);
      const d = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = jsQR(d.data, d.width, d.height);
      if (code && code.data) { setErr(''); handleScanText(code.data); }
      else setErr('No QR code found in that photo — try a clearer photo.');
      URL.revokeObjectURL(img.src);
    };
    img.src = URL.createObjectURL(file);
    e.target.value = '';
  }

  async function markAllAbsent() {
    await api.post('/api/attendance/mark-all-absent', { ...scope, teacherId: teacher.teacherId, date: today() });
    setStatus('All unmarked students marked Absent for this lecture.');
    loadRoster();
  }

  const presentCount = roster.filter((s) => s.status === 'Present').length;
  return (
    <div className="card">
      <h3>Scanner Console — {teacher.name} ({teacher.teacherId})</h3>
      <p className="muted">Select the lecture you are taking: Department + Session + Shift + Subject. Only that class's students can be marked.</p>
      <ScopeFilters data={data} scope={scope} setScope={setScope} includeSubject />
      {!ready && <div className="error" style={{ marginTop: 10 }}>Select Department, Session, Shift and Subject to open the roster.</div>}
      {err && <div className="error">{err}</div>}
      {status && <div className="success">{status}</div>}
      {ready && (
        <>
          <div className="row" style={{ marginTop: 12 }}>
            {!camOn
              ? <button className="btn amber" onClick={startCamera}>📷 Camera se Scan Karein</button>
              : <button className="btn red" onClick={stopCamera}>Stop Camera</button>}
            <label className="btn ghost" style={{ textAlign: 'center', margin: 0 }}>
              🖼 Photo Scan<input type="file" accept="image/*" capture="environment" style={{ display: 'none' }} onChange={photoScan} />
            </label>
            <button className="btn ghost" onClick={markAllAbsent}>Mark All Unmarked Absent</button>
          </div>
          {camOn && <div style={{ marginTop: 12 }}><video ref={videoRef} className="scan-video" muted playsInline /></div>}
          <h3 style={{ marginTop: 18 }}>Class Roster — {presentCount}/{roster.length} present</h3>
          {roster.map((s) => (
            <div className="roster-item" key={s.id}>
              <div><b>{s.name}</b> <span className="muted">({s.collegeRoll})</span></div>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                {s.status ? <span className={`chip ${s.status.toLowerCase()}`}>{s.status}</span> : <span className="chip none">Not marked</span>}
                <button className="btn small green" onClick={() => mark(s, 'Present')}>Present</button>
                <button className="btn small red" onClick={() => mark(s, 'Absent')}>Absent</button>
              </div>
            </div>
          ))}
          {roster.length === 0 && <p className="muted">No students registered in this class yet.</p>}
        </>
      )}
    </div>
  );
}

/* ------------------------------- Reports ------------------------------- */
export function Reports({ data }) {
  const [date, setDate] = useState(today());
  const [scope, setScope] = useState({ department: '', session: '', shift: '', subject: '' });
  const [reg, setReg] = useState(null);
  const [def, setDef] = useState([]);
  const [abs, setAbs] = useState([]);
  const qs = new URLSearchParams({ department: scope.department, session: scope.session, shift: scope.shift, subject: scope.subject }).toString();

  useEffect(() => {
    api.get(`/api/reports/register?date=${date}&${qs}`).then(setReg).catch(() => setReg(null));
    api.get(`/api/reports/defaulters?${qs}`).then((r) => setDef(r.defaulters)).catch(() => setDef([]));
  }, [date, qs]);
  useEffect(() => {
    api.get(`/api/reports/absent-today?${new URLSearchParams({ department: scope.department, session: scope.session, shift: scope.shift }).toString()}`)
      .then((r) => setAbs(r.absent)).catch(() => setAbs([]));
  }, [scope.department, scope.session, scope.shift]);

  function exportRegister() {
    if (!reg) return;
    const rows = [['Date', 'Department', 'Session', 'Shift', 'Subject', 'Teacher', 'Student', 'College Roll', 'Status']];
    reg.lectures.forEach((l) => l.roster.forEach((s) => rows.push([reg.date, l.department, l.session, l.shift, l.subject, l.teacherName, s.name, s.collegeRoll, s.status || 'Not Marked'])));
    downloadCsv(`qattend-register-${reg.date}.csv`, rows);
  }
  function exportDefaulters() {
    const rows = [['Student', 'College Roll', 'GC Roll', 'Phone', 'Department', 'Session', 'Shift', 'Present', 'Total', 'Percentage']];
    def.forEach((d) => rows.push([d.student.name, d.student.collegeRoll, d.student.gcRoll, d.student.phone, d.student.department, d.student.session, d.student.shift, d.present, d.total, d.percentage + '%']));
    downloadCsv('qattend-defaulters.csv', rows);
  }

  return (
    <div>
      <div className="card">
        <h3>Reports</h3>
        <div className="row">
          <div><label>Date</label><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
        </div>
        <div style={{ marginTop: 6 }}><ScopeFilters data={data} scope={scope} setScope={setScope} includeSubject allowAll /></div>
        <button className="btn" style={{ marginTop: 12 }} onClick={exportRegister}>⬇ Export Register (CSV)</button>
      </div>

      <div className="card">
        <h3>Daily Register — {date}{scope.subject ? ` — ${scope.subject}` : ' — All Lectures'}</h3>
        {reg && reg.lectures.length === 0 && <p className="muted">No lectures on this date for this scope.</p>}
        {reg && reg.lectures.map((l) => (
          <div key={l.id} style={{ marginBottom: 14 }}>
            <b>{l.subject}</b> <span className="muted">— {l.department} • {l.session} • {l.shift} • {l.teacherName}</span>
            <div style={{ marginTop: 6, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {l.roster.map((s) => (
                <span key={s.id} className={`chip ${s.status ? s.status.toLowerCase() : 'none'}`}>{s.name}: {s.status || 'Not Marked'}</span>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="grid two">
        <div className="card">
          <h3>Defaulters — below 75%{scope.subject ? ` in ${scope.subject}` : ''}</h3>
          <button className="btn small ghost" onClick={exportDefaulters}>⬇ CSV</button>
          <table><thead><tr><th>Student</th><th>Present</th><th>%</th><th>Status</th></tr></thead>
            <tbody>{def.map((d) => (
              <tr key={d.student.id}><td>{d.student.name}<br /><span className="muted">{d.student.department} • {d.student.shift}</span></td>
                <td>{d.present}/{d.total}</td><td><b>{d.percentage}%</b></td>
                <td><span className="chip warn">{d.percentage < 50 ? 'Critical' : 'Warning'}</span></td></tr>))}
            </tbody></table>
          {def.length === 0 && <p className="muted">No defaulters in this scope. 🎉</p>}
        </div>
        <div className="card">
          <h3>Absent Today — WhatsApp Alerts</h3>
          {abs.map((a) => (
            <div className="roster-item" key={a.student.id}>
              <div><b>{a.student.name}</b><br /><span className="muted">{a.subject} • {a.student.phone}</span></div>
              <a className="btn small green" target="_blank" rel="noreferrer"
                href={`https://wa.me/${('92' + a.student.phone.replace(/[^0-9]/g, '').replace(/^0/, '')).replace(/^920/, '92')}`}>WhatsApp</a>
            </div>
          ))}
          {abs.length === 0 && <p className="muted">No absents recorded today in this scope.</p>}
        </div>
      </div>
    </div>
  );
}

/* -------------------------------- Leaves ------------------------------- */
export function Leaves({ approverName = '' }) {
  const [leaves, setLeaves] = useState([]);
  const load = () => api.get('/api/leaves').then((r) => setLeaves(r.leaves)).catch(() => {});
  useEffect(load, []);
  async function decide(id, status) {
    await api.post(`/api/leaves/${id}/decision`, { status, decidedBy: approverName });
    load();
  }
  return (
    <div className="card">
      <h3>Leave Applications</h3>
      {leaves.map((l) => (
        <div className="leave-app" key={l.id}>
          <div className="la-head">
            <div className="t1">GOVT. POSTGRADUATE COLLEGE — SAMANABAD, FAISALABAD</div>
            <div className="t2">LEAVE APPLICATION</div>
          </div>
          <table>
            <tbody>
              <tr><td className="k">Applicant Name</td><td><b>{l.studentName}</b></td></tr>
              <tr><td className="k">Roll / ID</td><td>College Roll No: {l.collegeRoll} • GC Roll No: {l.gcRoll || '—'}</td></tr>
              <tr><td className="k">Department</td><td>{l.department || '—'}</td></tr>
              <tr><td className="k">Session / Shift</td><td>{l.session || '—'} • {l.shift || '—'}</td></tr>
              <tr><td className="k">Leave Type</td><td>{l.leaveType || 'Other'}</td></tr>
              <tr><td className="k">Leave Period</td><td>{l.fromDate} to {l.toDate} — <b>{l.totalDays || 1} day{(l.totalDays || 1) > 1 ? 's' : ''}</b></td></tr>
              <tr><td className="k">Contact (during leave)</td><td>{l.contact || '—'}</td></tr>
              <tr><td className="k">Date of Application</td><td>{l.appliedOn}</td></tr>
            </tbody>
          </table>
          <div className="la-reason"><b>Reason:</b> {l.reason}</div>
          <div className="la-foot">
            <span>
              <b>Status:</b>{' '}
              <span className={`chip ${l.status === 'Approved' ? 'present' : l.status === 'Rejected' ? 'absent' : 'leave'}`}>{l.status}</span>
              {l.decidedBy && <span className="muted"> — by {l.decidedBy}</span>}
            </span>
            {l.status === 'Pending' && (
              <span>
                <button className="btn small green" onClick={() => decide(l.id, 'Approved')}>Approve</button>{' '}
                <button className="btn small red" onClick={() => decide(l.id, 'Rejected')}>Reject</button>
              </span>
            )}
          </div>
        </div>
      ))}
      {leaves.length === 0 && <p className="muted">No leave applications.</p>}
    </div>
  );
}

/* ------------------------------- Portal -------------------------------- */
export default function TeacherPortal({ teacher, data, refresh }) {
  const [tab, setTab] = useState('dashboard');
  const tabs = [
    ['dashboard', 'Dashboard'], ['register', 'Register'], ['cards', 'QR Cards'],
    ['scanner', 'Scanner'], ['reports', 'Reports'], ['leaves', 'Leaves'],
  ];
  return (
    <div>
      <div className="tabs no-print">
        {tabs.map(([k, lbl]) => <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{lbl}</button>)}
      </div>
      {tab === 'dashboard' && <Dashboard data={data} />}
      {tab === 'register' && <Register data={data} refresh={refresh} />}
      {tab === 'cards' && <QrCards data={data} />}
      {tab === 'scanner' && <Scanner data={data} teacher={teacher} />}
      {tab === 'reports' && <Reports data={data} />}
      {tab === 'leaves' && <Leaves approverName={teacher.name} />}
    </div>
  );
}
