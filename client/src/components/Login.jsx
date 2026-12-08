import React, { useState } from 'react';
import { api } from '../api.js';
import { COLLEGE_EMBLEM } from '../assets/collegeEmblem.js';

export default function Login({ onLogin }) {
  const [mode, setMode] = useState('teacher');
  const [teacherId, setTeacherId] = useState('');
  const [password, setPassword] = useState('');
  const [collegeRoll, setCollegeRoll] = useState('');
  const [gcRoll, setGcRoll] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (mode === 'admin') {
        const r = await api.post('/api/auth/admin-login', { adminId: teacherId, password });
        onLogin({ type: 'admin', admin: r.admin, token: r.token });
      } else if (mode === 'teacher') {
        const r = await api.post('/api/auth/teacher-login', { teacherId, password });
        onLogin({ type: 'teacher', teacher: r.teacher, token: r.token });
      } else {
        const r = await api.post('/api/auth/student-login', { collegeRoll, gcRoll });
        onLogin({ type: 'student', student: r.student, token: r.token });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-wrap">
      <form className="login-card" onSubmit={submit}>
        <div className="logo">
          <img className="emblem-img" src={COLLEGE_EMBLEM} alt="College emblem" />
          <div className="q">Roll<span>Sync</span></div>
          <div className="muted">Smart Attendance System</div>
          <div className="muted">Government Graduate College Samanabad, Faisalabad</div>
        </div>

        <div className="tabs" style={{ justifyContent: 'center' }}>
          <button type="button" className={mode === 'teacher' ? 'active' : ''} onClick={() => setMode('teacher')}>Teacher Login</button>
          <button type="button" className={mode === 'student' ? 'active' : ''} onClick={() => setMode('student')}>Student Login</button>
          <button type="button" className={mode === 'admin' ? 'active' : ''} onClick={() => setMode('admin')}>Super Admin</button>
        </div>

        {error && <div className="error">{error}</div>}

        {mode === 'student' ? (
          <>
            <label>College Roll No</label>
            <input value={collegeRoll} onChange={(e) => setCollegeRoll(e.target.value)} placeholder="e.g. 232838" required />
            <label>GC Roll No</label>
            <input value={gcRoll} onChange={(e) => setGcRoll(e.target.value)} placeholder="e.g. 113536" required />
            <p className="muted">Students log in with both roll numbers — no password.</p>
          </>
        ) : (
          <>
            <label>{mode === 'admin' ? 'Super Admin ID' : 'Teacher ID'}</label>
            <input value={teacherId} onChange={(e) => setTeacherId(e.target.value)} placeholder={mode === 'admin' ? 'e.g. admin' : 'e.g. T-101'} required />
            <label>Password</label>
            <div className="pw-wrap">
              <input type={showPassword ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Your password" required />
              <button type="button" className="pw-toggle" onClick={() => setShowPassword((s) => !s)} aria-label={showPassword ? 'Hide password' : 'Show password'} title={showPassword ? 'Hide password' : 'Show password'}>
                {showPassword ? (
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" /><line x1="1" y1="1" x2="23" y2="23" /></svg>
                ) : (
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></svg>
                )}
              </button>
            </div>
            {mode === 'admin' && <p className="muted">Super Admin has full control over the whole college — all departments, teachers and reports.</p>}
          </>
        )}

        <button className="btn amber" style={{ width: '100%', marginTop: 14 }} disabled={busy}>
          {busy ? 'Please wait…' : 'Login'}
        </button>

        <div className="demo-box">
          <b>Demo logins</b>
          <br />Teacher: <b>T-101</b> / <b>Ayesha#101</b> (also T-102 / Bilal#102, T-103 / Fatima#103)
          <br />Student: College Roll <b>232838</b> + GC Roll <b>113536</b> (Muhammad Abdullah)
          <br />Super Admin: <b>admin</b> / <b>Admin#123</b>
        </div>
      </form>
    </div>
  );
}
