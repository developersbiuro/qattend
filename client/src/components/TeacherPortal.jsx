import React, { useEffect, useMemo, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { api, DEPARTMENTS, SESSIONS, SHIFTS, PROGRAMS, DEFAULT_PROGRAM, SEMESTER_VALUES, academicLists } from '../api.js';
import QrCard from './QrCard.jsx';
import LeaveLetter from './LeaveLetter.jsx';
import ReportsCenter from './ReportsCenter.jsx';
import {
  I, HeroRow, StatCard, AttendanceChart, QuickActions, TodayLectures, RecentActivity,
  fetchDailySeries, weekDates, monthDates, todayLocal, lectureProgress, relDay,
} from './Dashboard.jsx';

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
  const deptOptions = useMemo(() => [...new Set([...academicLists(data).departments, ...data.students.map((s) => s.department), ...data.teachers.map((t) => t.department)])], [data]);
  const sessionOptions = useMemo(() => [...new Set([...academicLists(data).sessions, ...data.students.map((s) => s.session)])], [data]);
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
/* Mockup-style home for staff: personalised hero + live clock, real-data
   stat cards, daily present-% chart, quick actions, today's lectures and
   a recent-activity feed. The previous scope-filter overview (department /
   subject tables) is kept below as the "College Overview" section.
   Admin passes teacher=null (whole college); a teacher sees his own day. */
export function Dashboard({ data, teacher = null, goTo }) {
  const isAdmin = !teacher;
  const [scope, setScope] = useState({ department: '', session: '', shift: '', subject: '' });
  const [ov, setOv] = useState(null);
  const [ovAll, setOvAll] = useState(null);
  const [absentToday, setAbsentToday] = useState(0);
  const [todayLecs, setTodayLecs] = useState([]);
  const [series, setSeries] = useState([]);
  const [range, setRange] = useState('week');
  const [activity, setActivity] = useState([]);

  useEffect(() => {
    const q = new URLSearchParams(scope).toString();
    api.get(`/api/overview?${q}`).then(setOv).catch(() => setOv(null));
  }, [scope.department, scope.session, scope.shift, scope.subject]);

  useEffect(() => {
    api.get('/api/overview').then(setOvAll).catch(() => {});
    api.get('/api/reports/absent-today').then((r) => setAbsentToday((r.absent || []).length)).catch(() => {});
    api.get(`/api/reports/register?date=${todayLocal()}`).then((r) => {
      let lectures = r.lectures || [];
      if (teacher) lectures = lectures.filter((l) => l.teacherId === teacher.teacherId);
      setTodayLecs(lectures);
    }).catch(() => {});
  }, [teacher, data]);

  useEffect(() => {
    fetchDailySeries(range === 'week' ? weekDates() : monthDates(), teacher ? teacher.teacherId : null)
      .then(setSeries).catch(() => setSeries([]));
  }, [range, teacher, data]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const items = [];
      try {
        const r = await api.get('/api/leaves');
        (r.leaves || []).slice()
          .sort((a, b) => String(b.signedAt || b.appliedOn || '').localeCompare(String(a.signedAt || a.appliedOn || '')))
          .slice(0, 4)
          .forEach((l) => items.push({
            id: `lv-${l.id}`,
            color: l.status === 'Pending' ? 'gold' : l.status === 'Approved' ? 'green' : 'red',
            icon: I.send(16),
            text: `${l.studentName} — leave ${String(l.status).toLowerCase()}`,
            sub: `${relDay(l.signedAt || (l.appliedOn ? `${l.appliedOn}T09:00:00` : ''))} • ${l.leaveType} • ${l.reason}`,
            ts: new Date(l.signedAt || l.appliedOn || 0).getTime() || 0,
          }));
      } catch { /* leaves feed is optional */ }
      if (isAdmin) {
        const label = {
          'attendance-correction': 'Attendance corrected',
          'card-reissue': 'Card reissued',
          'student-deactivate': 'Student deactivated',
          'student-reactivate': 'Student reactivated',
          'leave-decision': 'Leave decided',
          'leave-conversion': 'Absent converted to Leave',
          'mark-all-absent': 'Lecture closed (mark all absent)',
        };
        try {
          const r = await api.get('/api/audit');
          (r.audit || []).slice(0, 3).forEach((a) => items.push({
            id: `au-${a.id}`, color: 'navy', icon: I.info(16),
            text: `${label[a.type] || a.type}${a.studentName ? ` — ${a.studentName}` : ''}`,
            sub: `${relDay(a.at)}${a.actorName ? ` • by ${a.actorName}` : ''}`,
            ts: new Date(a.at).getTime() || 0,
          }));
        } catch { /* audit feed is admin-only and optional */ }
      }
      todayLecs.forEach((l) => {
        const p = lectureProgress(l);
        if (p.marked > 0) items.push({
          id: `lec-${l.id}`, color: p.status === 'Completed' ? 'teal' : 'navy', icon: I.checkCircle(16),
          text: `${l.subject} — ${p.present}/${p.total} present`,
          sub: `Today • ${l.teacherName || ''} • ${p.status}`,
          ts: 0,
        });
      });
      items.sort((a, b) => b.ts - a.ts);
      if (!cancelled) setActivity(items.slice(0, 6));
    })();
    return () => { cancelled = true; };
  }, [todayLecs, isAdmin]);

  const lectureRows = todayLecs.map((l) => ({ ...l, ...lectureProgress(l) }));
  const classStudents = new Set();
  let presentToday = 0;
  todayLecs.forEach((l) => (l.roster || []).forEach((s) => {
    classStudents.add(s.id);
    if (s.status === 'Present' || s.status === 'Late') presentToday++;
  }));
  const seriesPresent = series.reduce((a, d) => a + d.present, 0);
  const seriesMarked = series.reduce((a, d) => a + d.marked, 0);
  const myRate = seriesMarked ? `${Math.round((seriesPresent / seriesMarked) * 1000) / 10}%` : '–';

  const quick = [
    { label: 'Scan Student Card', icon: I.qr(26), onClick: () => goTo && goTo('scanner') },
    { label: 'Add Student', icon: I.userPlus(26), onClick: () => goTo && goTo('register', isAdmin ? { kind: 'student' } : null) },
    { label: 'Create Report', icon: I.chart(26), onClick: () => goTo && goTo('reports') },
    { label: 'Leave Requests', icon: I.calendar(26), onClick: () => goTo && goTo('leaves') },
  ];

  return (
    <div>
      <HeroRow
        heading={isAdmin ? <>Welcome to <span>RollSync</span></> : <>Welcome back, <span>{teacher.name}</span></>}
        showReports goTo={goTo}
      />
      <div className="stat-row">
        {isAdmin ? (
          <>
            <StatCard color="navy" icon={I.users(26)} label="Total Students" value={ovAll ? ovAll.counts.students : '–'} />
            <StatCard color="green" icon={I.cap(26)} label="Total Teachers" value={ovAll ? ovAll.counts.teachers : '–'} />
            <StatCard color="red" icon={I.xCircle(26)} label="Absent Today" value={absentToday} />
            <StatCard color="gold" icon={I.checkCircle(26)} label="Attendance Rate" value={ovAll ? `${ovAll.overall.percentage}%` : '–'} />
          </>
        ) : (
          <>
            <StatCard color="navy" icon={I.clock(26)} label="My Lectures Today" value={todayLecs.length} />
            <StatCard color="green" icon={I.users(26)} label="Students in My Classes" value={classStudents.size} />
            <StatCard color="teal" icon={I.checkCircle(26)} label="Present Today" value={presentToday} />
            <StatCard color="gold" icon={I.chart(26)} label={`My Attendance Rate (${range === 'week' ? 'This Week' : 'This Month'})`} value={myRate} />
          </>
        )}
      </div>
      <div className="dash-mid">
        <AttendanceChart
          series={series}
          tabs={[{ key: 'week', label: 'This Week' }, { key: 'month', label: 'This Month' }]}
          activeTab={range}
          onTabChange={setRange}
          emptyText="No marked attendance in this range yet — the chart fills in as lectures are marked."
        />
        <QuickActions items={quick} />
      </div>
      <div className="dash-low">
        <TodayLectures lectures={lectureRows} onViewAll={() => goTo && goTo('lectures')} />
        <RecentActivity items={activity} onViewAll={() => goTo && goTo(isAdmin ? 'settings' : 'leaves')} />
      </div>

      <div className="card">
        <h3>College Overview</h3>
        <ScopeFilters data={data} scope={scope} setScope={setScope} includeSubject allowAll />
      </div>
      {!ov ? <div className="card">Loading…</div> : (
        <>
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
              <div className="tbl-wrap">
              <table><thead><tr><th>Department</th><th>Lectures</th><th>Present</th><th>%</th></tr></thead>
                <tbody>{ov.byDepartment.map((d) => <tr key={d.name}><td>{d.name}</td><td>{d.lectures}</td><td>{d.present}/{d.total}</td><td><b>{d.percentage}%</b></td></tr>)}</tbody></table>
              </div>
            </div>
            <div className="card">
              <h3>Subject-wise Attendance</h3>
              <div className="tbl-wrap">
              <table><thead><tr><th>Subject</th><th>Lectures</th><th>Present</th><th>%</th></tr></thead>
                <tbody>{ov.bySubject.map((d) => <tr key={d.name}><td>{d.name}</td><td>{d.lectures}</td><td>{d.present}/{d.total}</td><td><b>{d.percentage}%</b></td></tr>)}</tbody></table>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/* ------------------------------ Lectures ------------------------------ */
/* Read-only lecture list for one date (from the real register data).
   Teachers see only their own lectures; the Super Admin sees all. */
export function LecturesView({ teacher = null }) {
  const [date, setDate] = useState(todayLocal());
  const [lectures, setLectures] = useState(null);
  useEffect(() => {
    setLectures(null);
    api.get(`/api/reports/register?date=${date}`).then((r) => {
      let ls = r.lectures || [];
      if (teacher) ls = ls.filter((l) => l.teacherId === teacher.teacherId);
      setLectures(ls);
    }).catch(() => setLectures([]));
  }, [date, teacher]);
  const rows = (lectures || []).map((l) => ({ ...l, ...lectureProgress(l) }));
  return (
    <div>
      <div className="card" style={{ marginBottom: 16 }}>
        <h3>{teacher ? 'My Lectures' : 'Lectures'}</h3>
        <div className="row">
          <div style={{ maxWidth: 220 }}>
            <label>Date</label>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
        </div>
        <p className="muted" style={{ marginTop: 8 }}>
          A lecture appears here once its class roster has been opened for marking.
          Status follows marking progress: Upcoming (nothing marked), Ongoing (partly marked), Completed (whole class marked).
        </p>
      </div>
      {lectures === null
        ? <div className="card">Loading…</div>
        : <TodayLectures lectures={rows} title={`Lectures — ${date}`} />}
    </div>
  );
}

/* ---------------------------- CSV import ------------------------------- */
/* Minimal CSV parser (handles quoted fields and commas inside quotes). */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let inQ = false;
  const push = () => { row.push(cell); cell = ''; };
  const endRow = () => { push(); rows.push(row); row = []; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else inQ = false; }
      else cell += c;
    } else if (c === '"') inQ = true;
    else if (c === ',') push();
    else if (c === '\n') endRow();
    else if (c !== '\r') cell += c;
  }
  if (cell !== '' || row.length) endRow();
  return rows.filter((r) => r.some((c) => String(c).trim() !== ''));
}

