/* "WhatsApp par bhejein" — official wa.me click-to-chat only.
   Owner decision (2026-12-11): no templates, no automation. Whoever
   is logged in (Admin / HOD / Teacher) taps the button, THEIR OWN
   WhatsApp opens with the message prefilled, and they press Send —
   the message goes from their own number. The separate ZapClaw
   template alerts in Settings are untouched by this. */

/* Normalize a Pakistani mobile number to international digits for
   wa.me: 03xx-xxxxxxx / 03xxxxxxxxx / +92 3xx xxxxxxx / 923xx… all
   become 923xxxxxxxxx. Returns '' when the number cannot be a valid
   Pakistani mobile (wrong length, landline, junk) so the button can
   disable itself instead of opening a dead chat. */
export function normalizePkPhone(raw) {
  let d = String(raw ?? '').replace(/\D/g, '');
  if (d.startsWith('0092')) d = d.slice(2); // 0092… → 92…
  if (d.startsWith('0')) d = `92${d.slice(1)}`; // 03xx… → 923xx…
  else if (d.length === 10 && d.startsWith('3')) d = `92${d}`; // 3xxxxxxxxx
  // Valid PK mobile: country 92 + 10 digits starting with 3.
  if (!/^923\d{9}$/.test(d)) return '';
  return d;
}

export function waMeLink(phone, message) {
  const num = normalizePkPhone(phone);
  if (!num) return '';
  const text = String(message ?? '').trim();
  return `https://wa.me/${num}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}

/* Name of whoever is logged in, for the message signature. Reads the
   same stored session the app shell uses; '' when unknown. */
export function senderName() {
  try {
    const s = JSON.parse(localStorage.getItem('qattend_session') || 'null');
    if (!s) return '';
    const who = s.type === 'teacher' ? s.teacher : s.type === 'admin' ? s.admin : null;
    return (who && who.name) || '';
  } catch { return ''; }
}

const sign = (sender) => (sender ? `\n— ${sender}, Govt. Graduate College Samanabad, Faisalabad` : '\n— Govt. Graduate College Samanabad, Faisalabad');

/* Shortage / defaulter message (Reports → Defaulters). */
export function shortageMessage({ studentName, percentage, threshold, sender }) {
  const pct = percentage != null ? `${percentage}%` : '';
  const req = threshold != null ? `${threshold}%` : '75%';
  return `Assalam-o-Alaikum ${studentName || ''}, aap ki attendance ${pct} hai, jo college ki required ${req} se kam hai. Baraye meharbani apni hazri behtar karein, warna aap defaulter list me aa sakte hain.${sign(sender)}`;
}

/* Generic contact message (Student Register / roster). */
export function contactMessage({ studentName, sender }) {
  return `Assalam-o-Alaikum ${studentName || ''}, main college se rabta kar raha hun. Baraye meharbani is message ka jawab dein.${sign(sender)}`;
}

/* Leave decision message (Leave Requests). */
export function leaveMessage({ studentName, status, fromDate, toDate, sender }) {
  const period = fromDate && toDate ? ` (${fromDate} se ${toDate})` : '';
  if (status === 'Approved') {
    return `Assalam-o-Alaikum ${studentName || ''}, aap ki leave application${period} approve ho gayi hai.${sign(sender)}`;
  }
  if (status === 'Rejected') {
    return `Assalam-o-Alaikum ${studentName || ''}, aap ki leave application${period} approve nahi ho saki. Tafseel ke liye college aa kar rabta karein.${sign(sender)}`;
  }
  return `Assalam-o-Alaikum ${studentName || ''}, aap ki leave application${period} ke baray me rabta kar raha hun.${sign(sender)}`;
}
