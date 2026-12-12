import React, { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';

/* Student photo (owner 2026-12-12): OPTIONAL everywhere. Browse a
   JPG/PNG, preview it, and the browser compresses it to passport
   size (300x375 JPEG) before upload so the free database stays
   small. Used by the register form, the edit form and the
   student's own profile. */
export function compressPhoto(file) {
  return new Promise((resolve, reject) => {
    if (!['image/jpeg', 'image/png'].includes(file.type)) {
      reject(new Error('Sirf JPG ya PNG photo chalegi — please choose a JPG/PNG image.'));
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      reject(new Error('Photo 8 MB se bari hai — please choose a smaller photo.'));
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const W = 300; const H = 375; const ratio = W / H;
      let sw = img.width; let sh = img.height;
      if (sw / sh > ratio) sw = Math.round(sh * ratio); else sh = Math.round(sw / ratio);
      const sx = Math.round((img.width - sw) / 2);
      const sy = Math.round((img.height - sh) / 2);
      const canvas = document.createElement('canvas');
      canvas.width = W; canvas.height = H;
      canvas.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, W, H);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
      resolve({
        fileName: file.name.replace(/\.[^.]+$/, '') + '.jpg',
        dataBase64: dataUrl.split(',')[1],
        preview: dataUrl,
      });
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Photo parhi nahi gayi — please try another JPG/PNG.')); };
    img.src = url;
  });
}

/* Browse + preview picker. value = { fileName, dataBase64, preview }
   or null. Optional: leaving it empty is always fine. */
export function PhotoPicker({ value, onChange, label = 'Student Photo (optional)' }) {
  const inputRef = useRef(null);
  const [err, setErr] = useState('');
  async function pick(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setErr('');
    try { onChange(await compressPhoto(file)); }
    catch (ex) { setErr(ex.message); }
  }
  return (
    <div>
      <label>{label}</label>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{
          width: 72, height: 90, borderRadius: 10, overflow: 'hidden', flex: '0 0 auto',
          background: '#dbeafe', border: '1px solid var(--line, #dde3ec)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          color: '#1e40af', fontSize: 11, textAlign: 'center', padding: 4,
        }}>
          {value && value.preview
            ? <img src={value.preview} alt="Student photo preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            : 'No photo'}
        </div>
        <div>
          <input ref={inputRef} type="file" accept="image/jpeg,image/png" style={{ display: 'none' }} onChange={pick} />
          <button type="button" className="btn small" onClick={() => inputRef.current && inputRef.current.click()}>
            {value ? 'Photo Badlein (Browse)' : 'Photo Browse Karen'}
          </button>
          {value && (
            <button type="button" className="btn small ghost" style={{ marginLeft: 6 }} onClick={() => onChange(null)}>Remove</button>
          )}
          <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
            JPG/PNG, passport size. Optional hai — photo na ho to student apne portal se khud upload kar sakta hai.
          </div>
          {err && <div className="error" style={{ marginTop: 4 }}>{err}</div>}
        </div>
      </div>
    </div>
  );
}

/* Fetch a student's stored photo (authorized route). Returns a
   dataUrl or '' — placeholder/initials show until a photo exists. */
export function useStudentPhoto(student) {
  const [src, setSrc] = useState('');
  const id = student && student.id;
  const has = !!(student && student.hasPhoto);
  const stamp = student && student.photoUpdatedAt;
  useEffect(() => {
    let live = true;
    if (!id || !has) { setSrc(''); return undefined; }
    api.get(`/api/students/${id}/photo`)
      .then((r) => { if (live) setSrc(r.dataUrl || ''); })
      .catch(() => { if (live) setSrc(''); });
    return () => { live = false; };
  }, [id, has, stamp]);
  return src;
}

export function StudentAvatar({ student, size = 40 }) {
  const src = useStudentPhoto(student);
  const initials = String(student.name || '?').split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  return (
    <span style={{
      width: size, height: size, borderRadius: '50%', overflow: 'hidden', flex: '0 0 auto',
      background: '#dbeafe', color: '#1e40af', display: 'inline-flex',
      alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: size * 0.36,
      verticalAlign: 'middle', marginRight: 8,
    }}>
      {src ? <img src={src} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : initials}
    </span>
  );
}
