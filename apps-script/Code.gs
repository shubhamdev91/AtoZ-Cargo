/*
 * AtoZ Cargo expense tool: the part that lives inside the Google Sheet.
 * Paste the one file AtoZ.gs in the Sheet at Extensions > Apps Script. Steps are in docs/SETUP.md.
 *
 * First time: run firstRun() once, then Deploy > New deployment > Web app
 * (Execute as: Me, Who has access: Anyone). Requests without the secret key are refused.
 */
var SHEET_ID = ''; // leave empty if this script was opened from inside the Sheet (Extensions > Apps Script)
var KEY_FINGERPRINT = ''; // optional: SHA-256 of the app's key. Then no key is made here and none has to be copied
var TZ = 'Asia/Kolkata';
var LAKH = '[>=10000000]##\\,##\\,##\\,##0;[>=100000]##\\,##\\,##0;#,##0'; // 12,34,567

function book_() { return SHEET_ID ? SpreadsheetApp.openById(SHEET_ID) : SpreadsheetApp.getActiveSpreadsheet(); }
function tab_(name) { var s = book_().getSheetByName(name); if (!s) throw new Error('Tab missing: ' + name + '. Run firstRun() again.'); return s; }

/* ---------- run by hand ---------- */

function firstRun() {
  setup();
  var p = PropertiesService.getScriptProperties();
  photoFolder_();
  if (KEY_FINGERPRINT) { Logger.log('Ready. Now use Deploy > New deployment > Web app.'); return; }
  if (!p.getProperty('API_KEY')) p.setProperty('API_KEY', (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''));
  Logger.log('SHEET_API_KEY = ' + p.getProperty('API_KEY'));
  Logger.log('Copy this key. Now use Deploy > New deployment > Web app.');
}

// Builds missing tabs and puts every formula back. Never deletes what you typed.
function setup() {
  var ss = book_();
  if (ss.getSpreadsheetTimeZone() !== TZ) ss.setSpreadsheetTimeZone(TZ);
  ss.setSpreadsheetLocale('en_GB'); // so 5/12 is 5 December, not May 12
  Spec.TABS.forEach(function (t) {
    var sh = ss.getSheetByName(t.name), isNew = !sh;
    if (isNew) sh = ss.insertSheet(t.name, ss.getSheets().length);
    var need = t.paste ? 53 : Math.max((t.headers || []).length, 14);
    if (sh.getMaxColumns() < need) sh.insertColumnsAfter(sh.getMaxColumns(), need - sh.getMaxColumns());
    if (isNew && t.headers) sh.getRange(t.header, 1, 1, t.headers.length).setValues([t.headers]).setFontWeight('bold').setBackground('#111111').setFontColor('#ffffff');
    if (isNew && t.header) sh.setFrozenRows(t.header);
    if (isNew && t.note && t.header === 3) sh.getRange('A1').setValue(t.note);
    Object.keys(t.cells).forEach(function (a) {
      if (!isNew && (t.name === 'TO BILL' || t.name === 'NOT BILLED') && a === 'B2') return; // keep the chosen customer
      var r = sh.getRange(a), v = t.cells[a];
      if (String(v).charAt(0) === '=') { if (r.getFormula() !== v) r.setFormula(v); } else if (r.getValue() !== v) r.setValue(v);
    });
    (t.money || []).forEach(function (a) { sh.getRange(a).setNumberFormat(LAKH); });
    (t.days || []).forEach(function (a) { sh.getRange(a).setNumberFormat('dd-mmm-yy'); });
    (t.dates || []).forEach(function (a) { sh.getRange(a).setNumberFormat('dd-mmm-yy hh:mm'); });
    (t.percent || []).forEach(function (a) { sh.getRange(a).setNumberFormat('0.0%'); });
    (t.text || []).forEach(function (a) { sh.getRange(a).setNumberFormat('@'); });
    if (t.hidden) sh.hideSheet();
  });
  room_();
  var li = tab_('LISTS');
  if (li.getLastRow() < 2) {
    var rows = Core.TYPES.concat(Core.OFFICE_TYPES).map(function (t) { return [t.id, t.en, t.hi, t.head, t.charge, t.photo, t.limit || '', t.reasons.join('\n'), 'YES']; });
    li.getRange(2, 1, rows.length, 9).setValues(rows);
    li.getRange('K2').setValue('HEAD OFFICE');
    li.getRange('M2').setValue('Daily report email (leave empty for none)');
  }
}

