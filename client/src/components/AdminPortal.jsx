import React, { useEffect, useState } from 'react';
import { HelpButton } from './Help.jsx';
import { api, DEPARTMENTS, SESSIONS, SHIFTS, SEMESTER_VALUES, academicLists, programmesForDepartment, semestersForProgramme, fixSemesterFor } from '../api.js';
import { Dashboard, Register, QrCards, Leaves, Scanner, LecturesView, ChangePassword } from './TeacherPortal.jsx';
import { todayLocal } from './Dashboard.jsx';
import ReportsCenter from './ReportsCenter.jsx';
import { NewsSection } from './News.jsx';
import { OfferingsSection } from './Offerings.jsx';
import { TeachingAssignmentsSection } from './TeachingAssignments.jsx';

/* Super Admin: the audit trail — attendance corrections (with old/new
   status and the required reason), card reissues and student
   deactivations/reactivations, each with who did it and when. */
function AuditLog() {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  /* Phase 7 (G-07): server-side actor + date-range filters, and
     limit/offset paging (200 per page) with a Load more button. The
     action-type filter keeps its existing client-side behaviour over
     the loaded rows. */
  const [actorFilter, setActorFilter] = useState('');
  const [fromFilter, setFromFilter] = useState('');
  const [toFilter, setToFilter] = useState('');
  const [total, setTotal] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const AUDIT_PAGE = 200;
  const auditQs = (offset) => {
    const p = new URLSearchParams();
    if (actorFilter.trim()) p.set('actor', actorFilter.trim());
    if (fromFilter) p.set('from', fromFilter);
    if (toFilter) p.set('to', toFilter);
    p.set('limit', String(AUDIT_PAGE));
    p.set('offset', String(offset));
    return p.toString();
  };
  useEffect(() => {
    setRows(null);
    api.get(`/api/audit?${auditQs(0)}`)
      .then((r) => { setRows(r.audit || []); setTotal(r.total != null ? r.total : (r.audit || []).length); })
      .catch((ex) => setErr(ex.message));
  }, [actorFilter, fromFilter, toFilter]); // eslint-disable-line react-hooks/exhaustive-deps
  /* Phase 9A: export the audit log as CSV with the current filters
     (Admin-only on the server; the export itself is audit-logged). */
  const [exporting, setExporting] = useState(false);
  async function exportCsv() {
    setExporting(true); setErr('');
    try {
      const p = new URLSearchParams();
      if (actorFilter.trim()) p.set('actor', actorFilter.trim());
      if (fromFilter) p.set('from', fromFilter);
      if (toFilter) p.set('to', toFilter);
      if (typeFilter) p.set('type', typeFilter);
      const qs = p.toString();
      const { blob, filename } = await api.download(`/api/audit/export${qs ? `?${qs}` : ''}`);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = filename; a.click();
      URL.revokeObjectURL(url);
    } catch (ex) { setErr(ex.message); }
    finally { setExporting(false); }
  }
  async function loadMore() {
    if (!rows) return;
    setLoadingMore(true);
    try {
      const r = await api.get(`/api/audit?${auditQs(rows.length)}`);
      setRows((prev) => [...(prev || []), ...(r.audit || [])]);
      if (r.total != null) setTotal(r.total);
    } catch (ex) { setErr(ex.message); }
    finally { setLoadingMore(false); }
  }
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
    'whatsapp-alert': 'WhatsApp attendance alert',
    'news-create': 'News published',
    'news-edit': 'News edited',
    'news-archive': 'News archived',
    'news-unarchive': 'News unarchived',
    'news-delete': 'News deleted',
    'leave-override': 'Leave decision overridden by Admin',
    'leave-reversal': 'Leave attendance effect reversed',
    'leave-submitted': 'Leave applied',
    'dispute-decided': 'Correction request decided',
    'attendance-dispute': 'Correction requested by student',
    'academic-create': 'Academic record created',
    'academic-update': 'Academic record updated',
    'academic-deactivate': 'Academic record deactivated',
    'academic-reactivate': 'Academic record reactivated',
    'offering-create': 'Subject offering created',
    'offering-update': 'Subject offering updated',
    'offering-deactivate': 'Subject offering deactivated',
    'offering-reactivate': 'Subject offering reactivated',
    'audit-export': 'Audit log exported',
    'backup-completed': 'Scheduled backup completed',
    'backup-failed': 'Scheduled backup FAILED',
  };
  if (err) return <div className="card"><h3>Audit Log</h3><div className="error">{err}</div></div>;
  if (!rows) return <div className="card">Loading…</div>;
  const typeOptions = [...new Set(rows.map((a) => a.type))].sort();
  const shown = typeFilter ? rows.filter((a) => a.type === typeFilter) : rows;
  return (
    <div className="card">
      <h3>Audit Log — {shown.length}{typeFilter ? ` of ${rows.length}` : ''} <HelpButton guide="audit" /></h3>
      <p className="muted">Every attendance change made after marking is recorded here with the old status, new status, the reason given, who made it and when. Sign-ins (successful and failed), registrations, imports, card reissues, settings changes and student deactivations are recorded too. Entries are append-only — they cannot be edited or deleted.</p>
      <div className="row" style={{ marginBottom: 10, alignItems: 'end' }}>
        <div>
          <label>Filter by action</label>
          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
            <option value="">All actions</option>
            {typeOptions.map((t) => <option key={t} value={t}>{label[t] || t}</option>)}
          </select>
        </div>
        <div>
          <label>Actor (name or ID)</label>
          <input value={actorFilter} onChange={(e) => setActorFilter(e.target.value)} placeholder="e.g. T-101" />
        </div>
        <div>
          <label>From</label>
          <input type="date" value={fromFilter} onChange={(e) => setFromFilter(e.target.value)} />
        </div>
        <div>
          <label>To</label>
          <input type="date" value={toFilter} onChange={(e) => setToFilter(e.target.value)} />
        </div>
        <button type="button" className="btn small" onClick={exportCsv} disabled={exporting}>
          {exporting ? 'Exporting…' : '⬇ Export CSV'}
        </button>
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
      {total > rows.length && (
        <p style={{ marginTop: 10 }}>
          <span className="muted">Showing {rows.length} of {total} entries. </span>
          <button type="button" className="btn small ghost" disabled={loadingMore} onClick={loadMore}>{loadingMore ? 'Loading…' : 'Load more'}</button>
        </p>
      )}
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
  canExportReports: 'Export Reports',
};

/* Phase 2 (GAP-006): one teacher's assigned classes + permission
   toggles. A teacher only sees / marks / manages students inside his
   assigned classes (Department + Session + Shift, optionally limited
   to the listed subjects — empty subjects = all subjects of the
   class). Saved through PUT /api/teachers/:id (Super Admin only). */