const CSV_FIELDS = ['name', 'collegeRoll', 'gcRoll', 'phone', 'department', 'session', 'shift'];
const CSV_OPTIONAL = ['program', 'semester']; // optional columns — program defaults to BS-IT, semester to 7th

/* Bulk import with PREVIEW: rows are parsed and validated on screen first —
   duplicates (against the system and inside the file) and incomplete rows
   are flagged with row-level errors. Nothing is saved until the user
   confirms, and only the valid rows are sent. */
export function CsvImport({ data, refresh, onDone }) {
  const [preview, setPreview] = useState(null); // [{ values, ok, error }]
  const [result, setResult] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  function onFile(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setErr(''); setResult(null);
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const rows = parseCsv(String(reader.result || ''));
        if (rows.length < 2) { setErr('That CSV has no data rows. The first row must be the header: name, collegeRoll, gcRoll, phone, department, session, shift (program and semester are optional)'); return; }
        const header = rows[0].map((h) => String(h).toLowerCase().replace(/[^a-z]/g, ''));
        const colFor = (f) => header.findIndex((h) => h === f.toLowerCase() || h.includes(f.toLowerCase()));
        const idx = {};
        CSV_FIELDS.forEach((f) => { idx[f] = colFor(f); });
        CSV_OPTIONAL.forEach((f) => { idx[f] = colFor(f); });
        if (idx.name < 0 || idx.collegeRoll < 0) { setErr('Could not find the "name" and "collegeRoll" columns in that CSV header.'); return; }
        const existing = new Set(data.students.map((s) => s.collegeRoll));
        const seenInFile = new Set();
        const parsed = rows.slice(1).map((r, i) => {
          const values = {};
          CSV_FIELDS.forEach((f) => { values[f] = idx[f] >= 0 ? String(r[idx[f]] ?? '').trim() : ''; });
          CSV_OPTIONAL.forEach((f) => {
            const raw = idx[f] >= 0 ? String(r[idx[f]] ?? '').trim() : '';
            values[f] = f === 'program' ? raw || DEFAULT_PROGRAM : (SEMESTER_VALUES.includes(raw) ? raw : '7th');
          });
          const missing = CSV_FIELDS.filter((f) => !values[f]);
          let error = '';
          if (missing.length) error = `Missing: ${missing.join(', ')}`;
          else if (existing.has(values.collegeRoll)) error = `College Roll ${values.collegeRoll} is already registered`;
          else if (seenInFile.has(values.collegeRoll)) error = `College Roll ${values.collegeRoll} is repeated in this file`;
          if (!error) seenInFile.add(values.collegeRoll);
          return { row: i + 2, values, ok: !error, error };
        });
        setPreview(parsed);
      } catch { setErr('Could not read that file — please choose a valid .csv file.'); }
    };
    reader.readAsText(file);
  }

  async function confirmImport() {
    const good = (preview || []).filter((p) => p.ok);
    if (!good.length) return;
    setBusy(true); setErr('');
    try {
      const r = await api.post('/api/students/bulk', { students: good.map((p) => p.values) });
      setResult(r);
      setPreview(null);
      refresh();
      if (onDone) onDone(`CSV import finished — ${r.imported} student(s) imported, ${r.skipped} skipped.`);
    } catch (ex) { setErr(ex.message); }
    finally { setBusy(false); }
  }

  const readyCount = (preview || []).filter((p) => p.ok).length;
  const badCount = (preview || []).length - readyCount;

  return (
    <div style={{ marginTop: 22, borderTop: '1px solid var(--border)', paddingTop: 14 }}>
      <h3>Import Students from CSV</h3>
      <p className="muted">CSV columns: <b>name, collegeRoll, gcRoll, phone, department, session, shift</b> (first row = header). Optional <b>program</b> (e.g. BS-IT, ADP-CS — defaults to {DEFAULT_PROGRAM}) and <b>semester</b> (1st–8th — defaults to 7th) columns are also accepted. You will see a preview with duplicate and invalid rows flagged before anything is saved.</p>
      {err && <div className="error">{err}</div>}
      <label className="btn ghost" style={{ textAlign: 'center', margin: 0, display: 'inline-block' }}>
        📄 Choose CSV file<input type="file" accept=".csv,text/csv" style={{ display: 'none' }} onChange={onFile} />
      </label>
      {result && (
        <div className="success" style={{ marginTop: 10 }}>
          Import complete: <b>{result.imported}</b> imported, <b>{result.skipped}</b> skipped.
          {result.results.filter((x) => !x.ok).map((x) => <div key={x.row}>Row {x.row}: {x.error}</div>)}
        </div>
      )}
      {preview && (
        <div style={{ marginTop: 12 }}>
          <p><b>{readyCount}</b> row(s) ready to import, <b>{badCount}</b> row(s) with errors (these will be skipped).</p>
          <div style={{ maxHeight: 320, overflow: 'auto' }}>
            <table><thead><tr><th>Row</th><th>Name</th><th>College Roll</th><th>GC Roll</th><th>Department</th><th>Program</th><th>Semester</th><th>Session</th><th>Shift</th><th>Status</th></tr></thead>
              <tbody>{preview.map((p) => (
                <tr key={p.row} style={p.ok ? {} : { background: '#fef2f2' }}>
                  <td>{p.row}</td><td>{p.values.name}</td><td>{p.values.collegeRoll}</td><td>{p.values.gcRoll}</td>
                  <td>{p.values.department}</td><td>{p.values.program}</td><td>{p.values.semester}</td><td>{p.values.session}</td><td>{p.values.shift}</td>
                  <td>{p.ok ? <span className="chip present">Ready</span> : <span className="chip absent">{p.error}</span>}</td>
                </tr>))}
              </tbody></table>
          </div>
          <div className="row" style={{ marginTop: 10 }}>
            <button type="button" className="btn amber" disabled={busy || readyCount === 0} onClick={confirmImport}>
              {busy ? 'Importing…' : `✔ Confirm Import — ${readyCount} student(s)`}
            </button>
            <button type="button" className="btn ghost" onClick={() => setPreview(null)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}

/* --------------------------- Student edit ---------------------------- */
/* Phase 3 (GAP-011): Super Admin edits a student's record. Every field
   is validated by the server (College Roll conflicts answer 409) and
   academic-field changes are audit-logged old → new. The form makes
   the same promise the server keeps: past attendance never changes. */
function StudentEditForm({ student, data, onClose, onSaved }) {
  const [form, setForm] = useState({
    name: student.name || '', collegeRoll: student.collegeRoll || '', gcRoll: student.gcRoll || '',
    phone: student.phone || '', department: student.department || '', program: student.program || DEFAULT_PROGRAM,
    semester: student.semester || '7th', session: student.session || '', shift: student.shift || '',
    active: student.active !== false,
  });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const lists = academicLists(data);
  const deptOptions = [...new Set([...lists.departments, student.department].filter(Boolean))];
  const programOptions = [...new Set([...lists.programmes, student.program].filter(Boolean))];
  const sessionOptions = [...new Set([...lists.sessions, student.session].filter(Boolean))];
  const semesterOptions = [...new Set([...lists.semesters, student.semester].filter(Boolean))];
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  async function save(e) {
    e.preventDefault();
    setErr(''); setBusy(true);
    try {
      const r = await api.put(`/api/students/${student.id}`, form);
      onSaved(r.student, r.changed);
    } catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  }

  return (
    <div style={{ background: 'var(--panel2, #f6f8fb)', border: '1px solid var(--line, #dde3ec)', borderRadius: 10, padding: 12, margin: '12px 0' }}>
      <b>Edit Student — {student.name} ({student.collegeRoll})</b>
      <p className="muted" style={{ margin: '2px 0 8px' }}>Saved to the student's record and written to the audit log (old → new). Attendance history is never changed by an edit — if the student's class changes, his past lectures stay as they were recorded.</p>
      {err && <div className="error">{err}</div>}
      <form onSubmit={save}>
        <div className="row">
          <div><label>Full Name</label><input value={form.name} onChange={(e) => set('name', e.target.value)} required /></div>
          <div><label>College Roll No</label><input value={form.collegeRoll} onChange={(e) => set('collegeRoll', e.target.value)} required /></div>
          <div><label>GC Roll No</label><input value={form.gcRoll} onChange={(e) => set('gcRoll', e.target.value)} required /></div>
          <div><label>Phone Number</label><input value={form.phone} onChange={(e) => set('phone', e.target.value)} required /></div>
        </div>
        <div className="row">
          <ListDropdown label="Department" value={form.department} onChange={(v) => set('department', v)} options={deptOptions} />
          <ListDropdown label="Program" value={form.program} onChange={(v) => set('program', v)} options={programOptions} />
          <div>
            <label>Semester</label>
            <select value={form.semester} onChange={(e) => set('semester', e.target.value)} required>
              {semesterOptions.map((x) => <option key={x} value={x}>{x} Semester</option>)}
            </select>
          </div>
          <ListDropdown label="Session" value={form.session} onChange={(v) => set('session', v)} options={sessionOptions} />
          <div>
            <label>Shift</label>
            <select value={form.shift} onChange={(e) => set('shift', e.target.value)} required>
              <option value="">Select…</option>
              {SHIFTS.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          </div>
          <div>
            <label>Status</label>
            <select value={form.active ? 'active' : 'inactive'} onChange={(e) => set('active', e.target.value === 'active')}>
              <option value="active">Active</option>
              <option value="inactive">Inactive (deactivated)</option>
            </select>
          </div>
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          <button className="btn amber" disabled={busy}>{busy ? 'Saving…' : 'Save Changes'}</button>
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </div>
  );
}

/* ------------------------------ Register ------------------------------- */
export function Register({ data, refresh, role = 'teacher', preset = null, teacher = null }) {
  const [kind, setKind] = useState('student');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [filter, setFilter] = useState('');
  const [form, setForm] = useState({ name: '', collegeRoll: '', gcRoll: '', phone: '', department: '', program: DEFAULT_PROGRAM, semester: '7th', session: '', shift: '', teacherId: '', password: '' });
  /* Phase 3: the student being edited (Super Admin) and the extra
     managed-record fields of the subject form (GAP-016). */
  const [editing, setEditing] = useState(null);
  const [subExtra, setSubExtra] = useState({ code: '', programme: '', semester: '', session: '' });

  /* Shell navigation presets: the sidebar's Students/Subjects items and the
     topbar search land here with a form kind and/or a student-list filter. */
  useEffect(() => {
    if (!preset) return;
    if (preset.kind) setKind(preset.kind);
    if (preset.search !== undefined) setFilter(preset.search || '');
  }, [preset]);

  const shownStudents = data.students.filter((s) => {
    const q = filter.trim().toLowerCase();
    if (!q) return true;
    return [s.name, s.collegeRoll, s.gcRoll, s.phone, s.department, s.program, s.session]
      .some((v) => String(v || '').toLowerCase().includes(q));
  });
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const deptOptions = useMemo(() => [...new Set([...academicLists(data).departments, ...data.students.map((s) => s.department), ...data.teachers.map((t) => t.department), ...data.subjects.map((s) => s.department)])], [data]);
  const programOptions = useMemo(() => [...new Set([...academicLists(data).programmes, ...data.students.map((s) => s.program).filter(Boolean)])], [data]);
  const sessionOptions = useMemo(() => [...new Set([...academicLists(data).sessions, ...data.students.map((s) => s.session)])], [data]);
  const semesterOptions = useMemo(() => [...new Set([...academicLists(data).semesters, ...data.students.map((s) => s.semester).filter(Boolean)])], [data]);
  const isAdmin = role === 'admin';
  /* Phase 2 permission toggles (set by the Super Admin): a teacher
     without the register/import permission does not get the forms —
     the server refuses the calls too; this just avoids a dead form. */
  const canRegister = isAdmin || !teacher || !teacher.permissions || teacher.permissions.canRegisterStudents !== false;
  const canImport = isAdmin || !teacher || !teacher.permissions || teacher.permissions.canImportStudents !== false;

  /* Super Admin only: deactivate keeps the student's record and history but
     blocks all marking; reactivate restores him fully. Teachers cannot
     remove or deactivate students at all (server enforces this too). */
  async function setStudentActive(s, active) {
    const verb = active ? 'Reactivate' : 'Deactivate';
    if (!window.confirm(`${verb} student "${s.name}" (College Roll ${s.collegeRoll})?\n\n${active
      ? 'He will be able to be marked again and his QR card will work.'
      : 'His record, QR card and full attendance history are KEPT, but he cannot be marked and his card will not scan until reactivated.'}`)) return;
    setMsg(''); setErr('');
    try {
      await api.post(`/api/students/${s.id}/${active ? 'reactivate' : 'deactivate'}`, {});
      setMsg(`Student "${s.name}" ${active ? 'reactivated' : 'deactivated'}.`);
      refresh();
    } catch (ex) { setErr(ex.message); }
  }

  async function submit(e) {
    e.preventDefault();
    setMsg(''); setErr('');
    try {
      if (kind === 'student') { await api.post('/api/students', form); setMsg(`Student "${form.name}" registered — QR ID card is ready in the QR Cards tab. The student activates his account on the login page (College Roll + GC Roll) and sets his own password.`); }
      if (kind === 'teacher') { await api.post('/api/teachers', form); setMsg(`Teacher "${form.name}" registered with ID ${form.teacherId}.`); }
      if (kind === 'subject') { await api.post('/api/subjects', { name: form.name, department: form.department, code: subExtra.code, programme: subExtra.programme, semester: subExtra.semester, session: subExtra.session }); setMsg(`Subject "${form.name}" added.`); setSubExtra({ code: '', programme: '', semester: '', session: '' }); }
      setForm({ name: '', collegeRoll: '', gcRoll: '', phone: '', department: '', program: DEFAULT_PROGRAM, semester: '7th', session: '', shift: '', teacherId: '', password: '' });
      refresh();
    } catch (ex) { setErr(ex.message); }
  }

  return (
    <div className="card">
      <h3>Register</h3>
      <div className="tabs">
        {/* Teacher accounts are created by the Super Admin only (server-enforced too). */}
        {(isAdmin ? ['student', 'teacher', 'subject'] : ['student', 'subject']).map((k) => (
          <button key={k} className={kind === k ? 'active' : ''} onClick={() => setKind(k)}>{k[0].toUpperCase() + k.slice(1)}</button>
        ))}
      </div>
      {msg && <div className="success">{msg}</div>}
      {err && <div className="error">{err}</div>}
      {kind === 'student' && !canRegister ? (
        <p className="muted" style={{ margin: '10px 0' }}>Student registration is switched off for your account by the Super Admin. You can still view the registered students below — ask the Super Admin if you need to register a student.</p>
      ) : (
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
          {kind === 'student' && <ListDropdown label="Program" value={form.program} onChange={(v) => set('program', v)} options={programOptions} />}
          {kind === 'student' && (
            <div>
              <label>Semester</label>
              <select value={form.semester} onChange={(e) => set('semester', e.target.value)} required>
                {semesterOptions.map((s) => <option key={s} value={s}>{s} Semester</option>)}
              </select>
            </div>
          )}
          {kind === 'student' && <ListDropdown label="Session" value={form.session} onChange={(v) => set('session', v)} options={sessionOptions} />}
          {kind === 'subject' && (
            <>
              <div><label>Subject Code (optional)</label><input value={subExtra.code} onChange={(e) => setSubExtra((x) => ({ ...x, code: e.target.value }))} placeholder="e.g. IT-301" /></div>
              <ListDropdown label="Programme (optional)" value={subExtra.programme} onChange={(v) => setSubExtra((x) => ({ ...x, programme: v }))} options={programOptions} />
              <div>
                <label>Semester (optional)</label>
                <select value={subExtra.semester} onChange={(e) => setSubExtra((x) => ({ ...x, semester: e.target.value }))}>
                  <option value="">—</option>
                  {semesterOptions.map((x) => <option key={x} value={x}>{x} Semester</option>)}
                </select>
              </div>
              <ListDropdown label="Session (optional)" value={subExtra.session} onChange={(v) => setSubExtra((x) => ({ ...x, session: v }))} options={sessionOptions} />
            </>
          )}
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
      )}

      {kind === 'student' && (canImport
        ? <CsvImport data={data} refresh={refresh} onDone={(m) => { setMsg(m); setErr(''); }} />
        : <p className="muted" style={{ marginTop: 12 }}>CSV import is switched off for your account by the Super Admin.</p>)}

      {isAdmin && editing && (
        <StudentEditForm
          key={editing.id}
          student={editing}
          data={data}
          onClose={() => setEditing(null)}
          onSaved={(st, changed) => { setEditing(null); setMsg(changed ? `Student "${st.name}" updated — the change is recorded in the audit log.` : 'No changes were made.'); refresh(); }}
        />
      )}
      <h3 style={{ marginTop: 22 }}>Registered Students — {shownStudents.length}</h3>
      {filter.trim() && (
        <div className="filter-note">
          <span className="chip none">Search: “{filter.trim()}” — {shownStudents.length} match{shownStudents.length === 1 ? '' : 'es'}</span>
          <button type="button" className="btn small ghost" onClick={() => setFilter('')}>Clear search</button>
        </div>
      )}
      {isAdmin
        ? <p className="muted">Deactivate a student who has left the college: his record and attendance history are kept, but he can no longer be marked and his QR card stops working. You can reactivate him any time.</p>
        : <p className="muted">Only the Super Admin can deactivate or remove a student. If a student has left the college, please ask the Super Admin — his history is never deleted by teachers.</p>}
      <div className="tbl-wrap">
      <table><thead><tr><th>Student</th><th>College Roll</th><th>GC Roll</th><th>Department</th><th>Program</th><th>Semester</th><th>Session</th><th>Shift</th><th>Status</th>{isAdmin && <th>Action</th>}</tr></thead>
        <tbody>{shownStudents.map((s) => (
          <tr key={s.id} style={s.active === false ? { opacity: 0.65 } : {}}>
            <td><b>{s.name}</b><br /><span className="muted">{s.phone}</span></td>
            <td>{s.collegeRoll}</td><td>{s.gcRoll}</td><td>{s.department}</td><td>{s.program || DEFAULT_PROGRAM}</td><td>{s.semester || '7th'}</td><td>{s.session}</td><td>{s.shift}</td>
            <td>{s.active === false ? <span className="chip absent">Inactive</span> : <span className="chip present">Active</span>}</td>
            {isAdmin && (
              <td><span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button type="button" className="btn small" onClick={() => setEditing(editing && editing.id === s.id ? null : s)}>Edit</button>
                {s.active === false
                  ? <button type="button" className="btn small green" onClick={() => setStudentActive(s, true)}>Reactivate</button>
                  : <button type="button" className="btn small red" onClick={() => setStudentActive(s, false)}>Deactivate</button>}
              </span></td>
            )}
          </tr>))}
        </tbody></table>
      </div>
      {data.students.length === 0 && <p className="muted">No students registered yet.</p>}
      {data.students.length > 0 && shownStudents.length === 0 && <p className="muted">No students match that search.</p>}
    </div>
  );
}

/* ------------------------------ QR Cards ------------------------------- */
export function QrCards({ data, refresh, teacher = null }) {
  /* Phase 2 toggle: card reissue can be switched off per teacher. */
  const canReissue = !teacher || !teacher.permissions || teacher.permissions.canReissueCards !== false;
  const [f, setF] = useState({ department: '', shift: '' });
  const deptOptions = [...new Set([...academicLists(data).departments, ...data.students.map((x) => x.department)])];
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const list = data.students.filter((s) => (!f.department || s.department === f.department) && (!f.shift || s.shift === f.shift));

  /* Reissue = regenerate the same card for a lost/damaged one. The QR still
     carries only the College Roll No.; the reissue is audit-logged. */
  async function reissue(s) {
    if (!window.confirm(`Reissue the QR ID card for "${s.name}" (College Roll ${s.collegeRoll})?\n\nUse this when the student's card is lost or damaged. The new card has the same QR (College Roll No. only) and the reissue is recorded.`)) return;
    setMsg(''); setErr('');
    try {
      const r = await api.post(`/api/students/${s.id}/reissue-card`, {});
      setMsg(`Card reissued for ${s.name} — card version ${r.cardVersion}. The student can print the fresh card from his portal.`);
      if (refresh) refresh();
    } catch (ex) { setErr(ex.message); }
  }

  return (
    <div className="card">
      <h3>QR ID Cards</h3>
      <div className="row no-print">
        <div><label>Department</label>
          <select value={f.department} onChange={(e) => setF({ ...f, department: e.target.value })}>
            <option value="">All</option>{deptOptions.map((d) => <option key={d} value={d}>{d}</option>)}
          </select></div>
        <div><label>Shift</label>
          <select value={f.shift} onChange={(e) => setF({ ...f, shift: e.target.value })}>
            <option value="">All</option>{SHIFTS.map((s) => <option key={s} value={s}>{s}</option>)}
          </select></div>
      </div>
      <p className="muted" style={{ marginTop: 8 }}>Printing is the student's own action — each student prints his own card from the Student Portal. Every QR code contains only the student's College Roll No.</p>
      {msg && <div className="success">{msg}</div>}
      {err && <div className="error">{err}</div>}
      <div className="cards-grid" style={{ marginTop: 14 }}>
        {list.map((s) => (
          <div key={s.id}>
            <QrCard student={s} />
            <div className="no-print" style={{ display: 'flex', gap: 6, marginTop: 6, alignItems: 'center' }}>
              {canReissue && <button type="button" className="btn small ghost" onClick={() => reissue(s)}>↻ Reissue Card</button>}
              {s.active === false && <span className="chip absent">Inactive — will not scan</span>}
              {(s.cardVersion || 1) > 1 && <span className="muted">Card v{s.cardVersion}</span>}
            </div>
          </div>
        ))}
        {list.length === 0 && <p className="muted">No students in this filter.</p>}
      </div>
    </div>
  );
}

/* ------------------------------- Scanner ------------------------------- */
export function Scanner({ data, teacher }) {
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
    // Changing a status that is already marked is a correction: the server
    // requires a reason and writes it to the audit log.
    let reason = '';
    if (student.status && student.status !== st) {
      reason = window.prompt(`Change ${student.name}'s attendance from ${student.status} to ${st}?\n\nA reason is required — it is saved in the audit log for the Super Admin.`, '') || '';
      if (!reason.trim()) { setErr('Correction cancelled — a reason is required to change marked attendance.'); return; }
    }
    try {
      const r = await api.post('/api/attendance/mark', { ...scope, teacherId: teacher.teacherId, date: today(), studentId: student.id, status: st, reason });
      setErr('');
      setStatus(r.alreadyMarked
        ? `ℹ ${r.studentName} — already marked ${st} for this lecture (no change).`
        : `✔ ${r.studentName} — ${st} (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`);
      if (navigator.vibrate) navigator.vibrate(120);
    } catch (ex) { setErr(ex.message); }
    loadRoster();
  }

  /* The QR contains ONLY the College Roll No. The server resolves it:
     unknown roll → rejection, deactivated student → rejection, second
     scan in the same lecture → "Already marked present". */
  async function handleScanText(text) {
    const roll = String(text || '').trim();
    if (!roll) return;
    try {
      const r = await api.post('/api/attendance/scan', { ...scope, teacherId: teacher.teacherId, date: today(), roll });
      setErr('');
      if (r.alreadyMarked) {
        setStatus(`ℹ ${r.studentName} — Already marked present for this lecture.`);
      } else {
        setStatus(`✔ ${r.studentName} — Present (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`);
        if (navigator.vibrate) navigator.vibrate(120);
      }
    } catch (ex) {
      setStatus('');
      setErr(ex.message);
    }
    loadRoster();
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
    const unmarked = roster.filter((s) => !s.status && s.active !== false).length;
    if (unmarked === 0) { setStatus('No unmarked students left in this lecture — nothing to mark absent.'); return; }
    // Closing the lecture this way is a deliberate, bulk action — it always
    // needs an explicit confirmation first. It never touches students who
    // are already marked, and deactivated students are never marked.
    if (!window.confirm(`Mark All Absent — close this lecture?\n\n${unmarked} unmarked student(s) will be marked ABSENT for this lecture (${scope.subject}). Students already marked keep their status.\n\nLater corrections need a reason and are audit-logged.\n\nContinue?`)) return;
    await api.post('/api/attendance/mark-all-absent', { ...scope, teacherId: teacher.teacherId, date: today() });
    setStatus('Lecture closed — all unmarked students marked Absent for this lecture.');
    loadRoster();
  }

  const presentCount = roster.filter((s) => s.status === 'Present').length;
  const lateCount = roster.filter((s) => s.status === 'Late').length;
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
          <h3 style={{ marginTop: 18 }}>Class Roster — {presentCount}/{roster.length} present{lateCount ? ` • ${lateCount} late` : ''}</h3>
          {roster.map((s) => (
            <div className="roster-item" key={s.id} style={s.active === false ? { opacity: 0.6 } : {}}>
              <div><b>{s.name}</b> <span className="muted">({s.collegeRoll})</span></div>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                {s.active === false
                  ? <span className="chip absent">Inactive — cannot be marked</span>
                  : (<>
                    {s.status ? <span className={`chip ${s.status.toLowerCase()}`}>{s.status}</span> : <span className="chip none">Not marked</span>}
                    <button className="btn small green" onClick={() => mark(s, 'Present')}>Present</button>
                    <button className="btn small amber" onClick={() => mark(s, 'Late')}>Late</button>
                    <button className="btn small red" onClick={() => mark(s, 'Absent')}>Absent</button>
                  </>)}
              </div>
            </div>
          ))}
          {roster.length === 0 && <p className="muted">No students registered in this class yet.</p>}
        </>
      )}
    </div>
  );
}

