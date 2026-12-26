// The real Apps Script code and the real /api/rpc endpoint, on a stand-in sheet.
const { test, before, after } = require('node:test'); const assert = require('node:assert/strict'); const fs = require('fs'), path = require('path');
const { world, demoSeed } = require('./gas-mock'); const rpc = require('../api/rpc.js'); const start = require('./dev-server');
const JPG = 'data:image/jpeg;base64,/9j/4AAQSkZJRg=='; let n = 0;
const entry = (o) => ({ user: 'Ramesh', cid: 'k' + ++n, lrs: ['501201'], type: 'LABOUR', amount: '2120', reason: 'Unloading', photo: JPG, ...o });

test('entries land in the right columns, as text where they must stay text', () => {
  const w = world({ seed: demoSeed }); const r = w.post('add', entry({ reason: '5/12', paidTo: '00042' })); assert.ok(r.ok, r.message); const row = w.sheet('EXPENSES').cells[2];
  assert.equal(row[1], 'E-1001'); assert.equal(Object.prototype.toString.call(row[2]), '[object Date]'); assert.equal(row[3], '501201'); assert.equal(typeof row[3], 'string'); assert.equal(row[5], 2120); assert.equal(row[6], '5/12'); assert.equal(row[7], '00042'); assert.match(row[11], /^https:\/\/drive/); assert.equal(row[12], 'WAITING');
  w.post('decide', { user: 'Owner', no: 'E-1001', ok: true, charge: 'YES' }); w.post('pay', { user: 'Owner', no: 'E-1001', ref: '512345678901234567' });
  assert.deepEqual([row[12], row[13], row[15], row[18], row[20]], ['PAID', 'YES', 'Owner', 'Owner', '512345678901234567']); assert.equal(w.sheet('LOG').getLastRow(), 4);
});
test('column letters used in formulas match the columns the app writes', () => {
  require.extensions['.gs'] = require.extensions['.js']; const S = require('../apps-script/Sheet.gs'); const L = (k) => String.fromCharCode(65 + S.EXP.findIndex((c) => c[0] === k));
  assert.deepEqual(['no', 'at', 'lr', 'type', 'amount', 'reason', 'branch', 'by', 'photo', 'status', 'charge', 'flags', 'cid'].map(L), ['A', 'B', 'C', 'D', 'E', 'F', 'H', 'J', 'K', 'L', 'M', 'U', 'W']);
  const e = S.TABS.find((t) => t.name === 'EXPENSES'); assert.deepEqual(e.headers.slice(23), ['Customer', 'Bill no', 'Register column', 'Counted ₹', 'To bill ₹']);
  const d = S.TABS.find((t) => t.name === 'LR DATA').headers; assert.deepEqual([3, 8, 10, 12, 13, 14, 17, 18, 19, 20, 21, 22].map((i) => d[i - 1]), ['Customer', 'Bill no', 'Truck freight ₹', 'Detention ₹', 'Labour ₹', 'Custom & slot ₹', 'Billing ₹', 'Extra on bill ₹', 'Bill total ₹', 'Challan no', 'Godown', 'POD received']);
  const sum = S.TABS.find((t) => t.name === 'LR SUMMARY').headers; assert.equal(sum[17], 'Still to recover ₹'); assert.equal(sum[14], 'Customer must pay ₹');
  for (const t of S.TABS) for (const f of Object.values(t.cells)) if (String(f)[0] === '=') { let q = false, depth = 0; for (const c of f) { if (c === '"') q = !q; if (!q) depth += c === '(' ? 1 : c === ')' ? -1 : 0; assert.ok(depth >= 0); } assert.ok(!q && depth === 0, t.name + ' formula is not closed: ' + f); }
});
test('text that looks like a formula cannot run in the sheet', () => { const w = world({ seed: demoSeed }); w.post('add', entry({ reason: '=IMPORTXML("http://x")', paidTo: '+91 98' })); const row = w.sheet('EXPENSES').cells[2]; assert.equal(row[6], '=IMPORTXML("http://x")'); assert.equal(row[7], '+91 98'); });
test('200 entries: every number is unique and nothing is overwritten', () => {
  const w = world({ seed: demoSeed }); const s = new Set(); for (let i = 1; i <= 200; i++) { const r = w.post('add', entry({ amount: i, type: 'TOLL' })); assert.ok(r.ok, r.message); s.add(r.data.entry.no); } assert.equal(s.size, 200); const c = w.sheet('EXPENSES').cells; assert.equal(c.slice(2).filter(Boolean).length, 200); assert.equal(c.slice(2).reduce((a, r) => a + r[5], 0), 20100);
});
test('setup can run again without losing anything', () => { const w = world({ seed: demoSeed }); w.post('add', entry()); const before = JSON.stringify(w.sheet('EXPENSES').cells); const key = w.key(); w.ctx.firstRun(); assert.equal(JSON.stringify(w.sheet('EXPENSES').cells), before); assert.equal(w.key(), key); assert.ok(w.sheet('LR DATA').isHidden()); });
test('wrong key, unknown action, removed staff and bad photo are refused', () => { const w = world({ seed: demoSeed }); assert.equal(w.post('boot', { user: 'Ramesh' }, 'nope').code, 'KEY'); assert.equal(w.post('boot', { user: 'Ramesh' }, '').code, 'KEY'); assert.equal(w.post('expenses', {}).code, 'ACTION'); assert.equal(w.post('constructor', {}).code, 'ACTION'); assert.equal(w.post('login', { name: 'Old Staff', pin: '4444' }).code, 'PIN'); assert.equal(w.post('boot', { user: 'Old Staff' }).code, 'LOGIN'); assert.equal(w.post('add', entry({ photo: 'data:text/html;base64,AAAA' })).code, 'PHOTO'); assert.equal(w.sheet('EXPENSES').getLastRow(), 1); });
test('with a key fingerprint, only the matching key works and no key is stored in the sheet', () => {
  const key = 'f'.repeat(20) + '-real', fingerprint = require('crypto').createHash('sha256').update(key).digest('hex'); const w = world({ seed: demoSeed, fingerprint });
  assert.ok(w.post('login', { name: 'Ramesh', pin: '1111' }, key).ok); assert.ok(w.post('boot', { user: 'Ramesh' }, key).ok); assert.equal(w.key(), undefined);
  for (const bad of ['nope', '', fingerprint, null, 5, ['x']]) assert.equal(w.post('boot', { user: 'Ramesh' }, bad).code, 'KEY');
});
test('USERS: a name and a PIN are enough; NO locks out; the name list shows names only', () => {
  const w = world({ seed: demoSeed }), u = w.sheet('USERS'); u.appendRow(['Suresh', '0042']); u.appendRow(['No Pin Yet', '']); u.appendRow(['Gone', '5555', 'OPERATOR', '', 'NO']); u.appendRow(['', '', 'OPERATOR', '', 'YES']);
  const n = w.post('names', {}); assert.deepEqual(n.data, { names: ['Ramesh', 'Owner', 'Suresh'] }); const r = w.post('login', { name: 'Suresh', pin: '0042' }); assert.deepEqual(r.data.user, { name: 'Suresh', role: 'OPERATOR', branch: '' }); assert.ok(r.data.lrs.length && r.data.types.length);
  assert.equal(w.post('login', { name: 'Gone', pin: '5555' }).code, 'PIN'); assert.equal(w.post('login', { name: 'No Pin Yet', pin: '' }).code, 'PIN'); assert.equal(w.post('login', { name: '', pin: '' }).code, 'PIN');
  const e = w.post('add', entry({ user: 'Suresh' })); assert.equal(e.data.entry.branch, w.sheet('LR DATA').cells.find((x) => x && String(x[1]) === '501201')[4]);
});
test('guessing a PIN is stopped, and a new PIN in the sheet unlocks', () => {
  const w = world({ seed: demoSeed }), go = (pin) => w.post('login', { name: 'Ramesh', pin }); for (let i = 0; i < 5; i++) assert.equal(go('000' + i).code, 'PIN'); assert.equal(go('1111').code, 'LOCKED'); assert.ok(w.post('login', { name: 'Owner', pin: '9999' }).ok);
  w.sheet('USERS').getRange(2, 2).setValue('2222'); assert.ok(go('2222').ok);
});
test('photo comes back exactly, only to the right people', () => { const w = world({ seed: demoSeed }); w.post('add', entry({ user: 'Owner' })); assert.equal(w.post('photo', { user: 'Owner', no: 'E-1001' }).data.photo, JPG); assert.equal(w.post('photo', { user: 'Ramesh', no: 'E-1001' }).code, 'ROLE'); });
test('the file to paste is up to date', () => { assert.equal(fs.readFileSync(path.join(__dirname, '../apps-script/AtoZ.gs'), 'utf8'), require('../scripts/build.js').script()); });

