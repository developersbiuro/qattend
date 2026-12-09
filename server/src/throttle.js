'use strict';

/**
 * Login-attempt throttle for RollSync (GAP-002) — deliberately OUTSIDE
 * the main store document, for the same reason sessions are: a
 * per-instance in-memory counter on serverless is trivially bypassed
 * (each cold instance starts at zero), and a counter inside the
 * whole-document store could be clobbered by another instance's
 * last-writer-wins save. Counters therefore live in their OWN MongoDB
 * collection (`loginattempts`, one document per key) once Mongo is
 * bound; in true demo mode (no MONGO_URI) an in-memory Map provides
 * identical semantics for the single in-process instance.
 *
 * A key is an opaque string chosen by the caller, e.g.
 *   acct:teacher:T-101 · acct:student:232838 · ip:203.0.113.7
 * Each key has a fixed window: failures inside the window accumulate;
 * reaching the policy limit locks the key until `lockUntil`. A
 * successful login clears the ACCOUNT key (the IP key is left to age
 * out of its window on its own).
 */

const memory = new Map(); // key -> { count, windowStart, lockUntil } (ms epochs)

const memoryBackend = {
  async get(key) {
    const s = memory.get(key);
    return s ? { ...s } : null;
  },
  async set(key, state) { memory.set(key, { ...state }); },
  async remove(key) { memory.delete(key); },
  async clear() { memory.clear(); },
};

/* -------------------------- mongo backend -------------------------- */
let AttemptModel = null;

function bindMongo(mongoose) {
  if (AttemptModel) return;
  const schema = new mongoose.Schema({
    _id: { type: String }, // the throttle key itself
    count: Number,
    windowStart: Date,
    lockUntil: Date,
    updatedAt: Date,
  }, { collection: 'loginattempts' });
  // Housekeeping: attempt documents delete themselves an hour after
  // their last update — long after every window/lock has expired.
  schema.index({ updatedAt: 1 }, { expireAfterSeconds: 3600 });
  AttemptModel = mongoose.models.RollSyncLoginAttempt || mongoose.model('RollSyncLoginAttempt', schema);
}

const mongoBackend = {
  async get(key) {
    const d = await AttemptModel.findById(key).lean();
    if (!d) return null;
    return {
      count: d.count || 0,
      windowStart: d.windowStart ? new Date(d.windowStart).getTime() : 0,
      lockUntil: d.lockUntil ? new Date(d.lockUntil).getTime() : 0,
    };
  },
  async set(key, state) {
    await AttemptModel.updateOne(
      { _id: key },
      {
        $set: {
          count: state.count,
          windowStart: new Date(state.windowStart),
          lockUntil: new Date(state.lockUntil),
          updatedAt: new Date(),
        },
      },
      { upsert: true }
    );
  },
  async remove(key) { await AttemptModel.deleteOne({ _id: key }); },
  async clear() { await AttemptModel.deleteMany({}); },
};

/* ------------------------- backend plumbing ------------------------ */
let testBackend = null;
let mongoExpected = false;
const backend = () => testBackend || (AttemptModel ? mongoBackend : memoryBackend);

function setMongoExpected(value) {
  mongoExpected = !!value;
}

async function run(op, ...args) {
  if (!testBackend && mongoExpected && !AttemptModel) {
    throw new Error('Mongo throttle store is not bound yet — refusing to use in-memory counters when MONGO_URI is set.');
  }
  const b = backend();
  try {
    return await b[op](...args);
  } catch (err) {
    if (mongoExpected) throw err;
    console.warn(`[RollSync] login throttle ${op} failed (${err.message}) — falling back to in-memory counters.`);
    if (b !== memoryBackend) return memoryBackend[op](...args);
    return null;
  }
}

/* ------------------------------ API -------------------------------- */

/* Is this key currently locked out under the policy?
   policy = { limit, windowMs, lockMs }. */
async function check(key, policy) {
  const now = Date.now();
  const s = await run('get', key);
  if (s && s.lockUntil && s.lockUntil > now) {
    return { blocked: true, retryAfterSec: Math.max(1, Math.ceil((s.lockUntil - now) / 1000)) };
  }
  return { blocked: false, retryAfterSec: 0 };
}

/* Record one failed attempt. Starts a fresh window when the previous
   one has expired (or the lock has lapsed); reaching the limit locks
   the key for the policy's lockMs. */
async function failure(key, policy) {
  const now = Date.now();
  let s = await run('get', key);
  if (!s || now - (s.windowStart || 0) > policy.windowMs || (s.lockUntil && s.lockUntil <= now && now - (s.windowStart || 0) > policy.windowMs)) {
    s = { count: 0, windowStart: now, lockUntil: 0 };
  }
  if (s.lockUntil && s.lockUntil > now) return; // already locked; don't extend on every hit
  s.count = (s.count || 0) + 1;
  if (s.count >= policy.limit) {
    s.lockUntil = now + policy.lockMs;
    s.count = 0;
    s.windowStart = now;
  }
  await run('set', key, s);
}

/* A successful login clears the account key. */
async function success(key) {
  await run('remove', key);
}

module.exports = {
  bindMongo,
  setMongoExpected,
  check,
  failure,
  success,
  /* Test seams (production code never calls these). */
  _setBackendForTest: (b) => { testBackend = b || null; },
  _clearForTest: async () => { await run('clear'); },
};