/* -------------------------------- Leaves ------------------------------- */
export function Leaves({ approverName = '' }) {
  const [leaves, setLeaves] = useState([]);
  const load = () => api.get('/api/leaves').then((r) => setLeaves(r.leaves)).catch(() => {});
  useEffect(() => { load(); }, []); // braces: never return the promise (React would treat it as the cleanup and crash on unmount)
  async function decide(id, status) {
    // decidedBy is taken from the session token on the server.
    await api.post(`/api/leaves/${id}/decision`, { status });
    load();
  }
  return (
    <div className="card">
      <h3>Leave Applications</h3>
      {leaves.map((l) => (
        <LeaveLetter
          key={l.id}
          leave={l}
          footerExtra={l.status === 'Pending' ? (
            <span className="no-print">
              <button className="btn small green" onClick={() => decide(l.id, 'Approved')}>Approve</button>{' '}
              <button className="btn small red" onClick={() => decide(l.id, 'Rejected')}>Reject</button>
            </span>
          ) : null}
        />
      ))}
      {leaves.length === 0 && <p className="muted">No leave applications.</p>}
    </div>
  );
}

/* --------------------------- Change Password ---------------------------- */
/* Password field with the same show/hide eye toggle as the login screen. */
function PasswordField({ label, value, onChange, placeholder }) {
  const [show, setShow] = useState(false);
  return (
    <div>
      <label>{label}</label>
      <div className="pw-wrap">
        <input type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder || ''} autoComplete="off" />
        <button type="button" className="pw-toggle" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'} title={show ? 'Hide password' : 'Show password'}>
          {show ? (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" /><line x1="1" y1="1" x2="23" y2="23" /></svg>
          ) : (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></svg>
          )}
        </button>
      </div>
    </div>
  );
}

