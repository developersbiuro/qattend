'use strict';

/**
 * RollSync backup tool (Phase 3, DP-2 / GAP-014).
 *
 * Usage:
 *   node scripts/backup.js
 *       Take a snapshot now. Source selection:
 *         - MONGO_URI set  → direct database backup (full fidelity).
 *         - otherwise      → API backup of ROLLSYNC_API_URL using
 *                            ROLLSYNC_ADMIN_ID / ROLLSYNC_ADMIN_PASSWORD.
 *       Options: --out <dir> (default $ROLLSYNC_BACKUP_DIR or
 *       ~/workspace/rollsync-backups), --prune <days> (delete older
 *       snapshots after a successful backup).
 *
 *   node scripts/backup.js restore-verify --file <snapshot.json> \
 *        --uri <mongodb-uri> --db <target-database>
 *       Restore the snapshot into the named database (a TEST database
 *       — never the production one) and verify that every count in
 *       the restored database matches the snapshot exactly. Exits
 *       non-zero on any mismatch.
 *
 * Snapshots contain password hashes and student GC Roll numbers —
 * operational secrets. They are written OUTSIDE the repository and
 * must never be committed or uploaded (see BACKUP-RECOVERY.md).
 *
 * Note: when this runs outside a network namespace with direct egress
 * (the ops sandbox), Node's fetch needs NODE_USE_ENV_PROXY=1 to honour
 * the https_proxy environment for the API mode.
 */

const os = require('os');
const path = require('path');
const lib = require('./backup-lib');

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

/* Phase 9A (Final Audit §9): report each run's outcome to the server
   (POST /api/admin/backup-status) so a failure raises an in-app Admin
   notification and System Health shows the last backup's age/status —
   a silently failing cron no longer goes unnoticed. Best-effort by
   design: reporting needs the Admin API credentials
   (ROLLSYNC_ADMIN_PASSWORD, the same ones API-mode backups use); when
   they are absent or the report itself fails, the backup result and
   exit code are unaffected. */
async function reportStatus(status, detail = {}) {
  const password = process.env.ROLLSYNC_ADMIN_PASSWORD;
  if (!password) return;
  const baseUrl = process.env.ROLLSYNC_API_URL || 'https://rollsync.malac.pp.ua';
  const adminId = process.env.ROLLSYNC_ADMIN_ID || 'admin';
  try {
    const loginRes = await fetch(`${baseUrl}/api/auth/admin-login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ adminId, password }),
    });
    const login = await loginRes.json().catch(() => ({}));
    if (!loginRes.ok || !login.token) throw new Error(`admin login failed (${loginRes.status})`);
    const res = await fetch(`${baseUrl}/api/admin/backup-status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${login.token}` },
      body: JSON.stringify({ status, ...detail }),
    });
    if (!res.ok) throw new Error(`backup-status report failed (${res.status})`);
  } catch (err) {
    console.error(`[backup] status report failed (${err.message}) — backup result unchanged.`);
  }
}

async function takeBackup() {
  const outDir = arg('out', process.env.ROLLSYNC_BACKUP_DIR || path.join(os.homedir(), 'workspace', 'rollsync-backups'));
  let snapshot;
  if (process.env.MONGO_URI) {
    snapshot = await lib.snapshotFromMongo(process.env.MONGO_URI, arg('db', undefined));
  } else {
    const baseUrl = process.env.ROLLSYNC_API_URL || 'https://rollsync.malac.pp.ua';
    const adminId = process.env.ROLLSYNC_ADMIN_ID || 'admin';
    const password = process.env.ROLLSYNC_ADMIN_PASSWORD;
    if (!password) {
      console.error('[backup] No MONGO_URI and no ROLLSYNC_ADMIN_PASSWORD — cannot take a backup.');
      process.exit(2);
    }
    snapshot = await lib.snapshotFromApi(baseUrl, adminId, password);
  }
  const file = lib.writeSnapshotFile(outDir, snapshot);
  const pruneDays = Number(arg('prune', '0'));
  const pruned = pruneDays > 0 ? lib.pruneSnapshots(outDir, pruneDays) : [];
  console.log(JSON.stringify({ ok: true, file, method: snapshot.method, counts: snapshot.counts, pruned }, null, 2));
  await reportStatus('success', { method: snapshot.method || '' });
}

async function restoreVerify() {
  const file = arg('file');
  const uri = arg('uri', process.env.MONGO_URI);
  const dbName = arg('db');
  if (!file || !uri || !dbName) {
    console.error('[backup] restore-verify needs --file, --uri (or MONGO_URI) and an explicit --db target.');
    process.exit(2);
  }
  const snapshot = lib.readSnapshotFile(file);
  await lib.restoreToMongo(uri, dbName, snapshot);
  const result = await lib.verifyMongo(uri, dbName, snapshot);
  console.log(JSON.stringify({ ok: result.match, restoredTo: dbName, ...result }, null, 2));
  if (!result.match) process.exit(1);
}

(async () => {
  try {
    if (process.argv[2] === 'restore-verify') await restoreVerify();
    else await takeBackup();
  } catch (err) {
    console.error(`[backup] FAILED: ${err.message}`);
    // Phase 9A: a failed backup run reports itself (best-effort) so
    // the Admins get an in-app notification. restore-verify failures
    // are an operator's manual test, not a scheduled-backup failure,
    // so only the backup path reports.
    if (process.argv[2] !== 'restore-verify') {
      await reportStatus('failure', { error: err.message });
    }
    process.exit(1);
  }
})();
