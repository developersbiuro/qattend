'use strict';

// Vercel serverless entry point: every /api/* request is handed to the
// Express app in server/src/index.js (an Express app is a valid
// (req, res) handler, and Vercel passes the full /api/* path through,
// which is exactly what the app's routes are defined on).
const app = require('../server/src/index');

module.exports = app;
