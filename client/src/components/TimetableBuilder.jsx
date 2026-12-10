import React, { useEffect, useState } from 'react';
import { api, SHIFTS, SEMESTER_VALUES, academicLists, programmesForDepartment, semestersForProgramme, fixSemesterFor } from '../api.js';
import { HelpButton } from './Help.jsx';
import { todayLocal } from './Dashboard.jsx';

/* Phase 10D — Timetable Builder. Grid modelled on the owner's paper
   date sheet: periods as columns (Morning 1-6, Evening 7-9, Friday
   timings automatic), class rows, each cell = subject code + group +
   teacher + room. Every field separate (Department / Programme /
   Session / Semester / Shift / Period / Room / Subject / Group /
   Teacher). Entries save as DRAFT first; Publish makes them live,
   generates lectures and notifies teachers. Drafts are invisible to
   teachers/students. Editing a published entry creates a revision. */

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const BLOCKS = [
  { id: 'mon-wed', label: 'Mon–Wed', days: ['Monday', 'Tuesday', 'Wednesday'] },
  { id: 'thu-sat', label: 'Thu–Sat', days: ['Thursday', 'Friday', 'Saturday'] },
];
const plusDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const classKey = (e) => [e.department, e.programme, e.session, e.semester, e.shift].join('|');
const subjectLabel = (e) => (e.subjectCode && e.subjectCode !== e.subject ? `${e.subjectCode} — ${e.subject}` : e.subject);

