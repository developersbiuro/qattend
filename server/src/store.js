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

/* Bring older stored data up to the current shape. Returns true when
   anything changed (so the caller can persist the migrated data).
   - sessions / exports / settings collections added
   - student `program` (older data) and `semester` defaulted
   - any PLAINTEXT admin/teacher password is replaced by its scrypt
     hash — plaintext never survives a load. */
function migrate(data) {
  let changed = false;
  if (!Array.isArray(data.sessions)) { data.sessions = []; changed = true; }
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
      if (migrated) { persist(); console.log('[RollSync] Stored data migrated to the current shape (passwords hashed, defaults added).'); }
      return;
    } else {
      await DocModel.create({ key: 'main', data: db });
      console.log('[RollSync] MongoDB Atlas connected — database seeded.');
    }
    useMongo = true;
  } catch (err) {
    console.warn('[RollSync] MongoDB unavailable (' + err.message + ') — DEMO mode (in-memory).');
  }
}

function persist() {
  if (!useMongo || !DocModel) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    try {
      await DocModel.updateOne({ key: 'main' }, { data: db }, { upsert: true });
    } catch (err) {
      console.warn('[RollSync] Mongo persist failed: ' + err.message);
    }
  }, 250);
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
   the active document; production code never calls it. */
module.exports = { init, getDB, persist, reset, migrate, _replaceDB: (data) => { db = data; } };