/* Self-service password change (Teacher + Super Admin). The server
   verifies the current password, stores the new one as a scrypt hash
   and signs out the user's other sessions — this session stays signed
   in. Used by the teacher's My Account tab and the admin Settings. */
export function ChangePassword() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setMsg(''); setErr('');
    if (next.length < 8) { setErr('New password must be at least 8 characters long.'); return; }
    if (next === current) { setErr('New password must be different from your current password.'); return; }
    if (next !== confirm) { setErr('New password and Confirm New Password do not match.'); return; }
    setBusy(true);
    try {
      await api.post('/api/auth/change-password', { currentPassword: current, newPassword: next });
      setMsg('Password updated — you stay signed in here; any other signed-in sessions were signed out.');
      setCurrent(''); setNext(''); setConfirm('');
    } catch (ex) { setErr(ex.message); }
    finally { setBusy(false); }
  }

  return (
    <div className="card" style={{ marginTop: 16 }}>
      <h3>Change Password</h3>
      <p className="muted">Choose a new password for your own account. You will need your current password. The new password must be at least 8 characters.</p>
      {msg && <div className="success">{msg}</div>}
      {err && <div className="error">{err}</div>}
      <form onSubmit={submit}>
        <div style={{ maxWidth: 420, display: 'grid', gap: 10 }}>
          <PasswordField label="Current Password" value={current} onChange={setCurrent} placeholder="Your current password" />
          <PasswordField label="New Password" value={next} onChange={setNext} placeholder="At least 8 characters" />
          <PasswordField label="Confirm New Password" value={confirm} onChange={setConfirm} placeholder="Type the new password again" />
        </div>
        <button className="btn amber" style={{ marginTop: 14 }} disabled={busy}>
          {busy ? 'Updating…' : 'Update Password'}
        </button>
      </form>
    </div>
  );
}