// The summary tabs list every LR, so they need more rows as the register grows. Without room their formulas show an error.
function room_() {
  var reg = book_().getSheetByName('GR REGISTER').getLastRow();
  ['LR DATA', 'LR SUMMARY', 'BILL SUMMARY', 'NOT BILLED'].forEach(function (n) { var sh = tab_(n), max = sh.getMaxRows(); if (max < reg + 300) sh.insertRowsAfter(max, reg + 2000 - max); });
}

// Optional: run once to get the evening report. Needs an email address in LISTS N2.
function startDailyReport() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'dailyReport') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('dailyReport').timeBased().everyDays(1).atHour(19).inTimezone(TZ).create();
}
function dailyReport() {
  var to = String(tab_('LISTS').getRange('N2').getValue()).trim();
  if (to.indexOf('@') < 1) return;
  var d = tab_('DASHBOARD').getRange('A5:C10').getDisplayValues();
  var text = d.map(function (r) { return r[0] + ': ' + (r[1] ? 'Rs ' + r[1] + ' ' : '') + '(' + r[2] + ')'; }).join('\n');
  MailApp.sendEmail(to, 'AtoZ expenses today', text + '\n\nOpen the sheet: ' + book_().getUrl());
}

/* ---------- web app ---------- */

function doGet() { return json_({ ok: true, app: 'AtoZ expense sheet' }); }

function keyOk_(key) {
  if (typeof key !== 'string' || !key) return false;
  if (!KEY_FINGERPRINT) return key === PropertiesService.getScriptProperties().getProperty('API_KEY');
  var hash = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, key).map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
  return hash === KEY_FINGERPRINT;
}

function doPost(e) {
  var q;
  try { q = JSON.parse(e.postData.contents); } catch (x) { return json_({ ok: false, code: 'BAD', message: 'Bad request' }); }
  if (!keyOk_(q && q.key)) return json_({ ok: false, code: 'KEY', message: 'Not allowed' });
  if (['login', 'names', 'boot', 'lrInfo', 'add', 'get', 'list', 'decide', 'pay', 'setCharge', 'cancel', 'setLr', 'link', 'photo'].indexOf(q.action) < 0) return json_({ ok: false, code: 'ACTION', message: 'Unknown action' });
  var writes = ['login', 'add', 'decide', 'pay', 'setCharge', 'cancel', 'setLr', 'link'].indexOf(q.action) >= 0, lock;
  try {
    // One writer at a time, so two people can never get the same entry number.
    if (writes) { lock = LockService.getScriptLock(); if (!lock.tryLock(25000)) throw Core.Fail('BUSY', 'Sheet is busy. Try again'); }
    var out = Core.service(sheetStore_())[q.action](q.data || {});
    if (writes) SpreadsheetApp.flush();
    return json_({ ok: true, data: out });
  } catch (err) {
    if (err.code) return json_({ ok: false, code: err.code, message: err.message });
    console.error(err && err.stack || err);
    return json_({ ok: false, code: 'SERVER', message: 'Could not reach the sheet. Try again' });
  } finally { if (lock) lock.releaseLock(); }
}
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/* ---------- the store that Core.service() talks to ---------- */

function photoFolder_() {
  var p = PropertiesService.getScriptProperties(), id = p.getProperty('PHOTO_FOLDER');
  if (id) { try { return DriveApp.getFolderById(id); } catch (x) { /* deleted: make a new one */ } }
  var f = DriveApp.createFolder('AtoZ expense photos'); p.setProperty('PHOTO_FOLDER', f.getId()); return f;
}