test('login cookies cannot be forged or used after they expire', () => { const S = 's'.repeat(40), t = rpc.makeToken('Ramesh', S); assert.equal(rpc.readToken(t, S), 'Ramesh'); assert.equal(rpc.readToken(t, 'z'.repeat(40)), null); assert.equal(rpc.readToken(Buffer.from('{"n":"Owner","x":9e15}').toString('base64url') + '.' + t.split('.')[1], S), null); assert.equal(rpc.readToken(t, S, Date.now() + 91 * 864e5), null); for (const bad of ['', 'a', 'a.b', '.', undefined]) assert.equal(rpc.readToken(bad, S), null); });
let srv; before(async () => { srv = await start(); }); after(() => srv.close());
const hit = (action, data, cookie, over = {}) => fetch(srv.url + '/api/rpc', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify({ action, data }), ...over });
test('endpoint: login needed, name comes only from the cookie', async () => {
  assert.equal((await hit('boot', { user: 'Owner' })).status, 401); assert.equal((await fetch(srv.url + '/api/rpc')).status, 405); assert.equal((await hit('zzz', {})).status, 400); assert.equal((await hit('boot', {}, '', { headers: { 'Content-Type': 'text/plain' } })).status, 415);
  const r = await hit('login', { name: 'Ramesh', pin: '1111' }), set = r.headers.get('set-cookie'); assert.match(set, /HttpOnly; Secure; SameSite=Strict/); const c = set.split(';')[0];
  const b = await (await hit('boot', { user: 'Owner' }, c)).json(); assert.equal(b.data.user.name, 'Ramesh'); assert.equal((await (await hit('decide', { user: 'Owner', no: 'E-1', ok: true, charge: 'YES' }, c)).json()).code, 'ROLE');
  assert.ok(!JSON.stringify(b).includes(srv.w.key()));
});
test('endpoint: sheet down or not connected gives a clear message', async () => {
  const c = (await hit('login', { name: 'Ramesh', pin: '1111' })).headers.get('set-cookie').split(';')[0]; srv.setDown(true); const e = console.error; console.error = () => {}; const r = await hit('boot', {}, c); console.error = e; srv.setDown(false); assert.equal(r.status, 502); assert.equal((await r.json()).code, 'NETWORK');
  const k = process.env.SHEET_API_KEY; delete process.env.SHEET_API_KEY; assert.equal((await hit('boot', {}, c)).status, 503); process.env.SHEET_API_KEY = k;
});
