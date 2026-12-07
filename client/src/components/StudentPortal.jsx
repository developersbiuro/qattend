import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import QrCard from './QrCard.jsx';

function Calendar({ history }) {
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const byDate = useMemo(() => {
    const map = {};
    history.forEach((l) => {
      if (!map[l.date]) map[l.date] = [];
      map[l.date].push(l.status);
    });
    return map;
  }, [history]);

  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < firstDay; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  const cls = (d) => {
    const key = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const st = byDate[key];
    if (!st) return 'day';
    const marked = st.filter((x) => x !== 'Not Marked');
    if (!marked.length) return 'day';
    if (marked.every((x) => x === 'Present')) return 'day present';
    if (marked.every((x) => x === 'Absent')) return 'day absent';
    if (marked.every((x) => x === 'Leave')) return 'day leave';
    return 'day mixed';
  };

  return (
    <div className="card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h3>Attendance Calendar</h3>
        <div>
          <button className="btn small ghost" onClick={() => setCursor(new Date(year, month - 1, 1))}>‹</button>{' '}
          <b>{cursor.toLocaleString('en', { month: 'long' })} {year}</b>{' '}
          <button className="btn small ghost" onClick={() => setCursor(new Date(year, month + 1, 1))}>›</button>
        </div>
      </div>
      <div className="cal">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => <div key={d} className="dow">{d}</div>)}
        {cells.map((d, i) => d === null
          ? <div key={i} className="day empty" />
          : <div key={i} className={cls(d)}><span className="n">{d}</span></div>)}
      </div>
      <p className="muted" style={{ marginTop: 8 }}>Green = all lectures present • Red = absent • Yellow = leave • Orange = mixed day</p>
    </div>
  );
}

