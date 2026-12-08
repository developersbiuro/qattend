import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { qrTextForStudent } from '../api.js';
import { COLLEGE_EMBLEM } from '../assets/collegeEmblem.js';

// ID card that mirrors the real college card: royal-navy band with the
// college emblem, light-blue photo box, centred serif details, QR on the
// right and a faint emblem watermark behind the details.
export default function QrCard({ student }) {
  const p = student;
  const isTeacher = !p.collegeRoll && !!p.teacherId;
  const [qr, setQr] = useState('');
  useEffect(() => {
    const text = isTeacher
      ? [
          'SMART ATTENDANCE',
          'TEACHER',
          `Name: ${p.name}`,
          `Teacher ID: ${p.teacherId}`,
          `Department: ${p.department}`,
          `Shift: ${p.shift}`,
          `Code: QR-${p.teacherId}`,
        ].join(' | ')
      : qrTextForStudent(p);
    QRCode.toDataURL(text, { width: 220, margin: 1 })
      .then(setQr)
      .catch(() => setQr(''));
  }, [p, isTeacher]);

  const initials = p.name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  return (
    <div className="idcard">
      <div className="head">
        <img className="emblem" src={COLLEGE_EMBLEM} alt="College emblem" />
        <div className="htxt">
          <div className="t1">GOVT. POSTGRADUATE COLLEGE</div>
          <div className="t2">Samanabad Faisalabad</div>
        </div>
      </div>
      <div className="body">
        <img className="wm" src={COLLEGE_EMBLEM} alt="" aria-hidden="true" />
        <div className="phcol">
          <div className="photo">{initials}</div>
        </div>
        <div className="info">
          <div className="nm">{p.name}</div>
          {isTeacher ? (
            <>
              <div className="v"><span className="lab">Teacher ID</span>{p.teacherId}</div>
              <div className="v">{p.department}</div>
              <div className="v">{p.shift}</div>
            </>
          ) : (
            <>
              <div className="v">{p.collegeRoll}</div>
              <div className="v"><span className="lab">GC Roll</span>{p.gcRoll}</div>
              <div className="v">{p.department}</div>
              <div className="v">{p.session}</div>
              <div className="v">{p.shift}</div>
            </>
          )}
        </div>
        <div className="qr">
          {qr ? <img src={qr} alt="QR code" /> : <div className="muted">QR…</div>}
          <div className="cap">SCAN FOR ATTENDANCE</div>
        </div>
      </div>
      <div className="foot">
        <span className="auth">Issuing Authority</span>
        <span className="brand">QAttend • Smart Attendance</span>
      </div>
    </div>
  );
}
