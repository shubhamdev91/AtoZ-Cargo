// A small stand-in for Google Sheets, so the real Apps Script code can be tested here.
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');
const root = path.join(__dirname, '..');
const col = (a) => [...a].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);

function makeSheet(name) {
  const cells = [], fmt = {}; let max = 1000, maxC = 30, hidden = false;
  const at = (r, c) => (cells[r] || [])[c];
  const put = (r, c, v) => {
    if (r > max) throw new Error('Row outside the sheet: ' + r);
    // Google turns text that looks like a number or date into one, unless the cell format is plain text.
    if (typeof v === 'string' && fmt[r + ':' + c] !== '@' && fmt['*:' + c] !== '@') { if (/^-?\d+(\.\d+)?$/.test(v)) v = Number(v); else if (/^\d{1,2}\/\d{1,2}(\/\d{2,4})?$/.test(v)) v = new Date(2026, 0, 1); else if (/^=/.test(v)) v = '#FORMULA'; }
    if (typeof v === 'string' && v[0] === "'") v = v.slice(1);
    (cells[r] = cells[r] || [])[c] = v;
  };
  const last = () => { for (let r = cells.length - 1; r > 0; r--) if ((cells[r] || []).some((v) => v !== '' && v !== undefined && v !== null)) return r; return 0; };
  const formulas = {};
  const range = (r, c, nr = 1, nc = 1, open = false) => ({
    getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => at(r + i, c + j) ?? '')),
    getValue: () => at(r, c) ?? '', getFormula: () => formulas[r + ':' + c] || '',
    setValues(v) { if (v.length !== nr || v.some((x) => x.length !== nc)) throw new Error('Range size does not match'); v.forEach((row, i) => row.forEach((x, j) => put(r + i, c + j, x))); return this; },
    setValue(v) { put(r, c, v); return this; }, setFormula(f) { formulas[r + ':' + c] = f; return this; },
    setNumberFormat(f) { for (let j = 0; j < nc; j++) if (open) fmt['*:' + (c + j)] = f; else for (let i = 0; i < nr; i++) fmt[(r + i) + ':' + (c + j)] = f; return this; },
    setFontWeight() { return this; }, setBackground() { return this; }, setFontColor() { return this; }
  });
  return {
    name, cells, formulas, getName: () => name, getLastRow: last, getMaxRows: () => max, getMaxColumns: () => maxC,
    insertRowsAfter: (_, n) => { max += n; }, insertColumnsAfter: (_, n) => { maxC += n; }, setFrozenRows() {}, hideSheet() { hidden = true; }, isHidden: () => hidden,
    getRange(a, c, nr, nc) {
      if (typeof a === 'number') return range(a, c, nr, nc);
      const m = /^([A-Z]+)(\d+)(?::([A-Z]+)(\d*))?$/.exec(a); if (!m) throw new Error('Bad range ' + a);
      const c1 = col(m[1]), r1 = +m[2]; if (!m[3]) return range(r1, c1);
      return range(r1, c1, m[4] ? +m[4] - r1 + 1 : 1, col(m[3]) - c1 + 1, !m[4]);
    },
    appendRow(v) { const r = last() + 1; v.forEach((x, i) => put(r, i + 1, x)); }
  };
}
function world({ seed, fingerprint } = {}) {
  const sheets = [], props = {}, cache = {}, files = {}; let tz = 'GMT', locked = false, ids = 0;
  const book = { getSheetByName: (n) => sheets.find((s) => s.name === n) || null, getSheets: () => sheets, insertSheet: (n) => { const s = makeSheet(n); sheets.push(s); return s; }, getSpreadsheetTimeZone: () => tz, setSpreadsheetTimeZone: (t) => { tz = t; }, setSpreadsheetLocale() {}, getUrl: () => 'https://sheet' };
  const store = { getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = String(v); } };
  const folder = (id) => ({ getId: () => id, createFile: (b) => { const f = 'file' + String(++ids).padStart(26, '0'); files[f] = b; return { getUrl: () => `https://drive.google.com/file/d/${f}/view` }; } });
  const ctx = {
    console, SpreadsheetApp: { getActiveSpreadsheet: () => book, openById: () => book, flush() {} },
    PropertiesService: { getScriptProperties: () => store }, CacheService: { getScriptCache: () => ({ get: (k) => cache[k] ?? null, put: (k, v) => { cache[k] = v; }, remove: (k) => { delete cache[k]; } }) },
    LockService: { getScriptLock: () => ({ tryLock: () => (locked ? false : (locked = true)), releaseLock: () => { locked = false; } }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (t) => ({ setMimeType: () => t }) }, Logger: { log() {} },
    Utilities: { DigestAlgorithm: { SHA_256: 'sha256' }, computeDigest: (a, s) => [...new Int8Array(crypto.createHash(a).update(s).digest())], getUuid: () => crypto.randomUUID(), base64Decode: (s) => [...Buffer.from(s, 'base64')], base64Encode: (b) => Buffer.from(b).toString('base64'), newBlob: (b, t, n) => ({ getBytes: () => b, getContentType: () => t, getName: () => n }) },
    DriveApp: { getFolderById: folder, createFolder: () => folder('folder1'), getFileById: (id) => { if (!files[id]) throw new Error('no file'); return { getBlob: () => files[id] }; } }
  };
  vm.createContext(ctx);
  // Runs the same single file that is pasted into Apps Script.
  vm.runInContext(require('../scripts/build.js').script(), ctx, { filename: 'AtoZ.gs' });
  if (fingerprint) ctx.KEY_FINGERPRINT = fingerprint;
  ctx.firstRun();
  if (seed) seed({ book, sheet: (n) => book.getSheetByName(n), ctx });
  const post = (action, data, key = props.API_KEY) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ key, action, data }) } }));
  return { ctx, book, sheet: (n) => book.getSheetByName(n), props, files, post, key: () => props.API_KEY };
}
// LR DATA is a formula in the real sheet; here it is filled with the same invented LRs as the demo.
function demoSeed({ sheet }) {
  global.Core = require('../public/core.js'); const db = require('../public/demo.js').seed(Date.now());
  const u = sheet('USERS'), d = sheet('LR DATA');
  u.getRange(2, 2, db.users.length + 1, 1).setNumberFormat('@');
  db.users.concat({ name: 'Old Staff', pin: '4444', role: 'OPERATOR', branch: 'DELHI', active: false }).forEach((x, i) => u.getRange(i + 2, 1, 1, 5).setValues([[x.name, x.pin, x.role, x.branch, x.active ? 'YES' : 'NO']]));
  ['KUNDLI', 'DELHI', 'BORDER'].forEach((b, i) => sheet('LISTS').getRange(i + 2, 11).setValue(b));
  db.lrs.forEach((l, i) => { const r = Array(22).fill(''); r[0] = l.lr; r[1] = new Date(l.date); r[2] = l.party; r[3] = l.branch; r[4] = l.from; r[5] = l.to; r[6] = l.vehicle; r[7] = l.billNo; for (let c = 9; c < 19; c++) r[c] = 0; r[9] = l.freight; r[16] = l.billing; r[19] = l.ch; d.getRange(i + 2, 1, 1, 22).setValues([r]); });
}
module.exports = { world, demoSeed };
