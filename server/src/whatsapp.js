'use strict';

/* ------------------------------------------------------------------ */
/* WhatsApp sending for RollSync — via ZapClaw, the same gateway the  */
/* owner's MALAC store uses (api.zapclaw.app). Sends are APPROVED     */
/* template messages only: a plain text message reaches a student     */
/* only inside a 24-hour service window, so alerts must ride a        */
/* template. The payload shape mirrors MALAC's whatsappService.js:    */
/*   POST https://api.zapclaw.app/api/v1/send/template                */
/*   headers: X-API-Key, Content-Type: application/json,              */
/*            Idempotency-Key: <uuid> (a repeat of the same logical   */
/*            send within 10 minutes returns the stored answer        */
/*            instead of messaging twice)                             */
/*   body: { from, to, templateName, language, components }           */
/* A 202 answer means Meta neither accepted nor refused — treated as  */
/* accepted (re-sending could deliver the message twice).            */
/*                                                                    */
/* The API key is supplied PER CALL from the RollSync settings        */
/* (Admin-entered, stored server-side, never returned to a client).   */
/* Errors thrown here carry ZapClaw's own error text — never the key. */
/* ------------------------------------------------------------------ */

const { randomUUID } = require('node:crypto');

const ZAPCLAW_TEMPLATE_URL = 'https://api.zapclaw.app/api/v1/send/template';
/* The owner's connected WhatsApp Business number (the MALAC WABA).
   Attendance alerts are sent FROM this number — there is no other
   connected number, and the ZapClaw API key belongs to this account. */
const SENDER_DIGITS = '923236016684';
const TEMPLATE_LANGUAGE = 'en_US';

/* Meta/ZapClaw want international digits with no "+". Pakistani
   numbers are stored locally ("03…"); the leading 0 is swapped for
   the country code. (Same rule as MALAC's toWhatsAppDigits.) */
function toWhatsAppDigits(value) {
  let d = String(value || '').replace(/\D/g, '');
  if (d.startsWith('0')) d = `92${d.slice(1)}`;
  return d;
}

/* The real transport: one HTTPS POST to ZapClaw. Kept behind a seam
   so the test suite can inject a recording fake — production code
   never calls the setter. */
async function defaultTransport({ apiKey, to, templateName, params }) {
  const res = await fetch(ZAPCLAW_TEMPLATE_URL, {
    method: 'POST',
    headers: {
      'X-API-Key': apiKey,
      'Content-Type': 'application/json',
      'Idempotency-Key': randomUUID(),
    },
    body: JSON.stringify({
      from: SENDER_DIGITS,
      to,
      templateName,
      language: TEMPLATE_LANGUAGE,
      components: [
        { type: 'body', parameters: (params || []).map((text) => ({ type: 'text', text: String(text) })) },
      ],
    }),
  });
  if (res.status === 202) {
    /* DELIVERY_INDETERMINATE — treat as accepted, never re-send. */
    return { delivered: true, indeterminate: true };
  }
  if (!res.ok) {
    let detail = '';
    try {
      const body = await res.json();
      if (body) detail = ` — ${body.error || 'unknown error'} (code ${body.code || '?'})`;
    } catch { /* body unreadable; the status alone will have to do */ }
    throw new Error(`ZapClaw send failed: HTTP ${res.status}${detail}`);
  }
  return { delivered: true };
}

let transport = defaultTransport;

/* Send one attendance-alert template message. `params` are the
   template's body variables in order: {{1}} student name,
   {{2}} current percentage, {{3}} required threshold. Resolves on
   acceptance (including the indeterminate 202), throws on refusal —
   the caller treats every throw as best-effort and audits it. */
async function sendTemplateMessage({ apiKey, to, templateName, params }) {
  if (!apiKey) throw new Error('WhatsApp is not configured (no ZapClaw API key saved)');
  return transport({ apiKey, to: toWhatsAppDigits(to), templateName, params });
}

module.exports = {
  toWhatsAppDigits,
  sendTemplateMessage,
  SENDER_DIGITS,
  /* Test seam: inject a fake transport (records calls / throws on
     demand) or restore the real one with null. */
  _setTransportForTest: (fn) => { transport = fn || defaultTransport; },
};
