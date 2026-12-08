import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { qrTextForStudent } from '../api.js';
import { COLLEGE_EMBLEM } from '../assets/collegeEmblem.js';

// ID card that mirrors the real college card: royal-navy band with the
// college emblem, light-blue photo box, centred serif details, QR on the
// right and a very faint emblem watermark behind the details. The card
// keeps the real card's landscape proportions and scales as ONE unit
// (all inner sizes are in cqw — see .idcard-wrap in styles.css), so no
// text inside it ever wraps.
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
  // Long names step down one size instead of ever wrapping (see .nm-* rules).
  const nmCls = p.name.length > 22 ? 'nm nm-xl' : p.name.length > 17 ? 'nm nm-long' : 'nm';
  return (
    <div className="idcard-wrap">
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
          <div className={nmCls}>{p.name}</div>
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
        </div>
      </div>
      <div className="foot">
        <span className="auth">Issuing Authority</span>
        <span className="sign" aria-hidden="true">
          <svg viewBox="0 0 110 34" fill="none">
            <path d="M6 26 C10 10 16 4 18 10 C20 16 12 24 16 18 C22 9 30 8 36 14 C41 19 44 10 52 9 C58 8 56 16 64 15 C72 14 74 8 82 10 C88 11 86 18 94 16 L104 13"
              stroke="#1b2a4a" strokeWidth="2.2" strokeLinecap="round" />
            <path d="M4 30 C34 33 76 32 106 27"
              stroke="#1b2a4a" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </span>
      </div>
    </div>
    </div>
  );
}
