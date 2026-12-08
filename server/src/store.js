'use strict';

/**
 * Data layer for RollSync.
 *
 * Default: in-memory store seeded with demo data (works out of the box).
 * If MONGO_URI is set: connects to MongoDB Atlas, loads the stored database
 * (seeding it on first run) and persists every change back, so data survives
 * restarts. Any Mongo failure falls back to in-memory mode automatically.
 */

const { buildSeed } = require('./seed');
const { isHashed, hashPassword } = require('./passwords');
const sessions = require('./sessions');

/* Bring older stored data up to the current shape. Returns true when
   anything changed (so the caller can persist the migrated data).
   - exports / settings collections added
   - a legacy `sessions` array is REMOVED: sessions no longer live in
     this document at all (they have their own Mongo collection — see
     sessions.js). Dropping the array invalidates those old tokens;
     their owners simply log in once more.
   - student `program` (older data) and `semester` defaulted
   - any PLAINTEXT admin/teacher password is replaced by its scrypt
     hash — plaintext never survives a load. */
function migrate(data) {
  let changed = false;
  if ('sessions' in data) { delete data.sessions; changed = true; }
  if (!Array.isArray(data.exports)) { data.exports = []; changed = true; }
  if (!data.settings || typeof data.settings !== 'object') { data.settings = { defaulterThreshold: 75 }; changed = true; }
  if (!Number.isFinite(Number(data.settings.defaulterThreshold))) { data.settings.defaulterThreshold = 75; changed = true; }
  if (!data.counters) data.counters = {};
  if (!Number.isFinite(Number(data.counters.export))) { data.counters.export = 0; changed = true; }
  (data.students || []).forEach((s) => {
    if (!s.program) { s.program = 'BS-IT'; changed = true; }
    if (!s.semester) { s.semester = '7th'; changed = true; }
  });
  [...(data.admins || []), ...(data.teachers || [])].forEach((u) => {
    if (u.password && !isHashed(u.password)) { u.password = hashPassword(u.password); changed = true; }
  });
  return changed;
}

let db = null;
let DocModel = null;
let useMongo = false;
let saveTimer = null;
let saveInFlight = null; // promise of the currently running Mongo write, if any

async function init() {
  db = buildSeed();
  const uri = process.env.MONGO_URI;
  if (!uri) {
    console.log('[RollSync] MONGO_URI not set — DEMO mode (in-memory seed data).');
    return;
  }
  try {
    const mongoose = require('mongoose');
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 6000 });
    const schema = new mongoose.Schema({ key: String, data: Object }, { strict: false });
    DocModel = mongoose.models.QAttendDB || mongoose.model('QAttendDB', schema);
    const existing = await DocModel.findOne({ key: 'main' }).lean();
    if (existing && existing.data && Array.isArray(existing.data.students)) {
      db = existing.data;
      if (!Array.isArray(db.admins)) db.admins = buildSeed().admins; // older data has no Super Admin yet
      if (!Array.isArray(db.audit)) db.audit = []; // older data has no audit log yet
      const migrated = migrate(db);
      console.log('[RollSync] MongoDB Atlas connected — data loaded from database.');
      useMongo = true;
      sessions.bindMongo(mongoose); // sessions live in their own collection on this connection
      if (migrated) { persist(); console.log('[RollSync] Stored data migrated to the current shape (passwords hashed, defaults added).'); }
      return;
    } else {
      await DocModel.create({ key: 'main', data: db });
      console.log('[RollSync] MongoDB Atlas connected — database seeded.');
    }
    useMongo = true;
    sessions.bindMongo(mongoose);
  } catch (err) {
    console.warn('[RollSync] MongoDB unavailable (' + err.message + ') — DEMO mode (in-memory).');
  }
}

/* One full-document write to Mongo. Never rejects — a failed write is
   logged and the in-memory document stays authoritative for this
   instance (the next persist retries with the full document anyway). */
async function writeNow() {
  try {
    await DocModel.updateOne({ key: 'main' }, { data: db }, { upsert: true });
  } catch (err) {
    console.warn('[RollSync] Mongo persist failed: ' + err.message);
  }
}

/* Ordinary data writes (attendance, leaves, …) are debounced: a burst of
   changes collapses into one write ~250 ms later. */
function persist() {
  if (!useMongo || !DocModel) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { saveInFlight = writeNow(); }, 250);
}

/* Flush to Mongo IMMEDIATELY and resolve only once the write has landed.
   Handlers that mutate the main document in ways the response vouches
   for (a password change, a record deletion, the demo reset) await
   this before responding: on serverless (Vercel) the invocation may
   freeze the moment the response is sent, so a merely-scheduled
   debounced write can be lost. Session writes do NOT go through here
   any more — they live in their own collection (see sessions.js). */
async function saveNow() {
  if (!useMongo || !DocModel) return;
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
  // An in-flight debounced write may carry an older snapshot — let it
  // land, then write the CURRENT document and wait for that instead.
  if (saveInFlight) { await saveInFlight; saveInFlight = null; }
  saveInFlight = writeNow();
  await saveInFlight;
  saveInFlight = null;
}

/* Re-read the stored document from Mongo and swap it in as this
   instance's state. NOTE: auth no longer uses this — session tokens
   are validated against the sessions collection (sessions.js), never
   against this document. It remains available for callers/tests that
   want a fresh copy of the main data. A pending local save is flushed
   first so the swap cannot discard changes this instance has not
   persisted yet; when nothing is pending the reload is a pure read
   and cannot clobber a newer document written by another instance.
   Returns true when a document was loaded. */
async function reload() {
  if (!useMongo || !DocModel) return false;
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; saveInFlight = writeNow(); }
  if (saveInFlight) { await saveInFlight; saveInFlight = null; }
  try {
    const existing = await DocModel.findOne({ key: 'main' }).lean();
    if (existing && existing.data && Array.isArray(existing.data.students)) {
      db = existing.data;
      if (!Array.isArray(db.admins)) db.admins = buildSeed().admins; // older data has no Super Admin yet
      if (!Array.isArray(db.audit)) db.audit = []; // older data has no audit log yet
      if (migrate(db)) persist();
      return true;
    }
  } catch (err) {
    console.warn('[RollSync] Mongo reload failed: ' + err.message);
  }
  return false;
}

function getDB() {
  return db;
}

/* Super Admin action: wipe everything back to the fresh demo seed. */
function reset() {
  db = buildSeed();
  persist();
}

/* `migrate` is exported for the test suite: the migration test loads a
   legacy (pre-auth, plaintext-password) document through the exact same
   function init() applies to stored data. `_replaceDB` lets tests swap
   the active document; production code never calls it.
   `_setPersistenceForTest` lets the session-durability test stand in a
   fake document model (with real snapshot semantics) for MongoDB, so
   the login-flush / cross-instance race can be exercised without a live
   database; production code never calls it either. */
module.exports = {
  init, getDB, persist, saveNow, reload, reset, migrate,
  _replaceDB: (data) => { db = data; },
  _setPersistenceForTest: (model) => {
    if (model) { DocModel = model; useMongo = true; } else { DocModel = null; useMongo = false; }
  },
};