export function TimetableBuilder({ data }) {
  const lists = academicLists(data);
  const teachers = (data.teachers || []).filter((t) => t.active !== false);
  const subjectRecords = (data.subjects || []).filter((s) => s && typeof s === 'object' && s.active !== false);
  const [entries, setEntries] = useState(null);
  const [publications, setPublications] = useState([]);
  const [offerings, setOfferings] = useState([]);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [shift, setShift] = useState('Evening');
  const [dayView, setDayView] = useState('mon-wed'); // block id or day name
  const [filter, setFilter] = useState({ department: '', programme: '', session: '', semester: '' });
  const [showInactive, setShowInactive] = useState(false);
  const [editing, setEditing] = useState(null); // null | 'new' | entry id
  const [form, setForm] = useState(null);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  const viewDays = BLOCKS.find((b) => b.id === dayView)?.days || [dayView];
  const fridayView = viewDays.length === 1 && viewDays[0] === 'Friday';
  const templateFor = (sh, friday) => lists.periodTemplates.find((t) => t.shift === sh && t.dayType === (friday ? 'friday' : 'standard'))
    || lists.periodTemplates.find((t) => t.shift === sh);
  const periods = (templateFor(shift, fridayView) || {}).periods || [];

  async function load() {
    try {
      const [tt, off] = await Promise.all([api.get('/api/timetable'), api.get('/api/offerings').catch(() => ({ offerings: [] }))]);
      setEntries(tt.timetable || []);
      setPublications(tt.publications || []);
      setOfferings((off.offerings || []).filter((o) => o.active !== false));
    } catch (ex) { setErr(ex.message); }
  }
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const visible = (entries || []).filter((e) => (showInactive || e.active !== false)
    && e.shift === shift && viewDays.includes(e.day)
    && (!filter.department || e.department === filter.department)
    && (!filter.programme || e.programme === filter.programme)
    && (!filter.session || e.session === filter.session)
    && (!filter.semester || e.semester === filter.semester));
  /* Rows: every class that has entries in view + the fully-filtered
     class (so an empty class still shows a row to click into). */
  const rowMap = new Map();
  for (const e of visible) rowMap.set(classKey(e), e);
  if (filter.department && filter.programme && filter.session && filter.semester) {
    const k = [filter.department, filter.programme, filter.session, filter.semester, shift].join('|');
    if (!rowMap.has(k)) rowMap.set(k, { department: filter.department, programme: filter.programme, session: filter.session, semester: filter.semester, shift });
  }
  const rows = [...rowMap.values()].sort((a, b) => classKey(a).localeCompare(classKey(b)));
  const drafts = (entries || []).filter((e) => e.active !== false && e.status === 'draft');

  const periodOf = (e) => {
    if (e.period) return Number(e.period);
    const hit = periods.find((p) => p.start === e.startTime);
    return hit ? Number(hit.number) : null;
  };
  const cellEntries = (row, period) => visible.filter((e) => classKey(e) === classKey(row) && periodOf(e) === Number(period.number));
  const offGrid = visible.filter((e) => !periodOf(e) || !periods.some((p) => Number(p.number) === periodOf(e)));

  function blankForm(prefill = {}) {
    const department = prefill.department || filter.department || lists.departments[0] || '';
    const programme = prefill.programme || filter.programme || programmesForDepartment(data, department)[0] || '';
    return {
      department, programme,
      session: prefill.session || filter.session || lists.sessions[0] || '',
      semester: fixSemesterFor(programme, prefill.semester || filter.semester || SEMESTER_VALUES[6]),
      shift, groupId: '', offeringId: '', subject: '', teacherId: teachers[0]?.teacherId || '',
      days: viewDays, period: prefill.period || '', startTime: prefill.startTime || '', endTime: prefill.endTime || '',
      room: '', lectureType: 'Theory', effectiveFrom: todayLocal(), effectiveTo: plusDays(120),
    };
  }
  function openNew(row, period) {
    const f = blankForm({ ...row, period: period ? String(period.number) : '', startTime: period?.start || '', endTime: period?.end || '' });
    setForm(f); setEditing('new'); setErr(''); setMsg('');
  }
  function openEdit(e) {
    setForm({ ...e, groupId: e.groupId || '', offeringId: e.offeringId || '', period: e.period ? String(e.period) : '', days: [e.day] });
    setEditing(e.id); setErr(''); setMsg('');
  }

  const onDept = (dept) => {
    const progs = programmesForDepartment(data, dept);
    const programme = progs.includes(form.programme) ? form.programme : (progs[0] || '');
    set({ department: dept, programme, semester: fixSemesterFor(programme, form.semester), groupId: '', offeringId: '' });
  };
  const groupChoices = form ? lists.groups.filter((g) => g.department === form.department && g.programme === form.programme
    && g.session === form.session && g.semester === form.semester && g.shift === form.shift) : [];
  const offeringChoices = form ? offerings.filter((o) => o.department === form.department && o.programme === form.programme
    && o.session === form.session && o.semester === form.semester && o.shift === form.shift
    && (o.groupId || '') === (form.groupId || '')) : [];
  const deptSubjects = form ? subjectRecords.filter((s) => s.department === form.department) : [];
  const onOffering = (id) => {
    const o = offerings.find((x) => x.id === id);
    if (!o) { set({ offeringId: '' }); return; }
    set({ offeringId: id, subject: o.subjectName });
  };
  const onPeriod = (period, days) => {
    const friday = (days || form.days).length === 1 && (days || form.days)[0] === 'Friday';
    const hit = ((templateFor(form.shift, friday) || {}).periods || []).find((x) => String(x.number) === String(period));
    set(hit ? { period, startTime: hit.start, endTime: hit.end } : { period });
  };

  async function save(asDraft) {
    setErr(''); setMsg(''); setBusy(true);
    try {
      const warnings = [];
      if (editing === 'new') {
        let created = 0;
        for (const day of form.days) {
          const hit = ((templateFor(form.shift, day === 'Friday') || {}).periods || [])
            .find((x) => String(x.number) === String(form.period));
          const body = { ...form, day, status: asDraft ? 'draft' : 'published',
            ...(hit ? { startTime: hit.start, endTime: hit.end } : {}) };
          delete body.days;
          const r = await api.post('/api/timetable', body);
          if (r.warning) warnings.push(r.warning);
          created += 1;
        }
        setMsg(`${created} entr${created === 1 ? 'y' : 'ies'} saved as ${asDraft ? 'DRAFT — students/teachers ko abhi nahi dikhega, Publish karne par live hoga' : 'published — lectures ban gaye hain'}.${warnings.length ? ` Note: ${warnings[0]}` : ''}`);
      } else {
        const body = { ...form, day: form.days[0] }; delete body.days; delete body.status;
        const r = await api.put(`/api/timetable/${editing}`, body);
        if (!asDraft && r.entry.status === 'draft') {
          const p = await api.post('/api/timetable/publish', { ids: [editing] });
          setMsg(`Entry published (${p.publication.id}) — lectures ban gaye, teacher ko notification chali gayi.`);
        } else {
          setMsg(r.entry.status === 'published'
            ? `Entry saved — revision ${r.entry.revision} live hai, purani revision history me mehfooz hai.`
            : 'Draft saved.');
        }
        if (r.warning) setMsg((m) => `${m} Note: ${r.warning}`);
      }
      setEditing(null); setForm(null);
      await load();
    } catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  }

  async function publishAll() {
    if (!window.confirm(`Publish ${drafts.length} draft entr${drafts.length === 1 ? 'y' : 'ies'}?\n\nLectures ban jayenge, teachers ko notification jayegi, students ko timetable dikhne lagega.`)) return;
    setErr(''); setMsg(''); setBusy(true);
    try {
      const r = await api.post('/api/timetable/publish', {});
      setMsg(`Timetable published (${r.publication.id}): ${r.published} entries live, ${r.generation.created} lectures created. Teachers ko notification chali gayi.`);
      await load();
    } catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  }

  async function act(e, action) {
    setErr(''); setMsg(''); setBusy(true);
    try {
      if (action === 'deactivate' && !window.confirm(`Remove this entry?\n\n${subjectLabel(e)} — ${e.day} ${e.startTime}–${e.endTime}\nFuture Scheduled lectures jo hue nahi hain woh hat jayenge. Ho chuke lectures kabhi nahi badalte.`)) { setBusy(false); return; }
      await api.post(`/api/timetable/${e.id}/${action}`, {});
      setMsg(`Entry ${action === 'deactivate' ? 'removed (deactivated)' : 'reactivated'}.`);
      setEditing(null); setForm(null);
      await load();
    } catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  }

  if (entries === null && !err) return <div className="card">Loading…</div>;
  const editingEntry = editing && editing !== 'new' ? (entries || []).find((e) => e.id === editing) : null;

  return (
    <div className="card">
      <h3>Timetable Builder <HelpButton guide="timetable" /></h3>
      <p className="muted">Kagaz wali date sheet jaisi grid — periods columns me, classes rows me. Khaali khane par click karen to entry add hogi, bhare khane par click karen to edit. Pehle <b>Draft</b> save karen, phir <b>Publish</b> — publish par lectures bante hain aur teachers ko notification jati hai. Morning 6 lectures, Evening 3; Friday timings khud lagti hain.</p>
      {err && <div className="error">{err}</div>}
      {msg && <div className="ok">{msg}</div>}

      <div className="row" style={{ alignItems: 'end' }}>
        <div><label>Shift</label>
          <select value={shift} onChange={(e) => setShift(e.target.value)}>{(lists.shifts.length ? lists.shifts : SHIFTS).map((d) => <option key={d} value={d}>{d}</option>)}</select></div>
        <div><label>Department</label>
          <select value={filter.department} onChange={(e) => setFilter((f) => ({ ...f, department: e.target.value, programme: '' }))}>
            <option value="">All departments</option>{lists.departments.map((d) => <option key={d} value={d}>{d}</option>)}</select></div>
        <div><label>Programme</label>
          <select value={filter.programme} onChange={(e) => setFilter((f) => ({ ...f, programme: e.target.value }))}>
            <option value="">All programmes</option>{programmesForDepartment(data, filter.department).map((d) => <option key={d} value={d}>{d}</option>)}</select></div>
        <div><label>Session</label>
          <select value={filter.session} onChange={(e) => setFilter((f) => ({ ...f, session: e.target.value }))}>
            <option value="">All sessions</option>{lists.sessions.map((d) => <option key={d} value={d}>{d}</option>)}</select></div>
        <div><label>Semester</label>
          <select value={filter.semester} onChange={(e) => setFilter((f) => ({ ...f, semester: e.target.value }))}>
            <option value="">All semesters</option>{semestersForProgramme(SEMESTER_VALUES, filter.programme).map((d) => <option key={d} value={d}>{d}</option>)}</select></div>
        <div style={{ flex: '0 0 auto' }}>
          <button className="primary" disabled={busy} onClick={() => openNew(null, null)}>+ Add Entry</button>
        </div>
      </div>

      <div className="tabs" role="tablist" aria-label="Day view">
        {BLOCKS.map((b) => (
          <button key={b.id} className={dayView === b.id ? 'active' : ''} onClick={() => setDayView(b.id)}>{b.label}</button>
        ))}
        {DAYS.map((d) => (
          <button key={d} className={dayView === d ? 'active' : ''} onClick={() => setDayView(d)}>{d.slice(0, 3)}</button>
        ))}
      </div>

      {drafts.length > 0 && (
        <div className="ok" style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <span><b>{drafts.length} draft entr{drafts.length === 1 ? 'y' : 'ies'}</b> publish hona baqi hai — drafts students/teachers ko nahi dikhte.</span>
          <button className="primary" disabled={busy} onClick={publishAll}>Publish Timetable</button>
        </div>
      )}
      {publications.length > 0 && (
        <p className="muted" style={{ fontSize: 12.5 }}>
          Last published: {publications[0].id} · {String(publications[0].at).slice(0, 16).replace('T', ' ')} · {publications[0].by} · {publications[0].count} entries
        </p>
      )}

      <div className="tbl-wrap tt-grid-wrap">
        <table className="tt-grid">
          <thead>
            <tr>
              <th>Class</th>
              {periods.map((p) => (
                <th key={p.number}>Period {p.number}<br /><span className="muted">{p.start}–{p.end}{fridayView ? ' (Fri)' : ''}</span></th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={classKey(row)}>
                <td className="tt-class">
                  <b>{row.programme}</b><br />
                  <span className="muted">{row.department}<br />{row.session} · Sem {row.semester} · {row.shift}</span>
                </td>
                {periods.map((p) => {
                  const cell = cellEntries(row, p);
                  return (
                    <td key={p.number} className={cell.length ? 'tt-cell filled' : 'tt-cell empty'}
                      onClick={() => { if (!cell.length) openNew(row, p); }}
                      title={cell.length ? '' : 'Click to add entry'}>
                      {cell.length === 0 && <span className="tt-plus">+</span>}
                      {cell.map((e) => (
                        <button type="button" key={e.id} className={`tt-entry ${e.status === 'draft' ? 'draft' : ''} ${e.active === false ? 'inactive' : ''}`}
                          onClick={(ev) => { ev.stopPropagation(); openEdit(e); }}>
                          <b>{e.subjectCode || e.subject}</b>
                          {e.groupName && <span> ({e.groupName})</span>}
                          <br /><span>{e.teacherName}</span>
                          {e.room && <><br /><span className="muted">Room {e.room}</span></>}
                          {e.lectureType === 'Practical' && <><br /><span className="chip none">Practical</span></>}
                          {e.status === 'draft' && <><br /><span className="chip leave">Draft</span></>}
                          {viewDays.length > 1 && <><br /><span className="muted">{e.day.slice(0, 3)} {e.startTime}–{e.endTime}</span></>}
                        </button>
                      ))}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length === 0 && (
        <p className="muted">Abhi koi timetable entry nahi hai. Upar class select karen (Department, Programme, Session, Semester) to us class ki row aa jayegi — phir khaali khane par click kar ke pehli entry add karen. Ya "+ Add Entry" dabayen.</p>
      )}
      {offGrid.length > 0 && (
        <p className="muted" style={{ fontSize: 12.5 }}>{offGrid.length} entr{offGrid.length === 1 ? 'y' : 'ies'} custom time par hai (period grid se bahar): {offGrid.map((e) => `${subjectLabel(e)} ${e.day} ${e.startTime}`).join('; ')}</p>
      )}
      <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', fontWeight: 400, marginTop: 8, whiteSpace: 'nowrap', width: 'auto' }}>
        <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
        Removed (inactive) entries bhi dikhayen
      </label>

      {editing !== null && form && (
        <div style={{ background: 'var(--panel2, #f6f8fb)', border: '1px solid var(--line, #dde3ec)', borderRadius: 10, padding: 12, margin: '14px 0' }}>
          <b>{editing === 'new' ? 'New Timetable Entry' : `Edit Entry ${editing}${editingEntry ? ` — ${editingEntry.status === 'draft' ? 'Draft' : `Published · Revision ${editingEntry.revision}`}` : ''}`}</b>
          <div className="row" style={{ alignItems: 'end', marginTop: 8 }}>
            <div><label>Department</label>
              <select value={form.department} onChange={(e) => onDept(e.target.value)}>{lists.departments.map((d) => <option key={d} value={d}>{d}</option>)}</select></div>
            <div><label>Programme</label>
              <select value={form.programme} onChange={(e) => set({ programme: e.target.value, semester: fixSemesterFor(e.target.value, form.semester), groupId: '', offeringId: '' })}>
                {programmesForDepartment(data, form.department).map((d) => <option key={d} value={d}>{d}</option>)}</select></div>
            <div><label>Session</label>
              <select value={form.session} onChange={(e) => set({ session: e.target.value, groupId: '', offeringId: '' })}>{lists.sessions.map((d) => <option key={d} value={d}>{d}</option>)}</select></div>
            <div><label>Semester</label>
              <select value={form.semester} onChange={(e) => set({ semester: e.target.value, groupId: '', offeringId: '' })}>
                {semestersForProgramme(SEMESTER_VALUES, form.programme).map((d) => <option key={d} value={d}>{d}</option>)}</select></div>
            <div><label>Shift</label>
              <select value={form.shift} onChange={(e) => set({ shift: e.target.value, groupId: '', offeringId: '', period: '' })}>
                {(lists.shifts.length ? lists.shifts : SHIFTS).map((d) => <option key={d} value={d}>{d}</option>)}</select></div>
            <div><label>Group</label>
              <select value={form.groupId || ''} onChange={(e) => set({ groupId: e.target.value, offeringId: '' })}>
                <option value="">Whole class</option>
                {groupChoices.map((g) => <option key={g.id} value={g.id}>Group {g.name}</option>)}
                {form.groupId && !groupChoices.some((g) => g.id === form.groupId) && (
                  <option value={form.groupId}>Group {form.groupName || form.groupId}</option>
                )}
              </select></div>
          </div>
          <div className="row" style={{ alignItems: 'end' }}>
            <div><label>Subject Offering (optional)</label>
              <select value={form.offeringId || ''} onChange={(e) => onOffering(e.target.value)}>
                <option value="">— No offering linked —</option>
                {offeringChoices.map((o) => (
                  <option key={o.id} value={o.id}>{o.subjectCode && o.subjectCode !== o.subjectName ? `${o.subjectCode} — ${o.subjectName}` : o.subjectName}</option>
                ))}
              </select>
              <span className="muted" style={{ fontSize: 12 }}>Offering link ho to teacher ki assignment verify hoti hai.</span></div>
            <div><label>Subject</label>
              <select value={form.subject} onChange={(e) => set({ subject: e.target.value })}>
                <option value="">Select subject…</option>
                {[...new Set([...deptSubjects.map((s) => s.name), form.subject].filter(Boolean))].map((name) => {
                  const rec = deptSubjects.find((x) => x.name === name);
                  return <option key={name} value={name}>{rec && rec.code && rec.code !== name ? `${rec.code} — ${name}` : name}</option>;
                })}
              </select></div>
            <div><label>Teacher</label>
              <select value={form.teacherId} onChange={(e) => set({ teacherId: e.target.value })}>
                {teachers.map((t) => <option key={t.teacherId} value={t.teacherId}>{t.name} ({t.teacherId})</option>)}
                {form.teacherId && !teachers.some((t) => t.teacherId === form.teacherId) && (
                  <option value={form.teacherId}>{form.teacherName || form.teacherId}</option>
                )}
              </select></div>
            <div><label>Lecture Type</label>
              <select value={form.lectureType || 'Theory'} onChange={(e) => set({ lectureType: e.target.value })}>
                <option>Theory</option><option>Practical</option>
              </select></div>
          </div>
          <div className="row" style={{ alignItems: 'end' }}>
            {editing === 'new' ? (
              <div style={{ flex: 2 }}><label>Days (day-block)</label>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  <button type="button" className="btn small ghost" onClick={() => set({ days: BLOCKS[0].days })}>Mon–Wed</button>
                  <button type="button" className="btn small ghost" onClick={() => set({ days: BLOCKS[1].days })}>Thu–Sat</button>
                  {DAYS.map((d) => (
                    <label key={d} style={{ display: 'inline-flex', gap: 4, alignItems: 'center', fontWeight: 400 }}>
                      <input type="checkbox" checked={(form.days || []).includes(d)}
                        onChange={(e) => set({ days: e.target.checked ? [...(form.days || []), d] : (form.days || []).filter((x) => x !== d) })} />
                      {d.slice(0, 3)}
                    </label>
                  ))}
                </div>
                <span className="muted" style={{ fontSize: 12.5 }}>Evening: Mon–Wed ek set of subjects, Thu–Sat agla set. Friday timings khud lagti hain.</span>
              </div>
            ) : (
              <div><label>Day</label>
                <select value={form.days[0]} onChange={(e) => { set({ days: [e.target.value] }); onPeriod(form.period, [e.target.value]); }}>
                  {DAYS.map((d) => <option key={d} value={d}>{d}</option>)}
                </select></div>
            )}
            <div><label>Period</label>
              <select value={form.period || ''} onChange={(e) => onPeriod(e.target.value)}>
                <option value="">Custom time</option>
                {((templateFor(form.shift, form.days.length === 1 && form.days[0] === 'Friday') || {}).periods || []).map((x) => (
                  <option key={x.number} value={x.number}>Period {x.number} ({x.start}–{x.end})</option>
                ))}
              </select></div>
            <div><label>Start Time</label>
              <input type="time" value={form.startTime} onChange={(e) => set({ startTime: e.target.value })} /></div>
            <div><label>End Time</label>
              <input type="time" value={form.endTime} onChange={(e) => set({ endTime: e.target.value })} /></div>
            <div><label>Room</label>
              <input value={form.room || ''} onChange={(e) => set({ room: e.target.value })} placeholder="e.g. 24" list="rollsync-rooms" />
              <datalist id="rollsync-rooms">{lists.rooms.map((r) => <option key={r.id} value={r.name}>{r.type}</option>)}</datalist></div>
          </div>
          <div className="row" style={{ alignItems: 'end' }}>
            <div><label>Effective From</label>
              <input type="date" value={form.effectiveFrom} onChange={(e) => set({ effectiveFrom: e.target.value })} /></div>
            <div><label>Effective To</label>
              <input type="date" value={form.effectiveTo} onChange={(e) => set({ effectiveTo: e.target.value })} /></div>
          </div>
          {editingEntry && editingEntry.revisions && editingEntry.revisions.length > 0 && (
            <div style={{ marginTop: 10 }}>
              <b>Revision history</b>
              <ul className="muted" style={{ fontSize: 12.5, margin: '4px 0' }}>
                {editingEntry.revisions.map((r, i) => (
                  <li key={i}>Revision {r.revision}: {subjectLabel(r)} — {r.day} {r.startTime}–{r.endTime}, {r.teacherName}{r.room ? `, Room ${r.room}` : ''} (superseded {String(r.supersededAt || '').slice(0, 16).replace('T', ' ')} by {r.supersededBy || '—'})</li>
                ))}
              </ul>
            </div>
          )}
          <p style={{ marginTop: 12, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn" disabled={busy} onClick={() => save(true)}>{busy ? 'Saving…' : 'Save as Draft'}</button>
            <button className="primary" disabled={busy} onClick={() => save(false)}>{busy ? 'Saving…' : 'Save & Publish'}</button>
            <button disabled={busy} onClick={() => { setEditing(null); setForm(null); }}>Cancel</button>
            {editingEntry && editingEntry.active !== false && (
              <button className="btn red" disabled={busy} onClick={() => act(editingEntry, 'deactivate')}>Remove Entry</button>
            )}
            {editingEntry && editingEntry.active === false && (
              <button className="btn green" disabled={busy} onClick={() => act(editingEntry, 'reactivate')}>Reactivate</button>
            )}
          </p>
        </div>
      )}
    </div>
  );
}

/* Published timetable for teacher/student (drafts never reach here —
   the server filters them out of /api/timetable/mine). */
export function MyTimetable({ role }) {
  const [entries, setEntries] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    api.get('/api/timetable/mine').then((r) => setEntries(r.timetable || [])).catch((ex) => setErr(ex.message));
  }, []);
  if (entries === null && !err) return <div className="card">Loading…</div>;
  const byDay = DAYS.map((d) => [d, (entries || []).filter((e) => e.day === d)]).filter(([, l]) => l.length);
  return (
    <div className="card">
      <h3>My Timetable <HelpButton guide="myTimetable" /></h3>
      <p className="muted">{role === 'teacher'
        ? 'Aap ke published lectures, din ke hisaab se period order me. Draft timetable yahan nahi dikhta.'
        : 'Aap ki class ka published timetable, din ke hisaab se. Sirf published timetable dikhta hai.'}</p>
      {err && <div className="error">{err}</div>}
      {byDay.length === 0 && !err && <p className="muted">Abhi koi published timetable nahi hai. Admin/HOD publish karega to yahan nazar ayega.</p>}
      {byDay.map(([day, list]) => (
        <div key={day} style={{ marginTop: 14 }}>
          <b>{day}</b>
          <div className="tbl-wrap" style={{ marginTop: 6 }}>
            <table>
              <thead><tr><th>Period</th><th>Time</th><th>Subject</th><th>{role === 'teacher' ? 'Class' : 'Teacher'}</th><th>Group</th><th>Room</th><th>Type</th></tr></thead>
              <tbody>
                {list.map((e) => (
                  <tr key={e.id}>
                    <td>{e.period ? `Period ${e.period}` : '—'}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{e.startTime}–{e.endTime}</td>
                    <td>{subjectLabel(e)}</td>
                    <td>{role === 'teacher' ? `${e.programme} · Sem ${e.semester} · ${e.shift}` : e.teacherName}</td>
                    <td>{e.groupName ? `Group ${e.groupName}` : 'Whole class'}</td>
                    <td>{e.room || '—'}</td>
                    <td>{e.lectureType || 'Theory'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </div>
  );
}
