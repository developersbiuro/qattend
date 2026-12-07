import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { qrTextForStudent } from '../api.js';

// ID card that mirrors the real college card: navy header, red border,
// photo-initials box, student details and a real QR with the full data inside.
export default function QrCard({ student }) {
  const [qr, setQr] = useState('');
  useEffect(() => {
    QRCode.toDataURL(qrTextForStudent(student), { width: 220, margin: 1 })
      .then(setQr)
      .catch(() => setQr(''));
  }, [student]);

  const initials = student.name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  return (
    <div className="idcard">
      <div className="head">
        <div className="t1">GOVT. POSTGRADUATE COLLEGE</div>
        <div className="t2">Samanabad Faisalabad</div>
        <div className="brand">QAttend — Smart Attendance System</div>
      </div>
      <div className="body">
        <div>
          <div className="photo">{initials}</div>
          <div style={{ textAlign: 'center', marginTop: 4 }}>
            <span className="badge-shift">{student.shift}</span>
          </div>
        </div>
        <div className="info">
          <div className="nm">{student.name}</div>
          <table>
            <tbody>
              <tr><td><b>College Roll</b></td><td>{student.collegeRoll}</td></tr>
              <tr><td><b>GC Roll</b></td><td>{student.gcRoll}</td></tr>
              <tr><td><b>Department</b></td><td>{student.department}</td></tr>
              <tr><td><b>Session</b></td><td>{student.session}</td></tr>
              <tr><td><b>Phone</b></td><td>{student.phone}</td></tr>
            </tbody>
          </table>
        </div>
        <div className="qr">
          {qr ? <img src={qr} alt="QR code" /> : <div className="muted">QR…</div>}
          <div style={{ fontSize: 10, fontWeight: 700 }}>SCAN FOR ATTENDANCE</div>
        </div>
      </div>
      <div className="foot">
        <span>Student ID Card</span>
        <span>Issuing Authority</span>
      </div>
    </div>
  );
}
