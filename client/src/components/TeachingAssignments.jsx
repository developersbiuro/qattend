import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';

/* Phase 10C: Teaching Assignments — the dead-simple flow the owner
   asked for: pick a Teacher, pick a Subject Offering (subject + exact
   class, searchable by code/class), pick dates, Save. The offering
   already carries department/programme/session/semester/shift/group,
   so nothing else needs typing. Legacy checkbox scopes keep working
   alongside these assignments (dual operation, union scope). */

export function TeachingAssignmentsSection({ data, preset = null }) {
  const [rows, setRows] = useState(null);
  const [offerings, setOfferings] = useState([]);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [search, setSearch] = useState('');
  const [offeringSearch, setOfferingSearch] = useState('');
  const [form, setForm] = useState({
    teacherId: '', offeringId: preset?.offeringId || '',
    startDate: '', endDate: '', status: 'Active',
  });

  const teachers = useMemo(
    () => (data.teachers || []).filter((t) => t.active !== false)
      .slice().sort((a, b) => String(a.name).localeCompare(String(b.name))),
    [data.teachers],
  );

  async function load() {
    try {
      const [a, o] = await Promise.all([
        api.get('/api/teaching-assignments'),
        api.get('/api/offerings'),
      ]);
      setRows(a.assignments || []);
      setOfferings((o.offerings || []).filter((x) => x.active !== false));
    } catch (ex) { setErr(ex.message); setRows([]); }
  }
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (preset?.offeringId) setForm((f) => ({ ...f, offeringId: preset.offeringId }));
  }, [preset?.offeringId]);

  const offeringOptions = offerings.filter((o) => {
    if (!offeringSearch.trim()) return true;
    const needle = offeringSearch.trim().toLowerCase();
    return `${o.subjectCode || ''} ${o.subjectName} ${o.department} ${o.classLabel}`.toLowerCase().includes(needle);
  });
  const selectedOffering = offerings.find((o) => o.id === form.offeringId) || null;

  async function save(e, workloadOverride = false) {
    if (e) e.preventDefault();
    setBusy(true); setErr(''); setMsg('');
    const payload = {
      teacherId: form.teacherId, offeringId: form.offeringId,
      startDate: form.startDate || null, endDate: form.endDate || null,
      status: form.status, workloadOverride,
    };
    try {
      if (editingId) await api.put(`/api/teaching-assignments/${editingId}`, payload);
      else await api.post('/api/teaching-assignments', payload);
      setMsg(editingId ? 'Teaching assignment updated.' : 'Teacher assigned. Pick the next teacher/offering, or check the list below.');
      setEditingId(null);
      setForm((f) => ({ ...f, teacherId: '', offeringId: '', startDate: '', endDate: '', status: 'Active' }));
      await load();
    } catch (ex) {
      if (ex.code === 'WORKLOAD_WARNING' || /Workload warning/.test(ex.message || '')) {
        if (window.confirm(`${ex.message}\n\nAssign anyway?`)) {
          setBusy(false);
          return save(null, true);
        }
      } else setErr(ex.message);
    } finally { setBusy(false); }
    return undefined;
  }

  function edit(a) {
    setEditingId(a.id);
    setErr(''); setMsg('');
    setForm({
      teacherId: a.teacherId, offeringId: a.offeringId,
      startDate: a.startDate || '', endDate: a.endDate || '',
      status: a.active === false ? 'Inactive' : 'Active',
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function toggleActive(a) {
    const action = a.active === false ? 'reactivate' : 'deactivate';
    if (!window.confirm(`${action === 'deactivate' ? 'Deactivate' : 'Reactivate'} ${a.teacherName} → ${a.subjectLabel} (${a.classLabel})? History is preserved either way.`)) return;
    setBusy(true); setErr(''); setMsg('');
    try {
      await api.post(`/api/teaching-assignments/${a.id}/${action}`, {});
      setMsg(`Teaching assignment ${action}d.`);
      await load();
    } catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  }

  const shown = (rows || []).filter((a) => {
    if (!search.trim()) return true;
    const needle = search.trim().toLowerCase();
    return `${a.teacherName} ${a.teacherId} ${a.subjectCode || ''} ${a.subjectName} ${a.department} ${a.classLabel}`
      .toLowerCase().includes(needle);
  });

  return (
    <div>
      <div className="card">
        <h3>{editingId ? 'Edit Teaching Assignment' : 'Assign Teacher'}</h3>
        <p className="muted">
          Teacher → Subject Offering → dates → Save. The offering already knows the subject and the exact
          class (programme, session, semester, shift, group), so there is nothing else to fill in.
          A teacher must belong to the offering&apos;s department.
        </p>
        {err && <div className="error" style={{ marginBottom: 10 }}>{err}</div>}
        {msg && <div className="success" style={{ marginBottom: 10 }}>{msg}</div>}
        <form onSubmit={save}>
          <div className="row">
            <div style={{ flex: 2 }}>
              <label>1. Teacher</label>
              <select value={form.teacherId} onChange={(e) => setForm({ ...form, teacherId: e.target.value })} required>
                <option value="">Select teacher…</option>
                {teachers.map((t) => (
                  <option key={t.teacherId} value={t.teacherId}>
                    {t.name} ({t.teacherId}) — {t.department}
                  </option>
                ))}
              </select>
            </div>
            <div style={{ flex: 2 }}>
              <label>Search offerings (code / subject / class)</label>
              <input value={offeringSearch} onChange={(e) => setOfferingSearch(e.target.value)} placeholder="e.g. CIT-650 or BS-IT 7th" />
            </div>
          </div>
          <div className="row">
            <div style={{ flex: 3 }}>
              <label>2. Subject offering (subject + class)</label>
              <select value={form.offeringId} onChange={(e) => setForm({ ...form, offeringId: e.target.value })} required>
                <option value="">Select offering…</option>
                {offeringOptions.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.subjectCode ? `${o.subjectCode} — ` : ''}{o.subjectName} · {o.department} · {o.classLabel}
                  </option>
                ))}
                {form.offeringId && !offeringOptions.some((o) => o.id === form.offeringId) && selectedOffering && (
                  <option value={selectedOffering.id}>
                    {selectedOffering.subjectCode ? `${selectedOffering.subjectCode} — ` : ''}{selectedOffering.subjectName} · {selectedOffering.classLabel}
                  </option>
                )}
              </select>
              {offerings.length === 0 && (
                <div className="muted" style={{ fontSize: 13, marginTop: 6 }}>
                  No active subject offerings yet — add them under Subject Offerings first, then assign teachers here.
                </div>
              )}
              {selectedOffering && (
                <div className="muted" style={{ fontSize: 13, marginTop: 6 }}>
                  Class: <b>{selectedOffering.department} · {selectedOffering.classLabel}</b>
                </div>
              )}
            </div>
            <div>
              <label>3. Start date (optional)</label>
              <input type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
            </div>
            <div>
              <label>End date (optional)</label>
              <input type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
            </div>
            <div>
              <label>Status</label>
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                <option>Active</option>
                <option>Inactive</option>
              </select>
            </div>
          </div>
          <div style={{ marginTop: 14, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="submit" className="btn" disabled={busy || !form.teacherId || !form.offeringId}>
              {editingId ? 'Save assignment' : 'Assign Teacher'}
            </button>
            {editingId && (
              <button type="button" className="btn ghost" onClick={() => {
                setEditingId(null);
                setForm({ teacherId: '', offeringId: '', startDate: '', endDate: '', status: 'Active' });
              }}>Cancel edit</button>
            )}
          </div>
        </form>
      </div>

      <div className="card">
        <h3>Teaching Assignments{rows ? ` — ${shown.length}${shown.length !== rows.length ? ` of ${rows.length}` : ''}` : ''}</h3>
        <div className="row" style={{ marginBottom: 10 }}>
          <div>
            <label>Search</label>
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Teacher, subject code or class…" />
          </div>
        </div>
        {rows === null && <p className="muted">Loading…</p>}
        {rows !== null && rows.length === 0 && (
          <p className="muted">
            No teaching assignments yet. Assign the first teacher above — the old checkbox class scopes
            keep working in parallel, so nobody loses access while you add these.
          </p>
        )}
        {rows !== null && rows.length > 0 && shown.length === 0 && <p className="muted">No assignments match this search.</p>}
        {shown.length > 0 && (
          <div className="tbl-wrap">
            <table>
              <thead>
                <tr><th>Teacher</th><th>Subject</th><th>Class</th><th>Period</th><th>Status</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {shown.map((a) => (
                  <tr key={a.id} style={a.active === false ? { opacity: 0.55 } : undefined}>
                    <td><b>{a.teacherName}</b><div className="muted" style={{ fontSize: 12 }}>{a.teacherId}{a.demoData ? ' · demo' : ''}</div></td>
                    <td><b>{a.subjectLabel}</b></td>
                    <td>{a.department}<div className="muted" style={{ fontSize: 12 }}>{a.classLabel}</div></td>
                    <td>{a.startDate || a.endDate ? `${a.startDate || '…'} → ${a.endDate || '…'}` : '—'}</td>
                    <td>{a.active === false ? 'Inactive' : 'Active'}{a.workloadOverride ? <div className="muted" style={{ fontSize: 12 }}>workload override</div> : null}</td>
                    <td>
                      <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button type="button" className="btn small ghost" onClick={() => edit(a)}>Edit</button>
                        <button type="button" className="btn small ghost" disabled={busy} onClick={() => toggleActive(a)}>
                          {a.active === false ? 'Reactivate' : 'Deactivate'}
                        </button>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
