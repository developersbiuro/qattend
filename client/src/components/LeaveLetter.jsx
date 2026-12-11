import React from 'react';
import { formatPkPhone } from '../phone.js';

// The formal leave application letter (international standard format).
// Used in the Teacher / Super Admin leave view and when a student prints
// his own submitted application from the Student Portal.
export default function LeaveLetter({ leave: l, footerExtra = null }) {
  return (
    <div className="leave-app">
      <div className="la-head">
        <div className="t1">GOVT. POSTGRADUATE COLLEGE — SAMANABAD, FAISALABAD</div>
        <div className="t2">LEAVE APPLICATION</div>
      </div>
      <table>
        <tbody>
          <tr><td className="k">Applicant Name</td><td><b>{l.studentName}</b></td></tr>
          <tr><td className="k">Roll / ID</td><td>College Roll No: {l.collegeRoll} • GC Roll No: {l.gcRoll || '—'}</td></tr>
          <tr><td className="k">Department</td><td>{l.department || '—'}</td></tr>
          <tr><td className="k">Session / Shift</td><td>{l.session || '—'} • {l.shift || '—'}</td></tr>
          <tr><td className="k">Semester</td><td>{l.semester || '—'}</td></tr>
          <tr><td className="k">Leave Type</td><td>{l.leaveType || 'Other'}</td></tr>
          <tr><td className="k">Leave Period</td><td>{l.fromDate} to {l.toDate} — <b>{l.totalDays || 1} day{(l.totalDays || 1) > 1 ? 's' : ''}</b></td></tr>
          <tr><td className="k">Contact (during leave)</td><td>{formatPkPhone(l.contact) || '—'}</td></tr>
          <tr><td className="k">Date of Application</td><td>{l.appliedOn}</td></tr>
        </tbody>
      </table>
      <div className="la-reason"><b>Reason:</b> {l.reason}{l.reasonDetail ? ` — ${l.reasonDetail}` : ''}</div>
      <div className="la-sign">
        <div className="sig-name">{l.signedBy || l.studentName}</div>
        <div className="sig-line">Signature of the Applicant</div>
        <div className="sig-note">
          Electronically signed by {l.signedBy || l.studentName}
          {l.signedAt ? ` on ${new Date(l.signedAt).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}` : ` on ${l.appliedOn}`}
        </div>
      </div>
      {/* Print only: blank lines — the student writes the date and signs by hand after printing. */}
      <div className="la-sign-print">
        <span>Date: ____________________</span>
        <span>Signature: ____________________</span>
      </div>
      <div className="la-foot">
        <span>
          <b>Status:</b>{' '}
          <span className={`chip ${l.status === 'Approved' ? 'present' : l.status === 'Rejected' ? 'absent' : 'leave'}`}>{l.status}</span>
          {l.decidedBy && <span className="muted"> — by {l.decidedBy}</span>}
        </span>
        {footerExtra}
      </div>
    </div>
  );
}