function TeacherAccessEditor({ teacher, data, onSaved, refresh }) {
  /* Phase 3 (GAP-016): assignment dropdowns read the database-managed
     academic structure delivered in the bootstrap. */
  const deptList = academicLists(data).departments;
  const sessList = academicLists(data).sessions;
  const [assignments, setAssignments] = useState(() => (teacher.assignments || []).map((a) => ({ ...a, subjects: [...(a.subjects || [])] })));
  const [permissions, setPermissions] = useState(() => ({ ...(teacher.permissions || {}) }));
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  /* Inline subject creation (owner request, 2026-12-10): the Admin/HOD
     can add a NEW subject right inside this form — the seed list is
     only a handful per department, and leaving for Register / Academic
     Structure mid-assignment was the complaint. The subject is created
     through the existing Admin-only API (HOD included), merged into
     the checkbox source immediately, and ticked in the row it was
     added from. */
  const [extraSubjects, setExtraSubjects] = useState([]);
  const [addFor, setAddFor] = useState(-1); // class-row index with the inline form open
  const [newSub, setNewSub] = useState({ name: '', code: '', programme: '' });
  const [addBusy, setAddBusy] = useState(false);
  const [addErr, setAddErr] = useState('');
  const allSubjects = [
    ...(data.subjects || []),
    ...extraSubjects.filter((x) => !(data.subjects || []).some((s) => s.id === x.id)),
  ];
  /* Checkbox list for one class row: the department's subjects PLUS
     unassigned subjects (no department) — the old exact-department
     filter silently hid those, so existing subjects could be
     invisible in assignment. A ticked name that is not in the list
     (subject moved department, or a legacy name with no record) still
     renders, so nothing ticked is ever invisible. "None ticked = all
     subjects of this class" semantics are unchanged. */
  function rowSubjects(a) {
    const list = allSubjects.filter((s) => s.department === a.department || !String(s.department || '').trim());
    const names = new Set(list.map((s) => s.name));
    const orphans = (a.subjects || []).filter((n) => !names.has(n)).map((n) => {
      const rec = allSubjects.find((s) => s.name === n);
      return { id: `ticked-${n}`, name: n, department: rec ? rec.department : '', note: rec ? rec.department : 'no subject record' };
    });
    return [...list, ...orphans];
  }
  async function addSubject(i) {
    const a = assignments[i];
    const name = newSub.name.trim();
    if (!name) { setAddErr('Type the new subject name first.'); return; }
    setAddBusy(true); setAddErr('');
    try {
      const r = await api.post('/api/subjects', { name, department: a.department, code: newSub.code.trim(), programme: newSub.programme });
      const sub = r.subject;
      setExtraSubjects((xs) => [...xs, sub]);
      setAssignments((rows) => rows.map((row, j) => (j === i && !row.subjects.includes(sub.name) ? { ...row, subjects: [...row.subjects, sub.name] } : row)));
      setAddFor(-1); setNewSub({ name: '', code: '', programme: '' });
      setErr('');
      setMsg(`Subject "${sub.name}" added to ${a.department} and ticked for this class — press Save Assignments & Permissions to apply.`);
      if (refresh) refresh();
    } catch (ex) { setAddErr(ex.message); } finally { setAddBusy(false); }
  }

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
                {academicLists(data).shifts.map((s) => <option key={s} value={s}>{s}</option>)}
              </select></div>
            <div style={{ flex: '0 0 auto' }}>
              <button type="button" className="btn small red" onClick={() => setAssignments((rows) => rows.filter((_, j) => j !== i))}>Remove class</button>
            </div>
          </div>
          <div style={{ marginTop: 6 }}>
            <span className="muted">Subjects (none ticked = all subjects of this class): </span>
            {rowSubjects(a).map((s) => (
              <label key={s.id} style={{ display: 'inline-flex', gap: 4, alignItems: 'center', marginRight: 12, fontWeight: 400 }}>
                <input type="checkbox" checked={a.subjects.includes(s.name)} onChange={() => toggleSubject(i, s.name)} /> {s.name}
                {!String(s.department || '').trim() && !s.note && <span className="muted">(no department)</span>}
                {s.note && <span className="muted">({s.note})</span>}
                {s.active === false && <span className="muted">(inactive)</span>}
              </label>
            ))}
            {rowSubjects(a).length === 0 && <span className="muted">no subjects in this department yet — add one below</span>}
          </div>
          <div style={{ marginTop: 6 }}>
            {addFor === i ? (
              <>
                <div className="row" style={{ alignItems: 'end' }}>
                  <div><label>New subject name</label>
                    <input value={newSub.name} autoFocus placeholder="e.g. Computer Networks"
                      onChange={(e) => setNewSub((v) => ({ ...v, name: e.target.value }))}
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addSubject(i); } }} /></div>
                  <div><label>Code (optional)</label>
                    <input value={newSub.code} placeholder="e.g. CS-301"
                      onChange={(e) => setNewSub((v) => ({ ...v, code: e.target.value }))} /></div>
                  <div><label>Programme (optional)</label>
                    <select value={newSub.programme} onChange={(e) => setNewSub((v) => ({ ...v, programme: e.target.value }))}>
                      <option value="">— none —</option>
                      {programmesForDepartment(data, a.department).map((p) => <option key={p} value={p}>{p}</option>)}
                    </select></div>
                  <div style={{ flex: '0 0 auto', display: 'flex', gap: 6 }}>
                    <button type="button" className="btn small" onClick={() => addSubject(i)} disabled={addBusy}>{addBusy ? 'Adding…' : `Add to ${a.department}`}</button>
                    <button type="button" className="btn small ghost" onClick={() => { setAddFor(-1); setAddErr(''); }} disabled={addBusy}>Cancel</button>
                  </div>
                </div>
                {addErr && <div className="error">{addErr}</div>}
              </>
            ) : (
              <button type="button" className="btn small ghost" onClick={() => { setAddFor(i); setNewSub({ name: '', code: '', programme: '' }); setAddErr(''); }}>+ Add new subject</button>
            )}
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
  /* Phase 7 (C19e): server-backed teacher filters. */
  const [tSearch, setTSearch] = useState('');
  const [tDept, setTDept] = useState('');
  const [tStatus, setTStatus] = useState('');
  const [serverTeachers, setServerTeachers] = useState(null);
  const tFiltersActive = !!(tSearch.trim() || tDept || tStatus);
  useEffect(() => {
    if (!tFiltersActive) { setServerTeachers(null); return; }
    let cancelled = false;
    const p = new URLSearchParams();
    if (tSearch.trim()) p.set('search', tSearch.trim());
    if (tDept) p.set('department', tDept);
    if (tStatus) p.set('status', tStatus);
    api.get(`/api/admin/teachers?${p.toString()}`)
      .then((r) => { if (!cancelled) setServerTeachers(Array.isArray(r) ? r : (r.teachers || [])); })
      .catch(() => { if (!cancelled) setServerTeachers(null); });
    return () => { cancelled = true; };
  }, [tSearch, tDept, tStatus]); // eslint-disable-line react-hooks/exhaustive-deps
  const shownTeachers = serverTeachers || data.teachers;
  /* Phase 7 (G-03): the deactivation / reassign-future panel state —
     { teacher, counts:{lectures, timetableEntries}, mode }. */
  const [futurePanel, setFuturePanel] = useState(null);
  const [reassignTarget, setReassignTarget] = useState('');
  /* Phase 7 (G-07): per-teacher activity (audit) panel state. */
  const [activity, setActivity] = useState(null); // { teacher, rows }
  /* Phase 10A: teacher profile editor (employee ID, contact,
     designation, qualification, employment status, department
     memberships). */
  const [profile, setProfile] = useState(null); // { teacher, form }
  function startProfile(t) {
    setProfile({
      teacher: t,
      form: {
        employeeId: t.employeeId || '', email: t.email || '', phone: t.phone || '',
        designation: t.designation || '', qualification: t.qualification || '',
        employmentStatus: t.employmentStatus || '',
        departmentMemberships: Array.isArray(t.departmentMemberships) && t.departmentMemberships.length ? t.departmentMemberships : [t.department].filter(Boolean),
      },
    });
    setMsg(''); setErr('');
  }
  async function saveProfile() {
    setMsg(''); setErr('');
    try {
      await api.put(`/api/teachers/${profile.teacher.teacherId}`, profile.form);
      setMsg(`Profile updated for ${profile.teacher.name} (${profile.teacher.teacherId}).`);
      setProfile(null);
      refresh();
    } catch (ex) { setErr(ex.message); }
  }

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

  function fmtCounts(r) {
    if (!r) return { lectures: 0, entries: 0 };
    const c = r.counts || r;
    return {
      lectures: c.lectures ?? c.futureLectures ?? c.lectureCount ?? 0,
      entries: c.timetableEntries ?? c.entries ?? c.timetable ?? c.timetableCount ?? 0,
    };
  }
  function fmtReassigned(r) {
    if (!r) return '';
    const c = r.counts || r;
    const lectures = c.reassignedLectures ?? r.reassignedLectures ?? r.lectures ?? 0;
    const entries = c.reassignedTimetableEntries ?? c.reassignedEntries ?? r.reassignedEntries ?? r.timetableEntries ?? 0;
    const skipped = c.skipped ?? r.skipped ?? 0;
    return `${lectures} future lecture(s) and ${entries} timetable entr${entries === 1 ? 'y' : 'ies'} reassigned, ${skipped} skipped.`;
  }

  /* Deactivation first asks the server what future work points at
     this teacher, then shows the counts in a panel where the Admin
     can reassign that future work before/alongside deactivating. */
  async function startDeactivate(t) {
    setMsg(''); setErr('');
    try {
      const r = await api.get(`/api/teachers/${t.teacherId}/future-counts`);
      const counts = fmtCounts(r);
      if (!window.confirm(`Deactivate teacher "${t.name}" (${t.teacherId})?\n\n${counts.lectures} future lectures and ${counts.entries} timetable entries are assigned to this teacher.\n\nHe/she will be logged out everywhere and cannot log in until reactivated. Past lectures stay in the reports.`)) return;
      setReassignTarget('');
      setFuturePanel({ teacher: t, counts, mode: 'deactivate' });
    } catch (ex) { setErr(ex.message); }
  }
  async function startReassign(t) {
    setMsg(''); setErr('');
    try {
      const r = await api.get(`/api/teachers/${t.teacherId}/future-counts`);
      setReassignTarget('');
      setFuturePanel({ teacher: t, counts: fmtCounts(r), mode: 'reassign' });
    } catch (ex) { setErr(ex.message); }
  }
  async function doReassignFuture() {
    const t = futurePanel.teacher;
    if (!reassignTarget) { setErr('Choose the teacher who takes over the future lectures and timetable entries first.'); return; }
    setMsg(''); setErr('');
    try {
      const r = await api.post(`/api/teachers/${t.teacherId}/reassign-future`, { toTeacherId: reassignTarget });
      return r;
    } catch (ex) { setErr(ex.message); return null; }
  }
  async function panelReassignOnly() {
    const r = await doReassignFuture();
    if (!r) return;
    setMsg(`Future work of "${futurePanel.teacher.name}" moved — ${fmtReassigned(r)}`);
    setFuturePanel(null);
    refresh();
  }
  async function panelReassignAndDeactivate() {
    const r = await doReassignFuture();
    if (!r) return;
    const note = fmtReassigned(r);
    await doSetActive(futurePanel.teacher, false, note);
    setFuturePanel(null);
  }
  async function panelDeactivateOnly() {
    await doSetActive(futurePanel.teacher, false, '');
    setFuturePanel(null);
  }
  async function doSetActive(t, active, extraNote = '') {
    setMsg(''); setErr('');
    try {
      await api.put(`/api/teachers/${t.teacherId}`, { active });
      setMsg(`${active ? `Teacher "${t.name}" reactivated.` : `Teacher "${t.name}" deactivated — all his/her sessions were closed.`}${extraNote ? ` ${extraNote}` : ''}`);
      refresh();
    } catch (ex) { setErr(ex.message); }
  }
  async function setActive(t, active) {
    if (!active) { startDeactivate(t); return; }
    doSetActive(t, true);
  }

  /* Phase 7 (G-07): a teacher's audit trail. The audit endpoint's
     `actor` parameter matches actorId exactly. */
  async function showActivity(t) {
    setErr('');
    try {
      const r = await api.get(`/api/audit?actor=${encodeURIComponent(t.teacherId)}`);
      setActivity({ teacher: t, rows: r.audit || [] });
    } catch (ex) { setErr(ex.message); }
  }

  const auditChange = (a) => (a.oldStatus ? `${a.oldStatus} → ${a.newStatus}` : a.count ? `${a.count} student(s)` : a.decision || (Array.isArray(a.changes) && a.changes.length ? a.changes.join('; ') : '—'));

  return (
    <div className="card">
      <h3>Manage Teachers — {shownTeachers.length} <HelpButton guide="teachers" /></h3>
      <p className="muted">Add a new teacher from the <b>Register</b> tab. Here you manage each teacher's <b>assigned classes</b> and <b>permissions</b>, reset passwords, reassign future work, view activity, or deactivate/reactivate accounts. Teachers are never deleted — deactivation keeps their history.</p>
      {msg && <div className="success">{msg}</div>}
      {err && <div className="error">{err}</div>}
      <div className="row no-print" style={{ alignItems: 'end', marginBottom: 10 }}>
        <div><label>Search teachers</label>
          <input value={tSearch} onChange={(e) => setTSearch(e.target.value)} placeholder="Name or teacher ID…" /></div>
        <div><label>Department</label>
          <select value={tDept} onChange={(e) => setTDept(e.target.value)}>
            <option value="">All Departments</option>
            {academicLists(data).departments.map((d) => <option key={d} value={d}>{d}</option>)}
          </select></div>
        <div><label>Status</label>
          <select value={tStatus} onChange={(e) => setTStatus(e.target.value)}>
            <option value="">All</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select></div>
      </div>
      {futurePanel && (
        <div style={{ background: 'var(--panel2, #f6f8fb)', border: '1px solid var(--line, #dde3ec)', borderRadius: 10, padding: 12, margin: '6px 0 12px' }}>
          <b>{futurePanel.mode === 'deactivate' ? 'Deactivate' : 'Reassign future work'} — {futurePanel.teacher.name} ({futurePanel.teacher.teacherId})</b>
          <p className="muted" style={{ margin: '4px 0 8px' }}>
            {futurePanel.counts.lectures} future lectures and {futurePanel.counts.entries} timetable entries are assigned to this teacher.
            {futurePanel.counts.lectures + futurePanel.counts.entries > 0
              ? ' Choose another teacher to take them over, or continue without reassigning (they stay assigned to this teacher).'
              : ' Nothing needs reassigning.'}
          </p>
          {futurePanel.counts.lectures + futurePanel.counts.entries > 0 && (
            <div className="row" style={{ alignItems: 'end' }}>
              <div><label>Reassign future work to</label>
                <select value={reassignTarget} onChange={(e) => setReassignTarget(e.target.value)}>
                  <option value="">Select a teacher…</option>
                  {data.teachers.filter((x) => x.teacherId !== futurePanel.teacher.teacherId && x.active !== false).map((x) => (
                    <option key={x.teacherId} value={x.teacherId}>{x.name} ({x.teacherId})</option>
                  ))}
                </select></div>
            </div>
          )}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
            {futurePanel.counts.lectures + futurePanel.counts.entries > 0 && (
              <button className="btn small amber" onClick={futurePanel.mode === 'deactivate' ? panelReassignAndDeactivate : panelReassignOnly}>
                {futurePanel.mode === 'deactivate' ? 'Reassign & Deactivate' : 'Reassign future work'}
              </button>
            )}
            {futurePanel.mode === 'deactivate' && (
              <button className="btn small red" onClick={panelDeactivateOnly}>Deactivate without reassigning</button>
            )}
            <button className="btn small ghost" onClick={() => setFuturePanel(null)}>Cancel</button>
          </div>
        </div>
      )}
      {activity && (
        <div style={{ background: 'var(--panel2, #f6f8fb)', border: '1px solid var(--line, #dde3ec)', borderRadius: 10, padding: 12, margin: '6px 0 12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <b>Activity — {activity.teacher.name} ({activity.teacher.teacherId})</b>
            <button className="btn small ghost" onClick={() => setActivity(null)}>Close</button>
          </div>
          {activity.rows.length === 0
            ? <p className="muted" style={{ marginTop: 8 }}>No recorded activity for this teacher yet.</p>
            : (
              <div className="tbl-wrap" style={{ marginTop: 8 }}>
                <table><thead><tr><th>When</th><th>Action</th><th>Change</th><th>Reason</th></tr></thead>
                  <tbody>{activity.rows.map((a) => (
                    <tr key={a.id}>
                      <td style={{ whiteSpace: 'nowrap' }}>{new Date(a.at).toLocaleString([], { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</td>
                      <td>{a.type}</td>
                      <td>{auditChange(a)}</td>
                      <td>{a.reason || '—'}</td>
                    </tr>))}
                  </tbody></table>
              </div>
            )}
        </div>
      )}
      {profile && (
        <div style={{ background: 'var(--panel2, #f6f8fb)', border: '1px solid var(--line, #dde3ec)', borderRadius: 10, padding: 12, margin: '6px 0 12px' }}>
          <b>Teacher Profile — {profile.teacher.name} ({profile.teacher.teacherId})</b>
          <p className="muted" style={{ margin: '4px 0 8px' }}>Home department: {profile.teacher.department}. Tick every department this teacher serves — subject assignment checks these memberships.</p>
          <div className="row">
            <div><label>Employee ID</label><input value={profile.form.employeeId} onChange={(e) => setProfile((x) => ({ ...x, form: { ...x.form, employeeId: e.target.value } }))} /></div>
            <div><label>Email</label><input value={profile.form.email} onChange={(e) => setProfile((x) => ({ ...x, form: { ...x.form, email: e.target.value } }))} /></div>
            <div><label>Phone</label><input value={profile.form.phone} onChange={(e) => setProfile((x) => ({ ...x, form: { ...x.form, phone: e.target.value } }))} /></div>
            <div><label>Designation</label><input value={profile.form.designation} onChange={(e) => setProfile((x) => ({ ...x, form: { ...x.form, designation: e.target.value } }))} placeholder="e.g. Lecturer" /></div>
            <div><label>Qualification</label><input value={profile.form.qualification} onChange={(e) => setProfile((x) => ({ ...x, form: { ...x.form, qualification: e.target.value } }))} placeholder="e.g. MS Computer Science" /></div>
            <div><label>Employment Status</label>
              <select value={profile.form.employmentStatus} onChange={(e) => setProfile((x) => ({ ...x, form: { ...x.form, employmentStatus: e.target.value } }))}>
                <option value="">—</option>
                {['Permanent', 'Contract', 'Visiting', 'Probation'].map((x) => <option key={x} value={x}>{x}</option>)}
              </select></div>
          </div>
          <div style={{ marginTop: 8 }}><label>Department Memberships</label>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              {academicLists(data).departments.map((dept) => (
                <label key={dept} style={{ display: 'inline-flex', gap: 6, alignItems: 'center', fontWeight: 400 }}>
                  <input type="checkbox" checked={profile.form.departmentMemberships.includes(dept)}
                    onChange={(e) => setProfile((x) => ({ ...x, form: { ...x.form, departmentMemberships: e.target.checked ? [...x.form.departmentMemberships, dept] : x.form.departmentMemberships.filter((d) => d !== dept) } }))} /> {dept}
                </label>
              ))}
            </div></div>
          <div style={{ display: 'flex', gap: 6, marginTop: 10 }}>
            <button className="btn small amber" onClick={saveProfile}>Save Profile</button>
            <button className="btn small ghost" onClick={() => setProfile(null)}>Cancel</button>
          </div>
        </div>
      )}
      <div className="tbl-wrap">
      <table><thead><tr><th>Teacher</th><th>Teacher ID</th><th>Home Department</th><th>Shift</th><th>Status</th><th>Last Login</th><th>Reset Password</th><th>Actions</th></tr></thead>
        <tbody>{shownTeachers.map((t) => (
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
                <button className="btn small" onClick={() => startProfile(t)}>Profile</button>
                <button className="btn small" onClick={() => startReassign(t)}>Reassign future…</button>
                <button className="btn small" onClick={() => showActivity(t)}>Activity</button>
                {t.active === false
                  ? <button className="btn small amber" onClick={() => setActive(t, true)}>Reactivate</button>
                  : <button className="btn small" onClick={() => setActive(t, false)}>Deactivate</button>}
              </span>
            </td>
          </tr>
          {openId === t.teacherId && (
            <tr><td colSpan={8}><TeacherAccessEditor teacher={t} data={data} refresh={refresh} onSaved={() => refresh()} /></td></tr>
          )}
          </React.Fragment>))}
        </tbody></table>
      </div>
      {shownTeachers.length === 0 && <p className="muted">{data.teachers.length === 0 ? 'No teachers registered yet.' : 'No teachers match these filters.'}</p>}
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
  const [workloadWarn, setWorkloadWarn] = useState('6');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => {
    api.get('/api/settings').then((r) => {
      setValue(String(r.defaulterThreshold));
      setLateCounts(r.lateCountsAsAttended !== false);
      setLeaveExcluded(r.excludeApprovedLeave !== false);
      setWorkloadWarn(String(r.workloadWarningAssignments || 6));
    }).catch(() => {});
  }, []);
  async function save() {
    setMsg(''); setErr('');
    try {
      const r = await api.post('/api/settings', {
        defaulterThreshold: Number(value),
        lateCountsAsAttended: lateCounts,
        excludeApprovedLeave: leaveExcluded,
        workloadWarningAssignments: Number(workloadWarn),
      });
      setValue(String(r.defaulterThreshold));
      setLateCounts(r.lateCountsAsAttended !== false);
      setLeaveExcluded(r.excludeApprovedLeave !== false);
      setWorkloadWarn(String(r.workloadWarningAssignments || 6));
      setMsg('Attendance policy saved — every dashboard, report, export and student page now uses it.');
    } catch (ex) { setErr(ex.message); }
  }
  return (
    <div className="card" style={{ marginTop: 16 }}>
      <h3>Attendance Policy &amp; Defaulter Threshold <HelpButton guide="settings" /></h3>
      <p className="muted">Students whose attendance percentage falls below the threshold appear in the Defaulter Report and defaulter exports. The two policy switches change how every percentage in the system is calculated.</p>
      {msg && <div className="success">{msg}</div>}
      {err && <div className="error">{err}</div>}
      <div className="row" style={{ alignItems: 'end' }}>
        <div style={{ maxWidth: 220 }}>
          <label>Defaulter Threshold (%)</label>
          <input type="number" min="1" max="100" value={value} onChange={(e) => setValue(e.target.value)} />
        </div>
        <div style={{ maxWidth: 260 }}>
          <label>Teacher workload warning (assignments)</label>
          <input type="number" min="1" max="100" value={workloadWarn} onChange={(e) => setWorkloadWarn(e.target.value)} />
          <span className="muted" style={{ fontSize: 12.5 }}>Assigning a teacher beyond this many overlapping teaching assignments asks for confirmation first (warning only, never a hard block).</span>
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


/* Phase 10C: owner-approved demo dataset (the college Evening
   timetable) — Super Admin only; the card hides itself for HODs
   because the status endpoint refuses them. Seeding is idempotent
   and runs in phases; removal deletes ONLY demo-marked records. */
function DemoDataCard({ refresh }) {
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [hidden, setHidden] = useState(false);
  async function load() {
    try { setStatus(await api.get('/api/admin/demo-data/status')); }
    catch { setHidden(true); }
  }
  useEffect(() => { load(); }, []);
  if (hidden) return null;
  async function seed() {
    if (!window.confirm('Load the demo dataset (college Evening timetable: departments, subjects, teachers, students, offerings, assignments, timetable + coming lectures)?\n\nSafe to run again — it never duplicates. Take a backup first if this is production.')) return;
    setBusy(true); setErr(''); setMsg('Seeding demo data…');
    try {
      for (const phase of ['academic', 'people', 'offerings', 'assignments']) {
        const r = await api.post('/api/admin/demo-data/seed', { confirm: 'SEED DEMO DATA', phase });
        if (r.errors && r.errors.length) throw new Error(`${phase}: ${r.errors.slice(0, 3).join(' | ')}`);
        setMsg(`Demo seed: ${phase} done…`);
      }
      let offset = 0;
      for (;;) {
        const r = await api.post('/api/admin/demo-data/seed', { confirm: 'SEED DEMO DATA', phase: 'timetable', offset, limit: 50 });
        if (r.errors && r.errors.length) throw new Error(`timetable: ${r.errors.slice(0, 3).join(' | ')}`);
        setMsg(`Demo seed: timetable ${r.nextOffset}/${r.total}…`);
        if (r.done) break;
        offset = r.nextOffset;
      }
      setMsg('Demo dataset loaded. Every demo record is marked and can be removed below.');
      await load();
      if (refresh) refresh();
    } catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  }
  async function remove() {
    if (!window.confirm('Remove ALL demo data?\n\nOnly demo-marked records are deleted (demo teachers/students, offerings, assignments, timetable, generated lectures and their attendance). Real records stay untouched.')) return;
    setBusy(true); setErr(''); setMsg('');
    try {
      const r = await api.post('/api/admin/demo-data/remove', { confirm: 'REMOVE DEMO DATA' });
      const total = Object.values(r.removed || {}).reduce((a, b) => a + b, 0);
      setMsg(`Demo data removed (${total} records). Real data untouched.`);
      await load();
      if (refresh) refresh();
    } catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  }
  const d = status && status.demo;
  return (
    <div className="card" style={{ marginTop: 16 }}>
      <h3>Demo Dataset — College Evening Timetable</h3>
      <p className="muted">
        The BS 5th (2024–28) + BS 7th (2023–27) Evening timetable with demo teachers, demo students,
        subject offerings, teaching assignments and generated lectures, so every feature can be tested.
        Demo teachers sign in as T-901… with password Demo#901… (forced change on first login);
        demo students are rolls 990001… with password Demo#123.
      </p>
      {msg && <div className="success">{msg}</div>}
      {err && <div className="error">{err}</div>}
      {d && (
        <p className="muted">
          {status.seeded ? 'Loaded' : 'Not loaded'} — demo teachers {d.teachers}, students {d.students},
          subjects {d.subjects}, offerings {d.offerings}, assignments {d.teachingAssignments},
          timetable entries {d.timetable}, lectures {d.lectures}.
        </p>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="btn" disabled={busy} onClick={seed}>{busy ? 'Working…' : 'Load / top-up demo data'}</button>
        <button className="btn red" disabled={busy || !(status && status.seeded)} onClick={remove}>Remove demo data</button>
      </div>
    </div>
  );
}

/* Phase 8: WhatsApp attendance alerts (ZapClaw). When a student's
   attendance falls below the defaulter threshold, RollSync sends the
   "shortage" template; at or below 60% it sends the stronger
   "warning" template — at most once per tier per 7 days, and only
   when this card is configured (API key saved) AND switched on. The
   API key is write-only: the server never sends it back, this card
   only ever learns whether one is saved. */
const WA_SHORTAGE_TEMPLATE_TEXT = 'Assalam-o-Alaikum {{1}}, aap ki attendance {{2}}% hai, jo college ki required {{3}}% se kam hai. Baraye meharbani apni hazri behtar karein, warna aap defaulter list me aa sakte hain. — RollSync, Govt. Graduate College Samanabad, Faisalabad';
const WA_WARNING_TEMPLATE_TEXT = 'URGENT — Attendance Warning: {{1}}, aap ki attendance sirf {{2}}% reh gayi hai (required: {{3}}%). Ye khatarnak hadd hai. Fauran apni hazri durust karein aur teacher se rabta karein. — RollSync, Govt. Graduate College Samanabad, Faisalabad';
function WhatsAppAlertsCard() {
  const [enabled, setEnabled] = useState(false);
  const [configured, setConfigured] = useState(false);
  const [apiKey, setApiKey] = useState('');
  const [clearKey, setClearKey] = useState(false);
  const [shortageTemplate, setShortageTemplate] = useState('rollsync_attendance_shortage');
  const [warningTemplate, setWarningTemplate] = useState('rollsync_attendance_warning');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api.get('/api/settings').then((r) => {
      setEnabled(r.whatsappAlertsEnabled === true);
      setConfigured(r.whatsappConfigured === true);
      if (r.whatsappShortageTemplate) setShortageTemplate(r.whatsappShortageTemplate);
      if (r.whatsappWarningTemplate) setWarningTemplate(r.whatsappWarningTemplate);
    }).catch(() => {});
  }, []);
  async function save() {
    setMsg(''); setErr(''); setBusy(true);
    try {
      const body = {
        whatsappAlertsEnabled: enabled,
        whatsappShortageTemplate: shortageTemplate.trim(),
        whatsappWarningTemplate: warningTemplate.trim(),
      };
      if (clearKey) body.whatsappZapclawApiKey = null;
      else if (apiKey.trim()) body.whatsappZapclawApiKey = apiKey.trim();
      const r = await api.post('/api/settings', body);
      setConfigured(r.whatsappConfigured === true);
      setEnabled(r.whatsappAlertsEnabled === true);
      setApiKey(''); setClearKey(false);
      setMsg(r.whatsappConfigured
        ? 'WhatsApp alert settings saved.'
        : 'Settings saved — but no API key is saved yet, so WhatsApp messages will not be sent (the in-app warnings still work).');
    } catch (ex) { setErr(ex.message); }
    finally { setBusy(false); }
  }
  return (
    <div className="card" style={{ marginTop: 16 }}>
      <h3>WhatsApp Attendance Alerts</h3>
      <p className="muted">
        When a student&apos;s attendance falls below the defaulter threshold, RollSync messages him on WhatsApp
        (shortage alert), and again — more strongly — if it reaches 60% or below. At most one message per
        level every 7 days. The in-app warnings work whether or not WhatsApp is configured.
      </p>
      <p>
        Status: {configured
          ? <b style={{ color: 'var(--teal, #0e7a5f)' }}>Configured — API key saved</b>
          : <b style={{ color: '#b3541e' }}>Not configured</b>}
        {configured && !enabled && <span className="muted"> (saved, but the switch below is OFF — nothing will be sent)</span>}
      </p>
      {msg && <div className="success">{msg}</div>}
      {err && <div className="error">{err}</div>}
      <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginTop: 8 }}>
        <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} style={{ marginTop: 3 }} />
        <span><b>Send WhatsApp attendance alerts</b><br /><span className="muted">OFF: no WhatsApp messages are sent, whatever else is configured.</span></span>
      </label>
      <div className="row" style={{ alignItems: 'end', marginTop: 12 }}>
        <div>
          <label>ZapClaw API Key</label>
          <input type="password" value={apiKey} onChange={(e) => { setApiKey(e.target.value); setClearKey(false); }}
            placeholder={configured ? 'Saved — leave blank to keep it' : 'Paste the API key from ZapClaw → API keys'} autoComplete="off" />
          <span className="muted">The key is stored on the server only and is never shown again. {configured && (
            <button type="button" className="btn small" style={{ marginLeft: 6 }} onClick={() => { setClearKey(true); setApiKey(''); }}>Remove saved key</button>)}
            {clearKey && <span> — the saved key will be removed when you save.</span>}</span>
        </div>
      </div>
      <div className="row" style={{ alignItems: 'end', marginTop: 12 }}>
        <div>
          <label>Shortage Template Name (below threshold)</label>
          <input value={shortageTemplate} onChange={(e) => setShortageTemplate(e.target.value)} />
        </div>
        <div>
          <label>Warning Template Name (60% or below)</label>
          <input value={warningTemplate} onChange={(e) => setWarningTemplate(e.target.value)} />
        </div>
        <div style={{ flex: '0 0 auto' }}>
          <button className="btn amber" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save WhatsApp Settings'}</button>
        </div>
      </div>
      <div style={{ marginTop: 14 }}>
        <p className="muted" style={{ marginBottom: 6 }}>
          <b>Before messages can go out</b>, create these two templates in ZapClaw (WhatsApp → Templates) with
          exactly the names above and wait for Meta&apos;s approval. Variables: {'{{1}}'} = student name,
          {'{{2}}'} = attendance %, {'{{3}}'} = required %. Messages are sent <b>from the MALAC WhatsApp number
          +92 323 6016684</b> (the connected WhatsApp Business account). The ZapClaw free plan includes
          500 messages/month — the once-per-level-per-week rule keeps usage low.
        </p>
        <label>Shortage template text</label>
        <div className="muted" style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '8px 10px', marginBottom: 8 }}>{WA_SHORTAGE_TEMPLATE_TEXT}</div>
        <label>Warning template text</label>
        <div className="muted" style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '8px 10px' }}>{WA_WARNING_TEMPLATE_TEXT}</div>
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
  { kind: 'shifts', label: 'Shifts' },
  { kind: 'subjects', label: 'Subjects' },
  { kind: 'groups', label: 'Class Groups' },
  { kind: 'rooms', label: 'Rooms' },
  { kind: 'periodTemplates', label: 'Period Templates' },
];
const TEMPLATE_DAY_LABELS = { standard: 'Mon to Thu (standard)', friday: 'Friday', examination: 'Examination', special: 'Special' };
function AcademicStructure({ data, refresh }) {
  const [kind, setKind] = useState('departments');
  const blankForm = { name: '', department: '', code: '', programme: '', programmes: [], semester: '', typicalSemester: '', session: '', teacherId: '', creditHours: '', theoryHours: '', practicalHours: '', subjectType: 'Theory', shift: '', rollFrom: '', rollTo: '', type: 'Classroom', dayType: 'standard', periods: [{ number: 1, start: '08:00', end: '08:50' }] };
  const [form, setForm] = useState(blankForm);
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
  const blank = blankForm;

  function switchKind(k) { setKind(k); setEditingId(''); setForm(blank); setMsg(''); setErr(''); setOnlyUnassigned(false); }
  function startEdit(r) {
    setEditingId(r.id);
    setForm({
      ...blankForm,
      name: r.name || '', department: r.department || '', code: r.code || '',
      programme: r.programme || '', programmes: Array.isArray(r.programmes) ? r.programmes : (r.programme ? [r.programme] : []),
      semester: r.semester || '', typicalSemester: r.typicalSemester || r.semester || '',
      session: r.session || '', teacherId: r.teacherId || '',
      creditHours: r.creditHours ?? '', theoryHours: r.theoryHours ?? '', practicalHours: r.practicalHours ?? '',
      subjectType: r.subjectType || 'Theory', shift: r.shift || '',
      rollFrom: r.rollFrom ?? '', rollTo: r.rollTo ?? '',
      type: r.type || 'Classroom', dayType: r.dayType || 'standard',
      periods: Array.isArray(r.periods) && r.periods.length ? r.periods.map((x) => ({ ...x })) : blankForm.periods,
    });
    setMsg(''); setErr('');
  }
  async function submit(e) {
    e.preventDefault();
    setMsg(''); setErr(''); setBusy(true);
    try {
      const payload = { ...form, periods: (form.periods || []).map((x) => ({ number: Number(x.number), start: x.start, end: x.end })) };
      if (editingId) { await api.put(`/api/academic/${kind}/${editingId}`, payload); setMsg(`"${form.name}" updated.`); }
      else { await api.post(`/api/academic/${kind}`, payload); setMsg(`"${form.name}" added.`); }
      setEditingId(''); setForm(blank);
      refresh();
    } catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  }
  async function setActive(r, active) {
    setMsg(''); setErr('');
    /* Phase 7 (G-04): BEFORE deactivating, fetch the dependency
       counts and confirm with them named — history is always kept,
       but the Admin sees the impact first. Applies to every kind,
       subjects included. */
    if (!active) {
      try {
        const depRes = await api.get(`/api/academic/${kind}/${r.id}/dependencies`);
        const deps = depRes.dependencies || depRes || {};
        const nStudents = deps.students ?? deps.studentCount ?? 0;
        const nLectures = deps.lectures ?? deps.lectureCount ?? 0;
        const extra = Object.entries(deps)
          .filter(([k, v]) => !['students', 'studentCount', 'lectures', 'lectureCount'].includes(k) && typeof v === 'number' && v > 0)
          .map(([k, v]) => `${v} ${k}`);
        const kindLabel = { departments: 'department', programmes: 'programme', sessions: 'session', semesters: 'semester', subjects: 'subject', shifts: 'shift', groups: 'class group', rooms: 'room', periodTemplates: 'period template' }[kind] || 'record';
        const detail = [`${nStudents} students`, `${nLectures} lectures`, ...extra].join(' and ');
        if (!window.confirm(`This ${kindLabel} has ${detail} on record. Deactivate anyway? History is kept.`)) return;
      } catch (ex) { setErr(ex.message); return; }
    }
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
      <h3>Academic Structure <HelpButton guide="academic" /></h3>
      <p className="muted">Departments, programmes, sessions, semesters, shifts, subjects, class groups, rooms and period templates are managed here — registration forms, filters and reports read these records. Deactivate a value that is no longer offered; it stays on historical records and is never deleted.</p>
      <div className="tabs">
        {ACADEMIC_KIND_META.map((m) => (
          <button key={m.kind} className={kind === m.kind ? 'active' : ''} onClick={() => switchKind(m.kind)}>{m.label}</button>
        ))}
      </div>
      {msg && <div className="success">{msg}</div>}
      {err && <div className="error">{err}</div>}
      <form onSubmit={submit}>
        <div className="row">
          <div><label>Name</label><input value={form.name} onChange={(e) => set('name', e.target.value)} required
            placeholder={kind === 'groups' ? 'e.g. 1-3' : kind === 'rooms' ? 'e.g. 24' : kind === 'periodTemplates' ? 'e.g. Evening — Mon to Thu' : kind === 'shifts' ? 'e.g. Evening' : ''} /></div>
          {kind === 'subjects' && (
            <>
              <div><label>Department</label>
                <select value={form.department} onChange={(e) => setForm((f) => ({ ...f, department: e.target.value, programmes: [] }))} required>
                  <option value="">Select…</option>
                  {lists.departments.map((d) => <option key={d} value={d}>{d}</option>)}
                </select></div>
              <div><label>Code</label><input value={form.code} onChange={(e) => set('code', e.target.value)} placeholder="e.g. CIT-601" /></div>
              <div><label>Subject Type</label>
                <select value={form.subjectType} onChange={(e) => set('subjectType', e.target.value)}>
                  {['Theory', 'Practical', 'Both'].map((x) => <option key={x} value={x}>{x}</option>)}
                </select></div>
              <div><label>Credit Hours</label><input type="number" min="0" max="30" step="0.5" value={form.creditHours} onChange={(e) => set('creditHours', e.target.value)} placeholder="e.g. 3" /></div>
              <div><label>Theory Hours</label><input type="number" min="0" max="30" step="0.5" value={form.theoryHours} onChange={(e) => set('theoryHours', e.target.value)} /></div>
              <div><label>Practical Hours</label><input type="number" min="0" max="30" step="0.5" value={form.practicalHours} onChange={(e) => set('practicalHours', e.target.value)} /></div>
              <div><label>Typical Semester (optional)</label>
                <select value={form.typicalSemester} onChange={(e) => set('typicalSemester', e.target.value)}>
                  <option value="">—</option>
                  {lists.semesters.map((x) => <option key={x} value={x}>{x}</option>)}
                </select>
                <div className="muted" style={{ fontSize: 12 }}>Only a hint — the same subject can be taught in a different semester to another batch.</div></div>
              <div><label>Assigned Teacher</label>
                <select value={form.teacherId} onChange={(e) => set('teacherId', e.target.value)}>
                  <option value="">No teacher assigned</option>
                  {(data.teachers || []).map((t) => <option key={t.teacherId} value={t.teacherId}>{t.name} ({t.teacherId}){t.active === false ? ' — deactivated' : ''}</option>)}
                </select></div>
              <div style={{ flexBasis: '100%' }}><label>Programmes this subject applies to</label>
                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                  {programmesForDepartment(data, form.department).map((prog) => (
                    <label key={prog} style={{ display: 'inline-flex', gap: 6, alignItems: 'center', fontWeight: 400 }}>
                      <input type="checkbox" checked={form.programmes.includes(prog)}
                        onChange={(e) => set('programmes', e.target.checked ? [...form.programmes, prog] : form.programmes.filter((x) => x !== prog))} /> {prog}
                    </label>
                  ))}
                  {!form.department && <span className="muted">Choose a department first.</span>}
                  {form.department && programmesForDepartment(data, form.department).length === 0 && <span className="muted">No programmes assigned to this department yet.</span>}
                </div></div>
            </>
          )}
          {kind === 'groups' && (
            <>
              <div><label>Department</label>
                <select value={form.department} onChange={(e) => setForm((f) => ({ ...f, department: e.target.value, programme: '' }))} required>
                  <option value="">Select…</option>
                  {lists.departments.map((d) => <option key={d} value={d}>{d}</option>)}
                </select></div>
              <div><label>Programme</label>
                <select value={form.programme} onChange={(e) => set('programme', e.target.value)}>
                  <option value="">All programmes</option>
                  {programmesForDepartment(data, form.department).map((d) => <option key={d} value={d}>{d}</option>)}
                </select></div>
              <div><label>Session</label>
                <select value={form.session} onChange={(e) => set('session', e.target.value)}>
                  <option value="">All sessions</option>
                  {lists.sessions.map((d) => <option key={d} value={d}>{d}</option>)}
                </select></div>
              <div><label>Semester</label>
                <select value={form.semester} onChange={(e) => set('semester', e.target.value)}>
                  <option value="">All semesters</option>
                  {lists.semesters.map((d) => <option key={d} value={d}>{d}</option>)}
                </select></div>
              <div><label>Shift</label>
                <select value={form.shift} onChange={(e) => set('shift', e.target.value)}>
                  <option value="">All shifts</option>
                  {lists.shifts.map((d) => <option key={d} value={d}>{d}</option>)}
                </select></div>
              <div><label>Roll No. From (optional)</label><input type="number" min="0" value={form.rollFrom} onChange={(e) => set('rollFrom', e.target.value)} placeholder="e.g. 232838" /></div>
              <div><label>Roll No. To (optional)</label><input type="number" min="0" value={form.rollTo} onChange={(e) => set('rollTo', e.target.value)} placeholder="e.g. 232860" /></div>
            </>
          )}
          {kind === 'rooms' && (
            <div><label>Room Type</label>
              <select value={form.type} onChange={(e) => set('type', e.target.value)}>
                {['Classroom', 'Lab', 'Hall', 'Other'].map((x) => <option key={x} value={x}>{x}</option>)}
              </select></div>
          )}
          {kind === 'periodTemplates' && (
            <>
              <div><label>Day Type</label>
                <select value={form.dayType} onChange={(e) => set('dayType', e.target.value)}>
                  {Object.entries(TEMPLATE_DAY_LABELS).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
                </select></div>
              <div><label>Shift</label>
                <select value={form.shift} onChange={(e) => set('shift', e.target.value)}>
                  <option value="">Any shift</option>
                  {lists.shifts.map((d) => <option key={d} value={d}>{d}</option>)}
                </select></div>
              <div style={{ flexBasis: '100%' }}>
                <label>Periods — like the paper timetable (number, start, end)</label>
                {(form.periods || []).map((per, i) => (
                  <div key={i} className="row" style={{ alignItems: 'end', marginBottom: 6 }}>
                    <div><label>Period No.</label><input type="number" min="1" max="30" value={per.number}
                      onChange={(e) => set('periods', form.periods.map((x, j) => (j === i ? { ...x, number: e.target.value } : x)))} /></div>
                    <div><label>Start</label><input type="time" value={per.start}
                      onChange={(e) => set('periods', form.periods.map((x, j) => (j === i ? { ...x, start: e.target.value } : x)))} /></div>
                    <div><label>End</label><input type="time" value={per.end}
                      onChange={(e) => set('periods', form.periods.map((x, j) => (j === i ? { ...x, end: e.target.value } : x)))} /></div>
                    <button type="button" className="btn small red" onClick={() => set('periods', form.periods.filter((_, j) => j !== i))} disabled={form.periods.length <= 1}>Remove</button>
                  </div>
                ))}
                <button type="button" className="btn small" onClick={() => {
                  const last = form.periods[form.periods.length - 1] || { number: 0, end: '08:00' };
                  set('periods', [...form.periods, { number: Number(last.number || 0) + 1, start: last.end || '08:00', end: last.end || '08:50' }]);
                }}>+ Add period</button>
              </div>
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
      <table><thead><tr><th>Name</th>{kind === 'subjects' && <><th>Department</th><th>Code</th><th>Type</th><th>Hours (Cr/Th/Pr)</th><th>Programmes</th><th>Typical Sem.</th><th>Assigned Teacher</th></>}{kind === 'programmes' && <th>Department</th>}{kind === 'groups' && <><th>Class</th><th>Roll Range</th></>}{kind === 'rooms' && <th>Type</th>}{kind === 'periodTemplates' && <><th>Day Type</th><th>Shift</th><th>Periods</th></>}<th>Status</th><th>Actions</th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.id} style={r.active === false ? { opacity: 0.65 } : {}}>
            <td><b>{r.name}</b></td>
            {kind === 'subjects' && <><td>{r.department}</td><td>{r.code || '—'}</td><td>{r.subjectType || 'Theory'}</td><td>{[r.creditHours, r.theoryHours, r.practicalHours].map((v) => (v === null || v === undefined ? '—' : v)).join(' / ')}</td><td>{(Array.isArray(r.programmes) && r.programmes.length ? r.programmes.join(', ') : r.programme) || '—'}</td><td>{r.typicalSemester || r.semester || '—'}</td>
              <td>{!r.teacherId
                ? <span className="chip absent">No teacher assigned</span>
                : (() => { const t = teacherById(r.teacherId); return t
                    ? (t.active === false ? <span className="chip absent">{t.name} — deactivated</span> : <span>{t.name} ({t.teacherId})</span>)
                    : <span className="chip absent">Unknown teacher ({r.teacherId})</span>; })()}</td></>}
            {kind === 'programmes' && <td>{r.department || <span className="chip warn">No department assigned</span>}</td>}
            {kind === 'groups' && <><td>{[r.department, r.programme, r.session, r.semester && `${r.semester} Sem`, r.shift].filter(Boolean).join(' · ') || '—'}</td><td>{r.rollFrom !== null && r.rollFrom !== undefined ? `${r.rollFrom} – ${r.rollTo ?? '…'}` : '—'}</td></>}
            {kind === 'rooms' && <td>{r.type || 'Classroom'}</td>}
            {kind === 'periodTemplates' && <><td>{TEMPLATE_DAY_LABELS[r.dayType] || r.dayType || '—'}</td><td>{r.shift || 'Any'}</td><td>{(r.periods || []).map((x) => `${x.number}: ${x.start}–${x.end}`).join(' · ') || '—'}</td></>}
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

/* Phase 7 (G-09): System Health — the storage endpoint's view of the
   database: mode, legacy flag, document vs collection counts, the
   storage-migration stamp and the demo-reset state. Read-only. */
function SystemHealthCard() {
  const [info, setInfo] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function load() {
    setBusy(true); setErr('');
    try { setInfo(await api.get('/api/admin/storage')); }
    catch (ex) { setErr(ex.message); }
    finally { setBusy(false); }
  }
  useEffect(() => { load(); }, []);
  const countsRows = (obj) => {
    if (!obj || typeof obj !== 'object') return [];
    return Object.entries(obj).filter(([, v]) => typeof v === 'number' || typeof v === 'string');
  };
  const mig = info && info.storageMigration ? info.storageMigration : null;
  return (
    <div className="card" style={{ marginTop: 16 }}>
      <h3>System Health</h3>
      <p className="muted">How the data is stored right now — the hybrid document/collection layout and the storage migration state. Read-only.</p>
      {err && <div className="error">{err}</div>}
      {!info && !err && <p className="muted">Loading…</p>}
      {info && (
        <table><tbody>
          <tr><td style={{ width: 220 }}><b>Database mode</b></td><td>{String(info.mode ?? info.dbMode ?? info.storageMode ?? '—')}</td></tr>
          <tr><td><b>Legacy storage</b></td><td>{info.legacy ? 'Yes — reading the legacy document arrays' : 'No'}</td></tr>
          <tr><td><b>Demo reset</b></td><td>{info.demoReset ? 'Enabled' : 'Disabled'}</td></tr>
          <tr><td><b>Storage migration</b></td><td>{mig ? <>{mig.verified ? 'Verified' : 'Not verified'}{mig.at ? ` • ${String(mig.at).slice(0, 16).replace('T', ' ')}` : ''}</> : '—'}</td></tr>
          {/* Phase 9A: last reported backup outcome + age. A failure —
              or no successful backup for over 36 hours — is flagged so
              a silently failing backup job cannot go unnoticed. */}
          <tr><td><b>Last backup</b></td><td>{(() => {
            const b = info.backupStatus;
            if (!b || !b.lastAt) return 'No backup report received yet';
            const when = String(b.lastAt).slice(0, 16).replace('T', ' ');
            const ageH = Math.max(0, Math.round((Date.now() - new Date(b.lastAt).getTime()) / 3600000));
            const stale = !b.lastSuccessAt || (Date.now() - new Date(b.lastSuccessAt).getTime()) > 36 * 3600000;
            return (
              <>
                {b.lastStatus === 'success' ? '✅ Completed' : '⚠️ FAILED'} • {when} ({ageH}h ago)
                {b.lastMethod ? ` • ${b.lastMethod}` : ''}
                {b.lastStatus === 'failure' && b.lastError ? <><br /><span className="muted">{b.lastError}</span></> : null}
                {stale && b.lastStatus === 'success' ? <><br /><span className="muted">⚠️ No successful backup in over 36 hours — check the backup job.</span></> : null}
              </>
            );
          })()}</td></tr>
          {countsRows(info.documentCounts || info.document).map(([k, v]) => (
            <tr key={`doc-${k}`}><td><b>Document — {k}</b></td><td>{v}</td></tr>
          ))}
          {countsRows(info.collectionCounts || info.collections).map(([k, v]) => (
            <tr key={`col-${k}`}><td><b>Collection — {k}</b></td><td>{v}</td></tr>
          ))}
          {info.documentCount != null && <tr><td><b>Document records</b></td><td>{info.documentCount}</td></tr>}
          {info.collectionCount != null && <tr><td><b>Collection records</b></td><td>{info.collectionCount}</td></tr>}
        </tbody></table>
      )}
      <div style={{ marginTop: 10 }}>
        <button className="btn small ghost" onClick={load} disabled={busy}>{busy ? 'Refreshing…' : '↻ Refresh'}</button>
      </div>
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
      <DemoDataCard refresh={refresh} />
      <WhatsAppAlertsCard />
      <SystemHealthCard />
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
/* Phase 7 (G-01): Holidays — Admin-managed college holidays. Adding
   one can auto-cancel that date's scheduled lectures (the server
   reports how many); deactivating a holiday keeps it on record.
   Admin only — this card renders inside the Timetable screen. */
function HolidaysCard() {
  const [holidays, setHolidays] = useState(null);
  const [form, setForm] = useState({ date: '', name: '' });
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function load() {
    try { const r = await api.get('/api/holidays'); setHolidays(Array.isArray(r) ? r : (r.holidays || [])); }
    catch (ex) { setErr(ex.message); setHolidays([]); }
  }
  useEffect(() => { load(); }, []);
  async function add(e) {
    e.preventDefault();
    setMsg(''); setErr(''); setBusy(true);
    try {
      const r = await api.post('/api/holidays', { date: form.date, name: form.name.trim() });
      const auto = r.autoCancelled != null ? r.autoCancelled : (r.generation && r.generation.cancelled) || 0;
      setMsg(`Holiday "${form.name.trim()}" added for ${form.date}.${auto ? ` ${auto} scheduled lecture(s) were auto-cancelled.` : ''}`);
      setForm({ date: '', name: '' });
      load();
    } catch (ex) { setErr(ex.message); }
    finally { setBusy(false); }
  }
  async function setHolidayActive(h, active) {
    setMsg(''); setErr('');
    try {
      await api.put(`/api/holidays/${h.id}`, { active });
      setMsg(`Holiday "${h.name}" ${active ? 'reactivated' : 'deactivated'}.`);
      load();
    } catch (ex) { setErr(ex.message); }
  }
  return (
    <div className="card" style={{ marginTop: 16 }}>
      <h3>Holidays</h3>
      <p className="muted">College holidays — no lectures are generated on a holiday, and adding one auto-cancels that date's still-scheduled lectures (lectures already held are never touched).</p>
      {msg && <div className="success">{msg}</div>}
      {err && <div className="error">{err}</div>}
      <form onSubmit={add}>
        <div className="row" style={{ alignItems: 'end' }}>
          <div style={{ maxWidth: 220 }}><label>Date</label>
            <input type="date" value={form.date} onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} required /></div>
          <div><label>Holiday name</label>
            <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="e.g. Eid-ul-Fitr" required /></div>
          <div style={{ flex: '0 0 auto' }}>
            <button className="btn amber" disabled={busy}>{busy ? 'Adding…' : 'Add Holiday'}</button>
          </div>
        </div>
      </form>
      {holidays === null ? <p className="muted" style={{ marginTop: 10 }}>Loading…</p> : (
        <div className="tbl-wrap" style={{ marginTop: 12 }}>
          <table><thead><tr><th>Date</th><th>Holiday</th><th>Status</th><th></th></tr></thead>
            <tbody>{holidays.map((h) => (
              <tr key={h.id} style={h.active === false ? { opacity: 0.6 } : {}}>
                <td style={{ whiteSpace: 'nowrap' }}>{h.date}</td>
                <td>{h.name}</td>
                <td>{h.active === false ? <span className="chip none">Inactive</span> : <span className="chip present">Active</span>}</td>
                <td>{h.active === false
                  ? <button type="button" className="btn small green" onClick={() => setHolidayActive(h, true)}>Reactivate</button>
                  : <button type="button" className="btn small red" onClick={() => setHolidayActive(h, false)}>Deactivate</button>}</td>
              </tr>))}
            </tbody></table>
        </div>
      )}
      {holidays && holidays.length === 0 && <p className="muted">No holidays recorded yet.</p>}
    </div>
  );
}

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
    session: lists.sessions[0] || '', semester: SEMESTER_VALUES[0], shift: lists.shifts[0] || SHIFTS[0],
    subject: subjectNames[0] || '', teacherId: teachers[0] ? teachers[0].teacherId : '',
    groupId: '', period: '',
    day: 'Monday', days: ['Monday', 'Tuesday', 'Wednesday'], startTime: '09:00', endTime: '10:00', room: '',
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
  /* Owner field rule (date sheet columns): Group and Period are
     their own fields. Period 7-10 fills the college Evening times
     (Mon-Thu / Friday differ on the sheet); times stay editable. */
  const groupChoices = form ? lists.groups.filter((g) =>
    g.department === form.department && g.programme === form.programme
    && g.session === form.session && g.semester === form.semester && g.shift === form.shift) : [];
  /* Period options come from the Admin-editable period templates
     (owner structure: Morning 1st-6th, Evening 1st-3rd). */
  const periodTemplateFor = (shift, day) => lists.periodTemplates.find((t) =>
    t.shift === shift && t.dayType === (day === 'Friday' ? 'friday' : 'standard'))
    || lists.periodTemplates.find((t) => t.shift === shift);
  const periodOptions = form ? ((periodTemplateFor(form.shift, form.day) || {}).periods || []) : [];
  const onPeriod = (period) => {
    const hit = periodOptions.find((x) => String(x.number) === String(period));
    if (!hit) { set({ period }); return; }
    set({ period, startTime: hit.start, endTime: hit.end });
  };
  const onDay = (day) => {
    const tpl = periodTemplateFor(form.shift, day);
    const hit = tpl && (tpl.periods || []).find((x) => String(x.number) === String(form.period));
    if (!hit) { set({ day }); return; }
    set({ day, startTime: hit.start, endTime: hit.end });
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
      if (editing === 'new') {
        /* Owner day-block pattern: one subject added once for its
           whole block (Mon-Wed / Thu-Sat). One entry per selected
           day; Friday gets Friday period timings. */
        const days = (form.days && form.days.length ? form.days : [form.day]);
        let created = 0; let gen = null;
        for (const day of days) {
          const tpl = periodTemplateFor(form.shift, day);
          const hit = tpl && (tpl.periods || []).find((x) => String(x.number) === String(form.period));
          const body = { ...form, day, ...(hit ? { startTime: hit.start, endTime: hit.end } : {}) };
          delete body.days; delete body.period;
          const r = await api.post('/api/timetable', body);
          created += 1; gen = r.generation;
        }
        setMsg(`Timetable entr${created === 1 ? 'y' : 'ies'} saved for ${days.join(', ')}.${genNote(gen)}`);
      } else {
        const body = { ...form }; delete body.days; delete body.period;
        const r = await api.put(`/api/timetable/${editing}`, body);
        setMsg(`Timetable entry saved.${genNote(r.generation)}`);
      }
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
    <>
    <div className="card">
      <h3>Timetable <HelpButton guide="timetable" /></h3>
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
              <select value={form.shift} onChange={(e) => set({ shift: e.target.value, groupId: '' })}>{academicLists(data).shifts.map((d) => <option key={d} value={d}>{d}</option>)}</select></div>
            <div><label>Group</label>
              <select value={form.groupId || ''} onChange={(e) => set({ groupId: e.target.value })}>
                <option value="">Whole class</option>
                {groupChoices.map((g) => <option key={g.id} value={g.id}>Group {g.name}</option>)}
                {form.groupId && !groupChoices.some((g) => g.id === form.groupId) && (
                  <option value={form.groupId}>Group {form.groupName || form.groupId}</option>
                )}
              </select></div>
          </div>
          <div className="row" style={{ alignItems: 'end' }}>
            <div><label>Subject</label>
              <select value={form.subject} onChange={(e) => onSubject(e.target.value)}>{[...new Set([...subjectChoices, form.subject].filter(Boolean))].map((d) => {
                const rec = subjectRecords.find((x) => x.name === d && x.department === form.department) || subjectRecords.find((x) => x.name === d);
                const label = rec && rec.code && rec.code !== d ? `${rec.code} — ${d}` : d;
                return <option key={d} value={d}>{label}</option>;
              })}</select></div>
            <div><label>Teacher</label>
              <select value={form.teacherId} onChange={(e) => set({ teacherId: e.target.value })}>{teachers.map((t) => <option key={t.teacherId} value={t.teacherId}>{t.name} ({t.teacherId}){t.active === false ? ' — deactivated' : ''}</option>)}</select></div>
            {editing === 'new' ? (
              <div style={{ flex: 2 }}><label>Days (day-block)</label>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  <button type="button" className="btn small ghost" onClick={() => set({ days: ['Monday', 'Tuesday', 'Wednesday'] })}>Mon–Wed</button>
                  <button type="button" className="btn small ghost" onClick={() => set({ days: ['Thursday', 'Friday', 'Saturday'] })}>Thu–Sat</button>
                  <button type="button" className="btn small ghost" onClick={() => set({ days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'] })}>Mon–Fri</button>
                  {TT_DAYS.slice(0, 6).map((d) => (
                    <label key={d} style={{ display: 'inline-flex', gap: 4, alignItems: 'center', fontWeight: 400 }}>
                      <input type="checkbox" checked={(form.days || []).includes(d)}
                        onChange={(e) => set({ days: e.target.checked
                          ? [...(form.days || []), d]
                          : (form.days || []).filter((x) => x !== d) })} />
                      {d.slice(0, 3)}
                    </label>
                  ))}
                </div>
                <span className="muted" style={{ fontSize: 12.5 }}>Evening pattern: Mon–Wed one set of subjects, Thu–Sat the next set. Friday uses Friday timings automatically.</span>
              </div>
            ) : (
              <div><label>Day</label>
                <select value={form.day} onChange={(e) => onDay(e.target.value)}>{TT_DAYS.map((d) => <option key={d} value={d}>{d}</option>)}</select></div>
            )}
            <div><label>Period</label>
              <select value={form.period || ''} onChange={(e) => onPeriod(e.target.value)}>
                <option value="">Custom time</option>
                {periodOptions.map((x) => <option key={x.number} value={x.number}>Period {x.number} ({x.start}–{x.end})</option>)}
              </select></div>
            <div><label>Start Time</label>
              <input type="time" value={form.startTime} onChange={(e) => set({ startTime: e.target.value })} /></div>
            <div><label>End Time</label>
              <input type="time" value={form.endTime} onChange={(e) => set({ endTime: e.target.value })} /></div>
            <div><label>Room (optional)</label>
              <input value={form.room} onChange={(e) => set({ room: e.target.value })} placeholder="e.g. 24" list="rollsync-rooms" />
              <datalist id="rollsync-rooms">{lists.rooms.map((r) => <option key={r.id} value={r.name}>{r.type}</option>)}</datalist></div>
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
                <option value="">Select…</option>{academicLists(data).shifts.map((d) => <option key={d} value={d}>{d}</option>)}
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
          const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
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
              <td>{e.department}<br /><span className="muted">{e.programme} · {e.session} · Sem {e.semester} · {e.shift}{e.groupName ? ` · Group ${e.groupName}` : ''}</span></td>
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
    <HolidaysCard />
    </>
  );
}

/* Phase 8 (Part 2): HOD (Head of Department) admin accounts — visible
   ONLY to the root Super Admin (the sidebar item is filtered in
   App.jsx and every route below is requireSuperAdmin on the server).
   An HOD holds FULL admin rights; only admin-account management is
   root-only. Accounts are never deleted — deactivation is the only
   removal. The section also carries the forgot-password approvals
   (Addendum 1): approving a request shows the one-time code ONCE,
   here, for the Super Admin to hand to the HOD. */
function HodManagement({ data }) {
  const [admins, setAdmins] = useState(null);
  const [requests, setRequests] = useState([]);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [form, setForm] = useState({ name: '', loginId: '', department: '', password: '' });
  const [newPw, setNewPw] = useState({});
  const [editId, setEditId] = useState('');
  const [editForm, setEditForm] = useState({ name: '', department: '' });
  const [issued, setIssued] = useState(null); // { code, name, loginId, expiresAt } — shown once
  const departments = academicLists(data).departments;

  async function load() {
    try {
      const [a, r] = await Promise.all([api.get('/api/admins'), api.get('/api/admin-reset-requests')]);
      setAdmins(a.admins || []);
      setRequests(r.requests || []);
    } catch (ex) { setErr(ex.message); }
  }
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function createHod(e) {
    e.preventDefault();
    setMsg(''); setErr('');
    try {
      const r = await api.post('/api/admins', form);
      setMsg(`HOD account created for ${r.admin.name} (${r.admin.loginId}) — he/she signs in with the initial password and must set a new one at first login.`);
      setForm({ name: '', loginId: '', department: '', password: '' });
      load();
    } catch (ex) { setErr(ex.message); }
  }

  async function resetPassword(a) {
    const pw = (newPw[a.loginId] || '').trim();
    if (!pw) { setErr(`Type a new password for ${a.name} first.`); return; }
    setMsg(''); setErr('');
    try {
      await api.post(`/api/admins/${a.id}/reset-password`, { password: pw });
      setMsg(`Password reset for ${a.name} (${a.loginId}) — he/she logs in with the new password and must replace it at login. All his/her sessions were signed out.`);
      setNewPw((m) => ({ ...m, [a.loginId]: '' }));
      load();
    } catch (ex) { setErr(ex.message); }
  }

  async function toggleActive(a) {
    setMsg(''); setErr('');
    if (a.active !== false) {
      if (!window.confirm(`Deactivate HOD "${a.name}" (${a.loginId})?\n\nHe/she will be logged out everywhere and cannot log in until reactivated. His/her history stays untouched.`)) return;
    }
    try {
      await api.post(`/api/admins/${a.id}/${a.active === false ? 'reactivate' : 'deactivate'}`, {});
      setMsg(a.active === false ? `${a.name} (${a.loginId}) reactivated.` : `${a.name} (${a.loginId}) deactivated — all sessions signed out.`);
      load();
    } catch (ex) { setErr(ex.message); }
  }

  function startEdit(a) {
    setEditId(a.id);
    setEditForm({ name: a.name, department: a.department || '' });
    setMsg(''); setErr('');
  }
  async function saveEdit(a) {
    setMsg(''); setErr('');
    try {
      const r = await api.put(`/api/admins/${a.id}`, editForm);
      setMsg(`Saved — ${r.admin.name} (${r.admin.loginId}), home department ${r.admin.department || '—'}.`);
      setEditId('');
      load();
    } catch (ex) { setErr(ex.message); }
  }

  async function decide(r, action) {
    setMsg(''); setErr('');
    try {
      if (action === 'approve') {
        const res = await api.post(`/api/admin-reset-requests/${r.id}/approve`, {});
        setIssued({ code: res.code, name: res.name, loginId: res.loginId, expiresAt: res.expiresAt });
        setMsg(`Request approved for ${res.name} (${res.loginId}). Give him/her the code below — it is shown only once and expires in 30 minutes.`);
      } else {
        if (!window.confirm(`Reject the password reset request from ${r.name} (${r.loginId})?`)) return;
        await api.post(`/api/admin-reset-requests/${r.id}/reject`, {});
        setMsg(`Request from ${r.name} (${r.loginId}) rejected.`);
      }
      load();
    } catch (ex) { setErr(ex.message); }
  }

  const pending = requests.filter((r) => r.status === 'pending');
  const decided = requests.filter((r) => r.status !== 'pending');

  return (
    <div>
      <div className="card">
        <h3>Manage HODs — {admins ? admins.filter((a) => a.role === 'hod').length : '…'} <HelpButton guide="hods" /></h3>
        <p className="muted">An <b>HOD (Head of Department)</b> is a <b>full admin</b> — the whole panel, all departments, all reports — exactly like you. The only thing an HOD cannot do is manage admin accounts: creating, editing, deactivating or resetting HODs, and approving password-reset requests, stays with the Super Admin alone. Accounts are never deleted — deactivation keeps their history.</p>
        {msg && <div className="success">{msg}</div>}
        {err && <div className="error">{err}</div>}
        <div className="tbl-wrap">
          <table><thead><tr><th>Name</th><th>Login ID</th><th>Role</th><th>Home Department</th><th>Status</th><th>Last Login</th><th>Reset Password</th><th>Actions</th></tr></thead>
            <tbody>{(admins || []).map((a) => (
              <React.Fragment key={a.id}>
                <tr>
                  <td><b>{a.name}</b></td><td>{a.loginId || a.id}</td>
                  <td>{a.role === 'superadmin' ? <b>Super Admin</b> : 'HOD'}</td>
                  <td>{a.department || '—'}</td>
                  <td>{a.active === false ? <span style={{ color: 'var(--red, #c0392b)' }}><b>Deactivated</b></span> : <span style={{ color: 'var(--green, #1e8449)' }}><b>Active</b></span>}</td>
                  <td>{a.lastLogin ? new Date(a.lastLogin).toLocaleString([], { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'Never'}</td>
                  <td>{a.role === 'superadmin' ? <span className="muted">—</span> : (
                    <span style={{ display: 'flex', gap: 6 }}>
                      <input type="text" placeholder="New password" value={newPw[a.loginId] || ''}
                        onChange={(e) => setNewPw((m) => ({ ...m, [a.loginId]: e.target.value }))} />
                      <button className="btn small amber" onClick={() => resetPassword(a)}>Reset</button>
                    </span>
                  )}</td>
                  <td>{a.role === 'superadmin' ? <span className="muted">Root account</span> : (
                    <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button className="btn small ghost" onClick={() => (editId === a.id ? setEditId('') : startEdit(a))}>Edit</button>
                      <button className={`btn small ${a.active === false ? 'amber' : 'red'}`} onClick={() => toggleActive(a)}>{a.active === false ? 'Reactivate' : 'Deactivate'}</button>
                    </span>
                  )}</td>
                </tr>
                {editId === a.id && (
                  <tr><td colSpan={8}>
                    <div className="row" style={{ alignItems: 'end' }}>
                      <div><label>Name</label>
                        <input value={editForm.name} onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))} /></div>
                      <div><label>Home Department</label>
                        <select value={editForm.department} onChange={(e) => setEditForm((f) => ({ ...f, department: e.target.value }))}>
                          <option value="">Select a department…</option>
                          {departments.map((d) => <option key={d} value={d}>{d}</option>)}
                        </select></div>
                      <button className="btn small amber" onClick={() => saveEdit(a)}>Save</button>
                      <button className="btn small ghost" onClick={() => setEditId('')}>Cancel</button>
                    </div>
                  </td></tr>
                )}
              </React.Fragment>
            ))}</tbody>
          </table>
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h3>Add HOD</h3>
        <p className="muted">The HOD signs in from the same Admin login with his Login ID. The initial password is temporary — he must set his own at first login.</p>
        <form onSubmit={createHod}>
          <div className="row" style={{ alignItems: 'end' }}>
            <div><label>Full Name</label>
              <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="e.g. Prof. Imran Sheikh" required /></div>
            <div><label>Login ID</label>
              <input value={form.loginId} onChange={(e) => setForm((f) => ({ ...f, loginId: e.target.value }))} placeholder="e.g. hod-it" required /></div>
            <div><label>Home Department</label>
              <select value={form.department} onChange={(e) => setForm((f) => ({ ...f, department: e.target.value }))} required>
                <option value="">Select a department…</option>
                {departments.map((d) => <option key={d} value={d}>{d}</option>)}
              </select></div>
            <div><label>Initial Password (at least 6 characters)</label>
              <input type="text" value={form.password} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} placeholder="Temporary password" required minLength={6} /></div>
            <button className="btn amber">Add HOD</button>
          </div>
        </form>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h3>Password Reset Requests — {pending.length} pending</h3>
        <p className="muted">An HOD who forgets his password requests a reset from the login screen. Nothing is reset on request alone — <b>your approval</b> issues a one-time code (30 minutes, single use) that is shown to you once, here, to hand to the HOD.</p>
        {issued && (
          <div className="success" style={{ marginBottom: 10 }}>
            One-time reset code for <b>{issued.name} ({issued.loginId})</b>: <b style={{ fontSize: 20, letterSpacing: 2 }}>{issued.code}</b>
            <br />Valid until {new Date(issued.expiresAt).toLocaleString([], { hour: '2-digit', minute: '2-digit', day: '2-digit', month: 'short' })}. It will not be shown again — if it is lost, reject/ignore this request and ask the HOD to request a new one.
            <div style={{ marginTop: 6 }}><button className="btn small ghost" onClick={() => setIssued(null)}>Dismiss</button></div>
          </div>
        )}
        {pending.length === 0 && decided.length === 0 && <p className="muted">No reset requests yet.</p>}
        {pending.length > 0 && (
          <div className="tbl-wrap">
            <table><thead><tr><th>HOD</th><th>Login ID</th><th>Requested</th><th>Decide</th></tr></thead>
              <tbody>{pending.map((r) => (
                <tr key={r.id}>
                  <td><b>{r.name}</b></td><td>{r.loginId}</td>
                  <td>{new Date(r.requestedAt).toLocaleString([], { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</td>
                  <td><span style={{ display: 'flex', gap: 6 }}>
                    <button className="btn small amber" onClick={() => decide(r, 'approve')}>Approve &amp; Show Code</button>
                    <button className="btn small red" onClick={() => decide(r, 'reject')}>Reject</button>
                  </span></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
        {decided.length > 0 && (
          <div className="tbl-wrap" style={{ marginTop: 10 }}>
            <table><thead><tr><th>HOD</th><th>Login ID</th><th>Status</th><th>Decided</th></tr></thead>
              <tbody>{decided.map((r) => (
                <tr key={r.id}>
                  <td>{r.name}</td><td>{r.loginId}</td>
                  <td style={{ textTransform: 'capitalize' }}>{r.status}</td>
                  <td>{r.decidedAt ? new Date(r.decidedAt).toLocaleString([], { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export default function AdminPortal({ data, refresh, tab = 'dashboard', preset = null, goTo, admin }) {
  const [epoch, setEpoch] = useState(0);
  const [msg, setMsg] = useState('');
  /* Phase 8 (Part 2): an admin flagged mustChangePassword (a newly
     created HOD, or one the Super Admin reset) lands on — and stays
     on — the change-password screen until a successful change clears
     it, exactly like the teacher gate. The server enforces the same
     rule on every protected route; this screen is its client face. */
  const [pwChanged, setPwChanged] = useState(false);
  const mustChange = !pwChanged && !!(admin && admin.mustChangePassword);
  if (mustChange) {
    return (
      <div>
        <div className="error" style={{ marginBottom: 12 }}>Your password must be changed before continuing — please set a new password below.</div>
        <ChangePassword onChanged={() => {
          setPwChanged(true);
          try {
            const s = JSON.parse(localStorage.getItem('qattend_session') || 'null');
            if (s && s.admin) { s.admin.mustChangePassword = false; localStorage.setItem('qattend_session', JSON.stringify(s)); }
          } catch { /* the in-memory state above already cleared the gate for this session */ }
          if (refresh) refresh();
        }} />
      </div>
    );
  }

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
      {tab === 'hods' && <HodManagement data={data} />}
      {tab === 'register' && <Register data={data} refresh={refresh} role="admin" preset={preset} />}
      {tab === 'lectures' && <LecturesView data={data} />}
      {tab === 'timetable' && <TimetableManager data={data} />}
      {tab === 'cards' && <QrCards data={data} refresh={refresh} />}
      {tab === 'offerings' && <OfferingsSection data={data} refresh={refresh} goTo={goTo} />}
      {tab === 'teaching' && <TeachingAssignmentsSection data={data} preset={preset} />}
      {tab === 'news' && <NewsSection isAdmin />}
      {tab === 'reports' && <ReportsCenter data={data} />}
      {tab === 'leaves' && <Leaves approverName="Super Admin" isAdmin data={data} />}
      {tab === 'settings' && <Settings onReset={resetDemo} msg={msg} data={data} refresh={refresh} />}
    </div>
  );
}
