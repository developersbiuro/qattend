import React, { useEffect, useState } from 'react';
import { api } from './api.js';
import Login from './components/Login.jsx';
import TeacherPortal from './components/TeacherPortal.jsx';
import AdminPortal from './components/AdminPortal.jsx';
import StudentPortal from './components/StudentPortal.jsx';

const KEY = 'qattend_session';

export default function App() {
  const [session, setSession] = useState(() => {
    try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; }
  });
  const [data, setData] = useState({ students: [], teachers: [], subjects: [] });

  const refresh = () => api.get('/api/bootstrap').then(setData).catch(() => {});
  useEffect(() => { if (session) refresh(); }, [session]);

  function onLogin(s) {
    localStorage.setItem(KEY, JSON.stringify(s));
    setSession(s);
  }
  function logout() {
    localStorage.removeItem(KEY);
    setSession(null);
  }

  if (!session) return <Login onLogin={onLogin} />;

  const who = session.type === 'teacher' ? session.teacher : session.type === 'admin' ? session.admin : session.student;
  const roleLabel = session.type === 'teacher' ? `Teacher • ${who.teacherId}` : session.type === 'admin' ? 'Super Admin — Full Control' : `Student • ${who.collegeRoll}`;
  return (
    <div>
      <div className="topbar no-print">
        <div>
          <div className="brand">Roll<span>Sync</span></div>
          <div className="sub">Smart Attendance System — Govt. Graduate College Samanabad, Faisalabad</div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div><b>{who.name}</b> <span className="sub">({roleLabel})</span></div>
          <button className="btn small amber" style={{ marginTop: 4 }} onClick={logout}>Logout</button>
        </div>
      </div>
      <div className="container">
        {session.type === 'teacher' && <TeacherPortal teacher={session.teacher} data={data} refresh={refresh} />}
        {session.type === 'admin' && <AdminPortal data={data} refresh={refresh} />}
        {session.type === 'student' && <StudentPortal student={session.student} />}
      </div>
    </div>
  );
}
