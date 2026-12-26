// The only server endpoint. Keeps the Google Sheet address and key on the server, and the login in a signed cookie.
const crypto = require('crypto');

const ACTIONS = new Set(['login', 'names', 'logout', 'boot', 'lrInfo', 'add', 'get', 'list', 'decide', 'pay', 'setCharge', 'cancel', 'setLr', 'link', 'photo']);
const DAYS = 90;

const b64 = (s) => Buffer.from(s).toString('base64url');
const sign = (body, secret) => crypto.createHmac('sha256', secret).update(body).digest('base64url');
function makeToken(name, secret, now = Date.now()) { const body = b64(JSON.stringify({ n: name, x: now + DAYS * 864e5 })); return body + '.' + sign(body, secret); }
function readToken(token, secret, now = Date.now()) {
  const [body, sig] = String(token || '').split('.');
  if (!body || !sig) return null;
  const want = Buffer.from(sign(body, secret)), got = Buffer.from(sig);
  if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return null;
  try { const t = JSON.parse(Buffer.from(body, 'base64url').toString()); return t.x > now ? t.n : null; } catch { return null; }
}
const cookie = (req, name) => (String(req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(name + '=')) || '').slice(name.length + 1);
const setCookie = (res, value, maxAge) => res.setHeader('Set-Cookie', `atoz=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`);

module.exports = async function handler(req, res) {
  const send = (status, body) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(body)); };
  const { SHEET_API_URL: url, SHEET_API_KEY: key, SESSION_SECRET: secret } = process.env;
  if (req.method !== 'POST') return send(405, { ok: false, code: 'METHOD', message: 'Not allowed' });
  if (!url || !key || !secret || secret.length < 32) return send(503, { ok: false, code: 'SETUP', message: 'The Google Sheet is not connected yet' });
  if (!String(req.headers['content-type'] || '').startsWith('application/json')) return send(415, { ok: false, code: 'BAD', message: 'Bad request' });

  let q = req.body;
  if (typeof q === 'string') { try { q = JSON.parse(q); } catch { q = null; } }
  if (!q || !ACTIONS.has(q.action)) return send(400, { ok: false, code: 'ACTION', message: 'Unknown action' });
  if (q.action === 'logout') { setCookie(res, '', 0); return send(200, { ok: true, data: {} }); }

  const data = { ...(q.data || {}) };
  delete data.user;                                   // the name always comes from the signed cookie
  if (q.action !== 'login' && q.action !== 'names') {
    data.user = readToken(cookie(req, 'atoz'), secret);
    if (!data.user) return send(401, { ok: false, code: 'LOGIN', message: 'Please log in again' });
  }
  let out;
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key, action: q.action, data }), redirect: 'follow', signal: AbortSignal.timeout(50000) });
    out = await r.json();
  } catch (e) {
    console.error('sheet call failed:', q.action, e && e.message);
    return send(502, { ok: false, code: 'NETWORK', message: 'Could not reach the sheet. Try again' });
  }
  if (out.ok && q.action === 'login') setCookie(res, makeToken(out.data.user ? out.data.user.name : out.data.name, secret), DAYS * 86400);
  if (!out.ok && out.code === 'LOGIN') setCookie(res, '', 0);
  if (!out.ok && out.code === 'KEY') { console.error('SHEET_API_KEY does not match'); out = { ok: false, code: 'SETUP', message: 'The Google Sheet key is wrong' }; }
  send(200, out);
};
module.exports.makeToken = makeToken;
module.exports.readToken = readToken;
