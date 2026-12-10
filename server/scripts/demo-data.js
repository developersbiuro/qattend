#!/usr/bin/env node
/* Phase 10C demo dataset CLI — loads / inspects / removes the
   owner-approved college Evening timetable demo data through the
   Super-Admin-only API (same endpoints as Settings → Demo Dataset).
   Idempotent and resumable: re-running seed tops up without
   duplicating; removal deletes ONLY demo-marked records.

   Usage:
     node server/scripts/demo-data.js status
     node server/scripts/demo-data.js seed
     node server/scripts/demo-data.js remove
   Env:
     ROLLSYNC_BASE           default https://rollsync.malac.pp.ua
     ROLLSYNC_ADMIN_PASSWORD Super Admin password (required for seed/remove;
                             status too). Never hardcode it here.
   ALWAYS take a verified backup first (server/scripts/backup.js). */
'use strict';

const BASE = (process.env.ROLLSYNC_BASE || 'https://rollsync.malac.pp.ua').replace(/\/$/, '');
const PASSWORD = process.env.ROLLSYNC_ADMIN_PASSWORD || '';

async function call(method, path, token, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status}: ${data.error || 'request failed'}`);
  return data;
}

async function main() {
  const cmd = process.argv[2] || 'status';
  if (!['status', 'seed', 'remove'].includes(cmd)) {
    console.error('Usage: node server/scripts/demo-data.js <status|seed|remove>');
    process.exit(2);
  }
  if (!PASSWORD) {
    console.error('Set ROLLSYNC_ADMIN_PASSWORD (Super Admin password) in the environment first.');
    process.exit(2);
  }
  const login = await call('POST', '/api/auth/admin-login', null, { loginId: 'admin', password: PASSWORD });
  const token = login.token;
  if (cmd === 'status') {
    console.log(JSON.stringify(await call('GET', '/api/admin/demo-data/status', token), null, 2));
    return;
  }
  if (cmd === 'remove') {
    const r = await call('POST', '/api/admin/demo-data/remove', token, { confirm: 'REMOVE DEMO DATA' });
    console.log('Removed:', JSON.stringify(r.removed, null, 2));
    console.log('Retained (still referenced):', JSON.stringify(r.retained || [], null, 2));
    console.log('Demo counts now:', JSON.stringify(r.demo, null, 2));
    return;
  }
  for (const phase of ['academic', 'people', 'offerings', 'assignments']) {
    const r = await call('POST', '/api/admin/demo-data/seed', token, { confirm: 'SEED DEMO DATA', phase });
    console.log(phase, 'created', JSON.stringify(r.created), 'existing', JSON.stringify(r.existing),
      r.errors && r.errors.length ? `ERRORS ${JSON.stringify(r.errors)}` : '');
    if (r.errors && r.errors.length) process.exit(1);
  }
  let offset = 0;
  for (;;) {
    const r = await call('POST', '/api/admin/demo-data/seed', token,
      { confirm: 'SEED DEMO DATA', phase: 'timetable', offset, limit: 50 });
    console.log(`timetable ${r.nextOffset}/${r.total} created=${r.created.timetable} existing=${r.existing.timetable} lectures=${r.created.lectures}`,
      r.errors && r.errors.length ? `ERRORS ${JSON.stringify(r.errors)}` : '');
    if (r.errors && r.errors.length) process.exit(1);
    if (r.done) break;
    offset = r.nextOffset;
  }
  console.log('Status:', JSON.stringify(await call('GET', '/api/admin/demo-data/status', token), null, 2));
}

main().catch((e) => { console.error(e.message); process.exit(1); });