// Text that starts with = + - @ would become a formula in the sheet. Keep it as text.
function safe_(v) { return typeof v === 'string' && /^[=+\-@]/.test(v) ? "'" + v : v; }

function sheetStore_() {
  var K = Spec.EXP.map(function (c) { return c[0]; }), W = K.length, memo = {};
  function values(name, cols) {
    var sh = tab_(name), n = sh.getLastRow();
    return n < 2 ? [] : sh.getRange(2, 1, n - 1, cols).getValues();
  }
  function ms(v) { return v instanceof Date ? v.getTime() : (v ? new Date(v).getTime() || 0 : 0); }
  function str(v) { return v === null || v === undefined ? '' : String(v).trim(); }
  function yes(v) { return str(v).toUpperCase() === 'YES' || v === true; }
  function num(v) { return typeof v === 'number' ? v : 0; }

  var store = {
    now: function () { return Date.now(); },
    users: function () {
      return memo.users || (memo.users = values('USERS', 5).filter(function (r) { return str(r[0]); }).map(function (r) {
        var role = str(r[2]).toUpperCase();
        return { name: str(r[0]), pin: str(r[1]), role: role === 'ADMIN' || role === 'APPROVER' ? role : 'OPERATOR', branch: str(r[3]), active: str(r[4]).toUpperCase() !== 'NO' && r[4] !== false };  // only a name and a PIN are needed
      }));
    },
    types: function () {
      return memo.types || (memo.types = values('LISTS', 9).filter(function (r) { return str(r[0]) && yes(r[8]); }).map(function (r) {
        var head = str(r[3]).toUpperCase();
        return { id: str(r[0]).toUpperCase(), en: str(r[1]), hi: str(r[2]), head: head, charge: yes(r[4]) ? 'YES' : 'NO', photo: yes(r[5]) ? 'YES' : 'NO', limit: num(r[6]), reasons: str(r[7]).split('\n').map(str).filter(String), office: head === 'OFFICE' };
      }));
    },
    branches: function () { return tab_('LISTS').getRange(2, 11, Math.max(tab_('LISTS').getLastRow() - 1, 1), 1).getValues().map(function (r) { return str(r[0]); }).filter(String); },
    lrs: function () {
      return memo.lrs || (memo.lrs = values('LR DATA', 20).filter(function (r) { return str(r[0]); }).map(function (r) {
        return { lr: Core.normLr(r[0]), date: ms(r[1]), party: str(r[2]), branch: str(r[3]), from: str(r[4]), to: str(r[5]), vehicle: str(r[6]), billNo: str(r[7]), freight: num(r[9]), tds: num(r[10]),
          cost: num(r[9]) + num(r[11]) + num(r[12]) + num(r[13]) + num(r[14]) + num(r[15]), billing: num(r[16]), ch: str(r[19]) };
      }));
    },
    lr: function (no) {
      if (!memo.byLr) { memo.byLr = {}; store.lrs().forEach(function (l) { memo.byLr[l.lr] = l; }); }
      return memo.byLr[no] || null;
    },
    // The formulas in X:AB fill the tab to the bottom, so the last entry is found from column A.
    expenses: function () {
      if (memo.exp) return memo.exp;
      return (memo.exp = values('EXPENSES', W).map(function (r, i) {
        var o = { row: i + 2 };
        K.forEach(function (k, c) { o[k] = r[c]; });
        o.no = str(o.no); o.lr = o.lr === Core.PENDING ? o.lr : (str(o.lr).toUpperCase() === Core.PENDING ? Core.PENDING : Core.normLr(o.lr)); o.amount = num(o.amount);
        ['at', 'decidedAt', 'paidAt'].forEach(function (k) { o[k] = ms(o[k]); });
        ['type', 'reason', 'paidTo', 'branch', 'vehicle', 'by', 'photo', 'status', 'charge', 'why', 'decidedBy', 'note', 'paidBy', 'ref', 'flags', 'cid'].forEach(function (k) { o[k] = str(o[k]); }); o.bill = num(o.bill);
        o.status = o.status.toUpperCase(); o.charge = o.charge.toUpperCase();
        return o;
      }).filter(function (o) { return o.no; }));
    },
    cell: function (k, v) { return (k === 'at' || k === 'decidedAt' || k === 'paidAt') ? (v ? new Date(v) : '') : safe_(v); },
    append: function (rows) {
      var sh = tab_('EXPENSES'), last = store.expenses().reduce(function (a, r) { return Math.max(a, r.row); }, 1), start = last + 1;
      if (sh.getMaxRows() < last + rows.length + 5) sh.insertRowsAfter(sh.getMaxRows(), 500);
      // Plain text, or the sheet turns an LR, a UTR or "5/12" into a number or a date.
      ['lr', 'reason', 'paidTo', 'vehicle', 'why', 'note', 'ref', 'flags', 'cid'].forEach(function (k) { sh.getRange(start, K.indexOf(k) + 1, rows.length, 1).setNumberFormat('@'); });
      sh.getRange(start, 1, rows.length, W).setValues(rows.map(function (r) { return K.map(function (k) { return store.cell(k, r[k]); }); }));
      room_();
      rows.forEach(function (r, i) { r.row = start + i; }); memo.exp = store.expenses().concat(rows);
    },
    update: function (no, patch) {
      var sh = tab_('EXPENSES');
      store.expenses().filter(function (r) { return r.no === no; }).forEach(function (r, i) {
        // A list holds one value for each LR of the entry.
        Object.keys(patch).forEach(function (k) { var v = Array.isArray(patch[k]) ? patch[k][i] : patch[k]; sh.getRange(r.row, K.indexOf(k) + 1).setValue(store.cell(k, v)); r[k] = v; });
      });
    },
    links: function () {
      if (!memo.links) { memo.links = {}; values('LR LINKS', 2).forEach(function (r) { if (str(r[0]) && str(r[1])) memo.links[Core.normLr(r[0])] = Core.normLr(r[1]); }); }
      return memo.links;
    },
    addLink: function (lr, main, by) {
      var sh = tab_('LR LINKS'), at = values('LR LINKS', 1).map(function (r) { return Core.normLr(r[0]); }).indexOf(lr), row = at >= 0 ? at + 2 : sh.getLastRow() + 1;
      sh.getRange(row, 1, 1, 2).setNumberFormat('@'); sh.getRange(row, 1, 1, 4).setValues([[lr, main, by, new Date()]]); store.links()[lr] = main;
    },
    savePhoto: function (data, no) {
      var m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+\/=]+)$/.exec(data);
      if (!m) throw Core.Fail('PHOTO', 'This photo cannot be used. Take it again');
      if (m[2].length > 4200000) throw Core.Fail('PHOTO', 'Photo is too big');
      return photoFolder_().createFile(Utilities.newBlob(Utilities.base64Decode(m[2]), 'image/' + m[1], no + '.' + (m[1] === 'jpeg' ? 'jpg' : m[1]))).getUrl();
    },
    readPhoto: function (url) {
      var m = /[-\w]{25,}/.exec(url); if (!m) throw Core.Fail('NOT_FOUND', 'No photo');
      var b = DriveApp.getFileById(m[0]).getBlob(); return 'data:' + b.getContentType() + ';base64,' + Utilities.base64Encode(b.getBytes());
    },
    log: function (who, what, no, text) { tab_('LOG').appendRow([new Date(), safe_(who), what, no, safe_(text)]); },
    fails: function (key, add, seconds) {
      var c = CacheService.getScriptCache(), k = 'pin_' + String(key).toLowerCase();
      if (add === null) { c.remove(k); return 0; }
      var n = Number(c.get(k) || 0) + add; if (add) c.put(k, String(n), seconds); return n;
    }
  };
  return store;
}