/* Teacher's own account page: profile summary + change password. */
export function MyAccount({ teacher }) {
  return (
    <div>
      <div className="card">
        <h3>My Account</h3>
        <table><tbody>
          <tr><td style={{ width: 180 }}><b>Name</b></td><td>{teacher.name}</td></tr>
          <tr><td><b>Teacher ID</b></td><td>{teacher.teacherId}</td></tr>
          <tr><td><b>Home Department</b></td><td>{teacher.department}</td></tr>
          <tr><td><b>Shift</b></td><td>{teacher.shift}</td></tr>
        </tbody></table>
      </div>
      <ChangePassword />
    </div>
  );
}

/* ------------------------------- Portal -------------------------------- */
/* Tab state lives in the app shell (sidebar navigation); this component
   simply renders the view the shell selected. */
export default function TeacherPortal({ teacher, data, refresh, tab = 'dashboard', preset = null, goTo }) {
  return (
    <div>
      {tab === 'dashboard' && <Dashboard data={data} teacher={teacher} goTo={goTo} />}
      {tab === 'register' && <Register data={data} refresh={refresh} role="teacher" preset={preset} teacher={teacher} />}
      {tab === 'cards' && <QrCards data={data} refresh={refresh} teacher={teacher} />}
      {tab === 'scanner' && <Scanner data={data} teacher={teacher} />}
      {tab === 'lectures' && <LecturesView teacher={teacher} />}
      {tab === 'reports' && <ReportsCenter data={data} />}
      {tab === 'leaves' && <Leaves approverName={teacher.name} />}
      {tab === 'account' && <MyAccount teacher={teacher} />}
    </div>
  );
}