export default function StudentPortal({ student }) {
  const [sum, setSum] = useState(null);
  const [leave, setLeave] = useState({ fromDate: '', toDate: '', reason: '', leaveType: 'Casual Leave', contact: student.phone || '' });
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const load = () => api.get(`/api/student/${student.id}/summary`).then(setSum).catch(() => {});
  useEffect(load, [student.id]);
  if (!sum) return <div className="card">Loading…</div>;

  const byDate = {};
  sum.history.forEach((l) => {
    if (!byDate[l.date]) byDate[l.date] = [];
    byDate[l.date].push(l);
  });
  const dates = Object.keys(byDate).sort().reverse();

  async function applyLeave(e) {
    e.preventDefault();
    setMsg(''); setErr('');
    try {
      await api.post('/api/leaves', { studentId: student.id, ...leave });
      setMsg('Leave application submitted — your teacher will review it.');
      setLeave({ fromDate: '', toDate: '', reason: '', leaveType: 'Casual Leave', contact: student.phone || '' });
      load();
    } catch (ex) { setErr(ex.message); }
  }

  return (
    <div>
      <div className="grid two">
        <div>
          <h3>My QR ID Card</h3>
          <div className="print-area">
            <QrCard student={sum.student} />
          </div>
          <button className="btn amber no-print" style={{ marginTop: 10 }} onClick={() => window.print()}>🖨 Print My ID Card</button>
          <p className="muted" style={{ marginTop: 8 }}>Show this card to your teacher — scanning it marks your attendance for that lecture. You can also print it and keep the paper copy in your pocket.</p>
        </div>
        <div>
          <div className="grid stats">
            <div className="stat"><div className="num">{sum.overall.percentage}%</div><div className="lbl">My Attendance</div></div>
            <div className="stat"><div className="num">{sum.overall.present}</div><div className="lbl">Present Lectures</div></div>
            <div className="stat"><div className="num">{sum.overall.total}</div><div className="lbl">Total Lectures</div></div>
          </div>
          <div className="card" style={{ marginTop: 14 }}>
            <h3>Subject-wise Attendance</h3>
            <table><thead><tr><th>Subject</th><th>Present</th><th>%</th></tr></thead>
              <tbody>{sum.subjects.map((s) => (
                <tr key={s.name}><td>{s.name}</td><td>{s.present}/{s.total}</td>
                  <td><span className={`chip ${s.percentage < 75 ? 'warn' : 'present'}`}>{s.percentage}%</span></td></tr>))}
              </tbody></table>
          </div>
          <div className="card">
            <h3>Today's Lectures</h3>
            {sum.todayLectures.length === 0 && <p className="muted">No lectures recorded today for your class.</p>}
            {sum.todayLectures.map((l) => (
              <div className="roster-item" key={l.id}>
                <div><b>{l.subject}</b><br /><span className="muted">{l.teacherName}</span></div>
                <span className={`chip ${l.status === 'Not Marked' ? 'none' : l.status.toLowerCase()}`}>{l.status}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <Calendar history={sum.history} />

      <div className="grid two">
        <div className="card">
          <h3>History (lecture-by-lecture)</h3>
          {dates.map((d) => (
            <div key={d} style={{ marginBottom: 10 }}>
              <b>{d}</b>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                {byDate[d].map((l) => (
                  <span key={l.id} className={`chip ${l.status === 'Not Marked' ? 'none' : l.status.toLowerCase()}`}>{l.subject}: {l.status}</span>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div>
          <div className="card">
            <h3>Leave Application</h3>
            <p className="muted" style={{ marginBottom: 8 }}>
              <b>{sum.student.name}</b> • College Roll {sum.student.collegeRoll} • GC Roll {sum.student.gcRoll}<br />
              {sum.student.department} • Session {sum.student.session} • {sum.student.shift} Shift
            </p>
            {msg && <div className="success">{msg}</div>}
            {err && <div className="error">{err}</div>}
            <form onSubmit={applyLeave}>
              <label>Leave Type</label>
              <select value={leave.leaveType} onChange={(e) => setLeave({ ...leave, leaveType: e.target.value })} required>
                {['Sick Leave', 'Casual Leave', 'Emergency Leave', 'Other'].map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
              <div className="row">
                <div><label>From Date</label><input type="date" value={leave.fromDate} onChange={(e) => setLeave({ ...leave, fromDate: e.target.value })} required /></div>
                <div><label>To Date</label><input type="date" value={leave.toDate} onChange={(e) => setLeave({ ...leave, toDate: e.target.value })} required /></div>
                <div><label>Total Days</label>
                  <input value={leave.fromDate && leave.toDate ? Math.max(0, Math.round((new Date(leave.toDate) - new Date(leave.fromDate)) / 86400000) + 1) : ''} placeholder="Auto" readOnly />
                </div>
              </div>
              <label>Reason for Leave</label>
              <textarea value={leave.reason} onChange={(e) => setLeave({ ...leave, reason: e.target.value })} rows={3} style={{ width: '100%' }} required />
              <label>Contact Number (during leave)</label>
              <input value={leave.contact} onChange={(e) => setLeave({ ...leave, contact: e.target.value })} required />
              <p className="muted" style={{ marginTop: 6 }}>Date of Application: {new Date().toISOString().slice(0, 10)}</p>
              <button className="btn amber" style={{ marginTop: 6 }}>Submit Application</button>
            </form>
          </div>
          <div className="card">
            <h3>My Leave Applications</h3>
            {sum.leaves.map((l) => (
              <div className="roster-item" key={l.id}>
                <div><b>{l.leaveType || 'Leave'}</b> — {l.fromDate} → {l.toDate} ({l.totalDays || 1} day{(l.totalDays || 1) > 1 ? 's' : ''})<br />
                  <span className="muted">{l.reason}{l.decidedBy ? ` • Decided by: ${l.decidedBy}` : ''}</span></div>
                <span className={`chip ${l.status === 'Approved' ? 'present' : l.status === 'Rejected' ? 'absent' : 'leave'}`}>{l.status}</span>
              </div>
            ))}
            {sum.leaves.length === 0 && <p className="muted">No applications yet.</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
