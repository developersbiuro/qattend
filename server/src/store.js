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
      // Older data has no `program` on students yet — the ID card used to
      // show the department; programmes default to BS-IT.
      if (Array.isArray(db.students)) db.students.forEach((s) => { if (!s.program) s.program = 'BS-IT'; });
      console.log('[RollSync] MongoDB Atlas connected — data loaded from database.');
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

module.exports = { init, getDB, persist, reset };
