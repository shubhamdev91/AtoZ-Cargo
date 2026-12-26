// Made by "npm run build" from Code.gs, Sheet.gs and public/core.js. Change those files, not this one.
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

/*
 * The Google Sheet: every tab, column and formula in one place.
 * Code.gs uses this to build a new sheet or to repair a formula that someone broke.
 */
var Spec = (function () {
  'use strict';

  // EXPENSES columns A to W are written by the app. X to AB are formulas.
  var EXP = [
    ['no', 'Entry no'], ['at', 'Date & time'], ['lr', 'LR no'], ['type', 'Expense type'], ['amount', 'Amount ₹'], ['reason', 'Reason'], ['paidTo', 'Paid to'],
    ['branch', 'Branch'], ['vehicle', 'Truck no'], ['by', 'Entered by'], ['photo', 'Bill / photo'], ['status', 'Status'], ['charge', 'Bill to customer?'], ['why', 'If not billed, why'],
    ['decidedBy', 'Approved / rejected by'], ['decidedAt', 'Decision time'], ['note', 'Note'], ['paidBy', 'Paid by'], ['paidAt', 'Paid time'], ['ref', 'Payment ref / UTR'],
    ['flags', 'Warnings'], ['bill', 'Customer pays ₹'], ['cid', 'App id']
  ];

  // Sum of counted money on an LR for one register column.
  function head(h) { return '=ARRAYFORMULA(IF($A$4:$A="","",SUMIF(EXPENSES!$C$2:$C&"|"&EXPENSES!$Z$2:$Z,$A$4:$A&"|' + h + '",EXPENSES!$AA$2:$AA)))'; }
  function lr(col) { return "IFNA(VLOOKUP($A$4:$A,'LR DATA'!$A$2:$S," + col + ',FALSE),"")'; }
  function lr0(col) { return "IFNA(VLOOKUP($A$4:$A,'LR DATA'!$A$2:$S," + col + ',FALSE),0)'; }
  function rows(f) { return '=ARRAYFORMULA(IF($A$4:$A="","",' + f + '))'; }
  function total(c) { return '=SUBTOTAL(109,' + c + '4:' + c + ')'; }

  var TABS = [
    { name: 'DASHBOARD', color: '#111111', note: 'What needs your attention today', widths: [230, 150, 90, 40, 210, 130, 90, 40, 210, 130, 90],
      cells: {
        A1: 'AtoZ Cargo Movers: expense control', A2: 'Everything here updates by itself. Do not type on this tab.',
        A4: 'Needs action', B4: 'Amount ₹', C4: 'Count',
        A5: 'Waiting for approval', B5: '=SUMIF(EXPENSES!L2:L,"WAITING",EXPENSES!E2:E)', C5: '=IFERROR(COUNTUNIQUEIFS(EXPENSES!A2:A,EXPENSES!L2:L,"WAITING"),0)',
        A6: 'Approved, not paid yet', B6: '=SUMIF(EXPENSES!L2:L,"APPROVED",EXPENSES!E2:E)', C6: '=IFERROR(COUNTUNIQUEIFS(EXPENSES!A2:A,EXPENSES!L2:L,"APPROVED"),0)',
        A7: 'Add to the next bill', B7: "=SUMIFS('LR SUMMARY'!R4:R,'LR SUMMARY'!P4:P,\"\")", C7: "=COUNTIFS('LR SUMMARY'!R4:R,\">0\",'LR SUMMARY'!P4:P,\"\")",
        A8: 'Missed on bills already made', B8: "=SUM('LR SUMMARY'!R4:R)-B7", C8: "=COUNTIF('LR SUMMARY'!R4:R,\">0\")-C7",
        A9: 'Spent, LR number not made yet', B9: '=SUMIFS(EXPENSES!E2:E,EXPENSES!C2:C,"LR PENDING",EXPENSES!L2:L,"<>REJECTED",EXPENSES!L2:L,"<>CANCELLED")', C9: '=COUNTIFS(EXPENSES!C2:C,"LR PENDING",EXPENSES!L2:L,"<>REJECTED",EXPENSES!L2:L,"<>CANCELLED")',
        A10: 'Problems to check', C10: '=COUNTA(FILTER(CHECKS!A4:A,CHECKS!A4:A<>""))-COUNTIF(CHECKS!A4,"No problems found")',
        A11: 'Not billed, goods at the border', C11: "=COUNTIF('NOT BILLED'!H4:H,\"?*\")",
        A12: 'Paid so far', B12: '=SUMIF(EXPENSES!L2:L,"PAID",EXPENSES!E2:E)', C12: '=IFERROR(COUNTUNIQUEIFS(EXPENSES!A2:A,EXPENSES!L2:L,"PAID"),0)',
        A13: 'LRs in register, not billed yet', B13: "=SUMIF('LR DATA'!H2:H,\"\",'LR DATA'!Q2:Q)", C13: "=COUNTIFS('LR DATA'!A2:A,\"?*\",'LR DATA'!H2:H,\"\",'LR DATA'!Q2:Q,\">0\")",
        E4: 'By expense type', F4: 'Amount ₹', G4: 'Lines',
        E5: '=IFERROR(QUERY(EXPENSES!A2:AA,"select D, sum(AA), count(AA) where AA > 0 group by D order by sum(AA) desc label sum(AA) \'\', count(AA) \'\'",0),"No approved expenses yet")',
        I4: 'By branch', J4: 'Amount ₹', K4: 'Lines',
        I5: '=IFERROR(QUERY(EXPENSES!A2:AA,"select H, sum(AA), count(AA) where AA > 0 group by H order by sum(AA) desc label sum(AA) \'\', count(AA) \'\'",0),"No approved expenses yet")',
        A19: 'By person', B19: 'Entered ₹', C19: 'Lines',
        A20: '=IFERROR(QUERY(EXPENSES!A2:AA,"select J, sum(E), count(E) where A is not null and L <> \'CANCELLED\' group by J order by sum(E) desc label sum(E) \'\', count(E) \'\'",0),"No entries yet")'
      }, money: ['B5:B13', 'F5:F40', 'J5:J40', 'B20:B60'], heads: ['A4:C4', 'E4:G4', 'I4:K4', 'A19:C19'] },

    { name: 'EXPENSES', color: '#111111', header: 1, freezeCols: 3, headers: EXP.map(function (c) { return c[1]; }).concat(['Customer', 'Bill no', 'Register column', 'Counted ₹', 'To bill ₹']),
      widths: [80, 140, 100, 110, 95, 220, 150, 110, 130, 110, 120, 100, 110, 140, 130, 140, 170, 110, 140, 140, 230, 70, 60, 120, 90, 190, 95, 95],
      cells: {
        X1: '={"Customer";ARRAYFORMULA(IF(A2:A="","",IF(C2:C="OFFICE","OFFICE",IF(C2:C="LR PENDING","LR PENDING",IFNA(VLOOKUP(C2:C&"",\'LR DATA\'!A2:S,3,FALSE),"NOT IN REGISTER")))))}',
        Y1: '={"Bill no";ARRAYFORMULA(IF(A2:A="","",IFNA(VLOOKUP(C2:C&"",\'LR DATA\'!A2:S,8,FALSE),"")))}',
        Z1: '={"Register column";ARRAYFORMULA(IF(A2:A="","",IFNA(VLOOKUP(D2:D,LISTS!A2:D,4,FALSE),"N/A")))}',
        AA1: '={"Counted ₹";ARRAYFORMULA(IF(A2:A="","",IF((L2:L="APPROVED")+(L2:L="PAID"),E2:E,0)))}',
        AB1: '={"To bill ₹";ARRAYFORMULA(IF(A2:A="","",IF((M2:M="YES")*(AA2:AA<>0),IF(ISNUMBER(V2:V),V2:V,AA2:AA),0)))}'
      }, money: ['E2:E', 'V2:V', 'AA2:AB'], dates: ['B2:B', 'P2:P', 'S2:S'], text: ['C2:C', 'F2:G', 'I2:I', 'N2:N', 'Q2:Q', 'T2:U', 'W2:W'] },

    { name: 'LR SUMMARY', color: '#111111', header: 3, freezeCols: 1, note: 'One row per LR: what was spent, what the customer must pay, and whether it reached the bill. Row 2 adds up the rows you can see, so filter by customer or branch.',
      headers: ['LR no', 'Date', 'Customer', 'Branch', 'Route', 'Truck no', 'Truck paid ₹', 'Detention ₹', 'Labour ₹', 'Custom & slot ₹', 'Commission ₹', 'Other ₹', 'Total spent ₹', 'Waiting ₹', 'Customer must pay ₹', 'Bill no', 'Extra on bill ₹', 'Still to recover ₹', 'Billing status', 'Register cost ₹', 'Billing ₹', 'Profit ₹', 'Main LR (linked job)', 'Whole job spent ₹'],
      widths: [100, 95, 120, 120, 230, 130, 95, 95, 95, 105, 105, 95, 105, 95, 110, 100, 100, 110, 230, 105, 105, 105, 110, 105],
      cells: {
        A2: '=COUNTA(FILTER(A4:A,A4:A<>""))&" LRs"',
        A4: '=LET(k,\'LR DATA\'!A2:A,d,\'LR DATA\'!B2:B,seen,ARRAYFORMULA(COUNTIF(EXPENSES!C2:C,k)>0),r,IFNA(SORT(FILTER(k,k<>""),FILTER(seen,k<>""),FALSE,FILTER(ARRAYFORMULA(IF(ISNUMBER(d),d,0)),k<>""),FALSE),""),e,IFNA(UNIQUE(FILTER(ARRAYFORMULA(EXPENSES!C2:C&""),EXPENSES!C2:C<>"",EXPENSES!C2:C<>"OFFICE")),""),x,IFNA(FILTER(e,ISNA(MATCH(e,r,0))),""),a,VSTACK(x,r),FILTER(a,a<>""))',
        B4: rows(lr(2)), C4: rows("IF($A$4:$A=\"LR PENDING\",\"LR PENDING\",IFNA(VLOOKUP($A$4:$A,'LR DATA'!$A$2:$S,3,FALSE),\"NOT IN REGISTER\"))"), D4: rows(lr(4)),
        E4: rows('IF(' + lr(5) + '="","",' + lr(5) + '&" → "&' + lr(6) + ')'), F4: rows(lr(7)),
        G4: head('FREIGHT'), H4: head('DETENTION'), I4: head('LOADING & UNLOADING'), J4: head('CUSTOM & SLOT CHARGES'), K4: head('COMMISSION'), L4: head('N/A'),
        M4: rows('SUMIF(EXPENSES!$C$2:$C,$A$4:$A,EXPENSES!$AA$2:$AA)'),
        N4: rows('SUMIF(EXPENSES!$C$2:$C&"|"&EXPENSES!$L$2:$L,$A$4:$A&"|WAITING",EXPENSES!$E$2:$E)'),
        O4: rows('SUMIF(EXPENSES!$C$2:$C,$A$4:$A,EXPENSES!$AB$2:$AB)'),
        P4: rows(lr(8)),
        Q4: rows(lr0(18) + "+SUMIF('EXTRA BILLS'!$C$2:$C,$A$4:$A,'EXTRA BILLS'!$D$2:$D)"),
        // Several LRs can share one bill and the extra is often typed on only one of them, so compare bill totals and share the gap.
        R4: '=LET(o,O4:O,q,Q4:Q,p,P4:P,bo,ARRAYFORMULA(SUMIF(p,p,o)),bq,ARRAYFORMULA(SUMIF(p,p,q)),ARRAYFORMULA(IF(A4:A="","",ROUND(IF(N(+o)=0,0,IF(p="",IF(o>q,o-q,0),IF(bo>bq,o*(bo-bq)/bo,0))),2))))',
        S4: rows('IF(O4:O=0,"",IF(R4:R=0,"OK, on the bill",IF(P4:P="","ADD TO BILL","MISSED: bill "&P4:P&" already made")))'),
        T4: rows([10, 12, 13, 14, 15, 16].map(lr0).join('+')), U4: rows(lr0(17)), V4: rows('IF(U4:U=0,"",U4:U-T4:T)'),
        W4: rows("IFNA(VLOOKUP($A$4:$A,'LR LINKS'!$A$2:$B,2,FALSE),IF(COUNTIF('LR LINKS'!$B$2:$B,$A$4:$A),$A$4:$A,\"\"))"),
        X4: rows('IF(W4:W="",M4:M,SUMIF(W4:W,W4:W,M4:M))')
      }, totals: 'GHIJKLMNOQRTUV', money: ['G2:O', 'Q2:R', 'T2:V', 'X2:X'], days: ['B4:B'] },

    { name: 'BILL SUMMARY', color: '#111111', header: 3, freezeCols: 1, note: 'One row per bill: every LR on it, what it was billed, and any expense the customer should have paid but did not.',
      headers: ['Bill no', 'Bill date', 'Customer', 'LRs', 'LR numbers', 'Bill total ₹', 'Agreed billing ₹', 'Billed less than agreed ₹', 'Spent in tool ₹', 'Customer must pay ₹', 'Extra on bill ₹', 'Missed ₹', 'Register cost ₹', 'Profit ₹'],
      widths: [130, 95, 120, 60, 260, 110, 110, 130, 110, 120, 110, 100, 110, 110],
      cells: {
        A2: '=COUNTA(FILTER(A4:A,A4:A<>""))&" bills"',
        A4: '=IFNA(LET(b,\'LR DATA\'!H2:H,d,\'LR DATA\'!I2:I,q,UNIQUE(FILTER(b,b<>"")),SORT(q,ARRAYFORMULA(SUMIF(\'LR SUMMARY\'!P4:P,q,\'LR SUMMARY\'!O4:O)>0),FALSE,ARRAYFORMULA(N(IFNA(VLOOKUP(q,\'LR DATA\'!H2:I,2,FALSE),0))),FALSE)),"")',
        B4: rows("IFNA(VLOOKUP($A$4:$A,'LR DATA'!$H$2:$I,2,FALSE),\"\")"), C4: rows("IFNA(XLOOKUP($A$4:$A,'LR DATA'!$H$2:$H,'LR DATA'!$C$2:$C),\"\")"), D4: rows("COUNTIF('LR DATA'!$H$2:$H,$A$4:$A)"),
        E4: '=MAP(A4:A,LAMBDA(b,IF(b="","",TEXTJOIN(", ",TRUE,FILTER(\'LR DATA\'!$A$2:$A,\'LR DATA\'!$H$2:$H=b)))))',
        F4: rows("SUMIF('LR DATA'!$H$2:$H,$A$4:$A,'LR DATA'!$S$2:$S)"), G4: rows("SUMIF('LR DATA'!$H$2:$H,$A$4:$A,'LR DATA'!$Q$2:$Q)"), H4: rows('IF((F4:F>0)*(G4:G>F4:F+1),G4:G-F4:F,0)'),
        I4: rows("SUMIF('LR SUMMARY'!$P$4:$P,$A$4:$A,'LR SUMMARY'!$M$4:$M)"), J4: rows("SUMIF('LR SUMMARY'!$P$4:$P,$A$4:$A,'LR SUMMARY'!$O$4:$O)"), K4: rows("SUMIF('LR SUMMARY'!$P$4:$P,$A$4:$A,'LR SUMMARY'!$Q$4:$Q)"), L4: rows("SUMIF('LR SUMMARY'!$P$4:$P,$A$4:$A,'LR SUMMARY'!$R$4:$R)"),
        M4: rows("SUMIF('LR SUMMARY'!$P$4:$P,$A$4:$A,'LR SUMMARY'!$T$4:$T)"), N4: rows('F4:F-M4:M')
      }, totals: 'FGHIJKLMN', money: ['F2:N'], days: ['B4:B'] },

    { name: 'CUSTOMER SUMMARY', color: '#111111', header: 3, freezeCols: 1, note: 'One row per customer: billing, what is not billed yet, and extra expenses still to recover.',
      headers: ['Customer', 'LRs', 'Agreed billing ₹', 'LRs not billed', 'Not billed yet ₹', 'Spent in tool ₹', 'Waiting ₹', 'Customer must pay ₹', 'Still to recover ₹', 'Extra cost we bear ₹', 'Register cost ₹', 'Profit ₹', 'Profit %'],
      widths: [160, 70, 125, 100, 120, 120, 100, 135, 130, 140, 120, 120, 80],
      cells: {
        A2: '=COUNTA(FILTER(A4:A,A4:A<>""))&" customers"',
        A4: '=IFNA(LET(c,\'LR DATA\'!C2:C,q,UNIQUE(FILTER(c,c<>"")),SORT(q,ARRAYFORMULA(SUMIF(\'LR DATA\'!C2:C,q,\'LR DATA\'!Q2:Q)),FALSE)),"")',
        B4: rows("COUNTIF('LR DATA'!$C$2:$C,$A$4:$A)"), C4: rows("SUMIF('LR DATA'!$C$2:$C,$A$4:$A,'LR DATA'!$Q$2:$Q)"),
        D4: rows("COUNTIF('LR DATA'!$C$2:$C&\"|\"&'LR DATA'!$H$2:$H&\"|\"&('LR DATA'!$Q$2:$Q>0),$A$4:$A&\"||TRUE\")"), E4: rows("SUMIF('LR DATA'!$C$2:$C&\"|\"&'LR DATA'!$H$2:$H,$A$4:$A&\"|\",'LR DATA'!$Q$2:$Q)"),
        F4: rows("SUMIF('LR SUMMARY'!$C$4:$C,$A$4:$A,'LR SUMMARY'!$M$4:$M)"), G4: rows("SUMIF('LR SUMMARY'!$C$4:$C,$A$4:$A,'LR SUMMARY'!$N$4:$N)"), H4: rows("SUMIF('LR SUMMARY'!$C$4:$C,$A$4:$A,'LR SUMMARY'!$O$4:$O)"), I4: rows("SUMIF('LR SUMMARY'!$C$4:$C,$A$4:$A,'LR SUMMARY'!$R$4:$R)"),
        J4: rows(['AA', 'AB'].map(function (c) { return 'SUMIF(EXPENSES!$X$2:$X&"|"&((EXPENSES!$Z$2:$Z="FREIGHT")+(EXPENSES!$Z$2:$Z="COMMISSION")),$A$4:$A&"|0",EXPENSES!$' + c + '$2:$' + c + ')'; }).join('-')),
        K4: rows("SUMIF('LR SUMMARY'!$C$4:$C,$A$4:$A,'LR SUMMARY'!$T$4:$T)"), L4: rows("SUMIF('LR SUMMARY'!$C$4:$C,$A$4:$A,'LR SUMMARY'!$V$4:$V)"), M4: rows('IF(C4:C=0,"",L4:L/C4:C)')
      }, totals: 'BCDEFGHIJKL', money: ['C2:C', 'E2:L'], percent: ['M4:M'] },

    { name: 'TO BILL', color: '#c62828', header: 3, freezeCols: 2, note: 'Open this before making any bill. It lists every approved expense the customer must pay that is not on a bill yet. Choose a customer in B2, or clear B2 to see all.',
      headers: ['Customer', 'LR no', 'Entry no', 'Date', 'Expense', 'Amount ₹', 'Reason', 'Bill / photo', 'Bill no', 'What to do'],
      widths: [130, 110, 80, 100, 120, 100, 240, 130, 100, 320],
      cells: {
        A2: 'Customer →', B2: 'ALL', E2: 'Total', F2: '=SUM(F4:F)',
        A4: '=LET(l,ARRAYFORMULA(EXPENSES!C2:C&""),gap,ARRAYFORMULA(IFNA(VLOOKUP(l,\'LR SUMMARY\'!A4:R,18,FALSE),0)),b,EXPENSES!Y2:Y,w,ARRAYFORMULA(IF(b="","Add to the next bill as OTHER","Bill "&b&" is already made. Raise an extra bill and write it in EXTRA BILLS")),t,HSTACK(EXPENSES!X2:X,l,EXPENSES!A2:B,EXPENSES!D2:D,EXPENSES!AB2:AB,EXPENSES!F2:F,EXPENSES!K2:K,b,w),IFNA(SORT(FILTER(t,ARRAYFORMULA(N(+EXPENSES!AB2:AB)>0),ARRAYFORMULA(N(+gap)>0),ARRAYFORMULA((B2="ALL")+(B2="")+(EXPENSES!X2:X=B2)>0)),1,TRUE,2,TRUE,3,TRUE),"Nothing to add"))'
      }, money: ['F2:F'], days: ['D4:D'] },

    { name: 'NOT BILLED', color: '#c62828', header: 3, freezeCols: 2, note: 'Every LR that has no bill yet, oldest first, and where the goods are lying. Choose a customer in B2, or clear B2 to see all.',
      headers: ['Customer', 'LR no', 'Date', 'Days', 'From', 'To', 'Truck no', 'Godown', 'POD received', 'Billing ₹', 'Extra to add ₹', 'What to do'],
      widths: [130, 110, 95, 65, 150, 150, 130, 110, 110, 110, 110, 220],
      cells: {
        A2: 'Customer →', B2: 'ALL', I2: 'Total', J2: '=SUM(J4:J)', K2: '=SUM(K4:K)',
        A4: '=LET(k,\'LR DATA\'!A2:A,c,\'LR DATA\'!C2:C,d,\'LR DATA\'!B2:B,g,\'LR DATA\'!U2:U,pod,\'LR DATA\'!V2:V,amt,\'LR DATA\'!Q2:Q,x,ARRAYFORMULA(IFNA(VLOOKUP(k,\'LR SUMMARY\'!A4:R,18,FALSE),0)),' +
          't,HSTACK(c,k,d,ARRAYFORMULA(IF(ISNUMBER(d),INT(TODAY()-d),"")),\'LR DATA\'!E2:G,ARRAYFORMULA(IF(REGEXMATCH(g,"^(OTHER|DELIVERED|SURVEY|IMPORT|EXPORT)?$"),"",g)),pod,amt,x,ARRAYFORMULA(IF(ISNUMBER(pod),"POD is here. Make the bill","Get the POD"))),' +
          'IFNA(SORT(FILTER(t,k<>"",\'LR DATA\'!H2:H="",ARRAYFORMULA(N(+amt)>0),ARRAYFORMULA((B2="ALL")+(B2="")+(c=B2)>0)),3,TRUE),"Everything is billed"))'
      }, money: ['J2:K'], days: ['C4:C', 'I4:I'] },

    { name: 'CHECKS', color: '#c62828', header: 3, note: 'Problems found automatically. Each one tells you what to do.',
      headers: ['Problem', 'Entry / LR', 'LR no', 'Amount ₹', 'Entered by', 'Date', 'Customer', 'What to do'],
      widths: [260, 100, 110, 100, 130, 100, 130, 420],
      cells: {
        A4: '=LET(no,EXPENSES!A2:A,at,EXPENSES!B2:B,l,EXPENSES!C2:C,am,EXPENSES!E2:E,by,EXPENSES!J2:J,st,EXPENSES!L2:L,fl,EXPENSES!U2:U,cu,EXPENSES!X2:X,' +
          'alive,ARRAYFORMULA((st="WAITING")+(st="APPROVED")+(st="PAID")>0),' +
          'one,IFNA(FILTER(HSTACK(fl,no,l,am,by,at,cu,ARRAYFORMULA(IF(st="WAITING","Check before you approve","Already "&LOWER(st)&". Check once"))),alive,fl<>""),""),' +
          'old,IFNA(FILTER(HSTACK(ARRAYFORMULA(IF(no="","","WAITING MORE THAN 2 DAYS")),no,l,am,by,at,cu,ARRAYFORMULA(IF(no="","","Approve or reject it"))),st="WAITING",ARRAYFORMULA(N(+at)<NOW()-2)),""),' +
          'x,\'LR SUMMARY\'!A4:A,rc,ARRAYFORMULA(IFNA(VLOOKUP(x,\'LR DATA\'!A2:S,12,FALSE)+VLOOKUP(x,\'LR DATA\'!A2:S,13,FALSE)+VLOOKUP(x,\'LR DATA\'!A2:S,14,FALSE),0)),' +
          'tc,ARRAYFORMULA(N(+\'LR SUMMARY\'!H4:H)+N(+\'LR SUMMARY\'!I4:I)+N(+\'LR SUMMARY\'!J4:J)),' +
          'df,IFNA(FILTER(HSTACK(ARRAYFORMULA(IF(x="","","REGISTER AND TOOL DO NOT MATCH")),x,x,ARRAYFORMULA(rc-tc),ARRAYFORMULA(IF(x="","","")),\'LR SUMMARY\'!B4:B,\'LR SUMMARY\'!C4:C,ARRAYFORMULA("Detention + labour + custom: register "&TEXT(rc,"#,##0")&", tool "&TEXT(tc,"#,##0")&". Correct the register")),tc>0,ARRAYFORMULA(ABS(rc-tc)>1)),""),' +
          'k,\'LR DATA\'!A2:A,two,IFNA(FILTER(HSTACK(ARRAYFORMULA(IF(k="","","SAME LR TWICE IN REGISTER")),k,ARRAYFORMULA(REGEXEXTRACT(k&"","^[^/]*")),\'LR DATA\'!Q2:Q,ARRAYFORMULA(IF(k="","","")),\'LR DATA\'!B2:C,ARRAYFORMULA(IF(k="","","Keep one row in GR REGISTER"))),REGEXMATCH(k&"","^\\d{4,}/\\d+$")),""),' +
          'need,{"GR NO.";"Date";"BILLING PARTY";"BRANCH";"From";"TO";"VEHICLE NO.";"CH. NO.";"BILL NO.";"B.DATE";"FRIEGHT";"TDS";"DETENTION";"LOADING & UNLOADING";"CUSTOM & SLOT CHARGES";"N/A";"COMMISSION";"BILLING";"GST";"OTHER";"F.AMT";"WAREHOUSE";"POD RECEIVED DATE"},' +
          'gone,IFNA(FILTER(need,ISNA(MATCH(need,ARRAYFORMULA(TRIM(INDIRECT("\'GR REGISTER\'!1:1"))),0))),""),e,ARRAYFORMULA(IF(gone="","","")),' +
          'miss,HSTACK(ARRAYFORMULA(IF(gone="","","COLUMN MISSING IN GR REGISTER")),gone,e,e,e,e,e,ARRAYFORMULA(IF(gone="","","Paste the register with this heading in row 1"))),' +
          'a,ARRAYFORMULA(IFNA(VSTACK(miss,one,old,df,two),"")),f,FILTER(a,INDEX(a,0,1)<>""),IFNA(f,"No problems found"))'
      }, money: ['D4:D'], days: ['F4:F'] },

    { name: 'GR REGISTER', color: '#f5b700', header: 1, paste: true, headers: ['ID', 'POD STATUS', 'BILLING STATUS', 'BRANCH', 'GR NO.', 'Date', 'BILLING PARTY', 'WAREHOUSE', 'Consingor', 'Consignee', 'Nag', 'Weight', 'From', 'TO', 'VEHICLE NO.', 'INVOICE NO', 'Vehicle type', 'SIZE', 'PROFET/LOSS', 'CH. NO.', 'DATE-2', 'FRIEGHT', 'DETENTION', 'LOADING & UNLOADING', 'CUSTOM & SLOT CHARGES', 'N/A', 'COMMISSION', 'TOTAL FRT', 'ADVANCE', 'TDS', 'BALANCE', 'BILLING', 'BROKER NAME.', 'OWN. NAME', 'PAN CARD', 'DECLARATION', 'POD RECEIVED DATE', 'BILL NO.', 'B.DATE', 'GST', 'OTHER', 'F.AMT', 'GRAND TOTAL FREIGHT AMOUNT', 'BILL SUBMISSION DATE', 'COURIER DATE', 'STORAGE DAYS', 'VEHICLE PLACED BY'], cells: {} },
    { name: 'EXTRA BILLS', color: '#f5b700', header: 1, headers: ['Extra bill no', 'Date', 'LR no', 'Amount ₹', 'Remark'], widths: [130, 100, 110, 110, 300], cells: {}, money: ['D2:D'], days: ['B2:B'], text: ['C2:C'] },
    { name: 'USERS', color: '#f5b700', header: 1, headers: ['Name', 'PIN', 'Role', 'Branch', 'Active'], widths: [180, 90, 130, 140, 80], cells: { G1: 'Add a person: type a name and a 4-digit PIN in the yellow cells. They can log in at once.', G2: 'Remove a person: change Active to NO.', G3: 'Approver (can approve and pay): change Role to APPROVER and use 6 digits.' }, text: ['B2:B'] },
    { name: 'LISTS', color: '#f5b700', header: 1, headers: ['Type', 'English', 'Hindi', 'Register column', 'Bill to customer?', 'Photo needed?', 'Limit ₹', 'Reasons (English|Hindi, one per line)', 'Active', '', 'Branches', '', 'Setting', 'Value'], widths: [120, 140, 150, 200, 130, 115, 90, 300, 70, 30, 150, 30, 200, 240], cells: {} },
    { name: 'LR LINKS', color: '#9e9e9e', header: 1, headers: ['LR no', 'Main LR', 'Linked by', 'Date'], widths: [120, 120, 140, 140], cells: {}, text: ['A2:B'], dates: ['D2:D'] },
    { name: 'LOG', color: '#9e9e9e', header: 1, headers: ['Time', 'Who', 'What', 'Entry no', 'Detail'], widths: [150, 140, 120, 90, 420], cells: {}, dates: ['A2:A'] },
    { name: 'LR DATA', color: '#9e9e9e', header: 1, hidden: true, headers: ['LR no', 'Date', 'Customer', 'Branch', 'From', 'To', 'Truck no', 'Bill no', 'Bill date', 'Truck freight ₹', 'TDS ₹', 'Detention ₹', 'Labour ₹', 'Custom & slot ₹', 'Other ₹', 'Commission ₹', 'Billing ₹', 'Extra on bill ₹', 'Bill total ₹', 'Challan no', 'Godown', 'POD received'],
      // Register columns are found by their heading, so it does not matter which office format is pasted.
      // Some rows have no real LR number and share a name (W/G, V/RETURN). The second one becomes W/G/2, so every row keeps its own money.
      // INDIRECT keeps this working when the office deletes rows or replaces the whole GR REGISTER tab.
      cells: { A2: '=LET(hdr,INDIRECT("\'GR REGISTER\'!1:1"),reg,OFFSET(hdr,1,0,ROWS(INDIRECT("\'GR REGISTER\'!A:A"))-1),h,ARRAYFORMULA(TRIM(hdr)),line,SEQUENCE(ROWS(reg)),colm,LAMBDA(n,INDEX(reg,0,MATCH(n,h,0))),' +
        'txt,LAMBDA(n,ARRAYFORMULA(IF(line>0,UPPER(TRIM(IFNA(colm(n),"")&""))))),num,LAMBDA(n,ARRAYFORMULA(IF(line>0,IF(ISNUMBER(colm(n)),colm(n),0)))),dte,LAMBDA(n,ARRAYFORMULA(IF(line>0,IF(ISNUMBER(colm(n)),colm(n),"")))),' +
        'lr,ARRAYFORMULA(SUBSTITUTE(txt("GR NO.")," ","")),srt,SORT(HSTACK(lr,line),1,TRUE,2,TRUE),name,INDEX(srt,0,1),nth,SORT(ARRAYFORMULA(line-MATCH(name,name,0)+1),INDEX(srt,0,2),TRUE),key,ARRAYFORMULA(IF((lr="")+(nth=1),lr,lr&"/"&nth)),' +
        'party,txt("BILLING PARTY"),billed,ARRAYFORMULA(num("GST")+num("OTHER")+num("F.AMT")),' +
        'all,HSTACK(key,dte("Date"),party,txt("BRANCH"),txt("From"),txt("TO"),txt("VEHICLE NO."),txt("BILL NO."),dte("B.DATE"),num("FRIEGHT"),num("TDS"),num("DETENTION"),num("LOADING & UNLOADING"),num("CUSTOM & SLOT CHARGES"),num("N/A"),num("COMMISSION"),num("BILLING"),num("OTHER"),billed,txt("CH. NO."),txt("WAREHOUSE"),dte("POD RECEIVED DATE")),' +
        'IFNA(FILTER(all,lr<>"",party<>"",party<>"CANCEL"),""))' }, days: ['B2:B', 'I2:I', 'V2:V'] }
  ];
  TABS.forEach(function (t) { if (t.totals) t.totals.split('').forEach(function (c) { t.cells[c + '2'] = total(c); }); });
  return { EXP: EXP, TABS: TABS };
})();
if (typeof module !== 'undefined') module.exports = Spec;

/*
 * AtoZ Cargo expense rules. One file, used in three places:
 *   - the Google Apps Script that writes to the Google Sheet (copied to apps-script/Core.gs)
 *   - the demo that runs inside the browser
 *   - the automated tests
 * It never touches the network or the sheet itself; it talks to a small "store" object.
 */
var Core = (function () {
  'use strict';

  var OFFICE = 'OFFICE';          // expense that belongs to no LR (rent, salary, stationery...)
  var PENDING = 'LR PENDING';     // money spent before the LR number exists
  var LIVE = { WAITING: 1, APPROVED: 1, PAID: 1 };

  // head = the column of the GR register this cost belongs to.
  // charge = should the customer pay it as an extra on the bill? (approver can change it every time)
  var TYPES = [
    { id: 'ADVANCE', en: 'Truck advance', hi: 'गाड़ी एडवांस', head: 'FREIGHT', charge: 'NO', photo: 'NO', limit: 0, reasons: ['Loading done|लोडिंग हो गई', 'For diesel|डीज़ल के लिए'] },
    { id: 'BALANCE', en: 'Truck balance', hi: 'गाड़ी बैलेंस', head: 'FREIGHT', charge: 'NO', photo: 'NO', limit: 0, reasons: ['POD received|POD मिल गई', 'Truck unloaded|गाड़ी खाली हो गई'] },
    { id: 'LABOUR', en: 'Labour', hi: 'लेबर', head: 'LOADING & UNLOADING', charge: 'YES', photo: 'YES', limit: 5000, reasons: ['Loading|लोडिंग', 'Unloading|अनलोडिंग', 'Shifted to godown|गोदाम में रखा'] },
    { id: 'HYDRA', en: 'Hydra / Crane', hi: 'हाइड्रा / क्रेन', head: 'LOADING & UNLOADING', charge: 'YES', photo: 'YES', limit: 15000, reasons: ['Loading|लोडिंग', 'Unloading|अनलोडिंग', 'Truck stuck|गाड़ी फँस गई'] },
    { id: 'DETENTION', en: 'Detention', hi: 'गाड़ी खड़ी रही', head: 'DETENTION', charge: 'YES', photo: 'YES', limit: 10000, reasons: ['Customer delay|पार्टी ने देर की', 'Papers not ready|पेपर नहीं आए', 'Stopped at border|बॉर्डर पर रुकी', 'Road not ready|रास्ता नहीं मिला', 'Our delay|हमारी तरफ से देर', 'Truck breakdown|गाड़ी खराब'] },
    { id: 'CUSTOM', en: 'Custom / Slot', hi: 'कस्टम / स्लॉट', head: 'CUSTOM & SLOT CHARGES', charge: 'YES', photo: 'YES', limit: 15000, reasons: ['Custom clearance|कस्टम क्लियरेंस', 'Slot booking|स्लॉट बुकिंग', 'Border parking|बॉर्डर पार्किंग'] },
    { id: 'GODOWN', en: 'Godown / Storage', hi: 'गोदाम / स्टोरेज', head: 'N/A', charge: 'YES', photo: 'YES', limit: 10000, reasons: ['Goods kept in godown|माल गोदाम में रखा', 'Customer delay|पार्टी ने देर की', 'Papers not ready|पेपर नहीं आए'] },
    { id: 'RTO', en: 'RTO / Police', hi: 'RTO / पुलिस', head: 'N/A', charge: 'NO', photo: 'NO', limit: 5000, reasons: ['Challan|चालान', 'Police|पुलिस', 'Permit / permission|परमिट / परमिशन'] },
    { id: 'TOLL', en: 'Toll / Weighing', hi: 'टोल / कांटा', head: 'N/A', charge: 'NO', photo: 'YES', limit: 3000, reasons: ['Toll|टोल', 'Weighing|कांटा', 'Parking|पार्किंग'] },
    { id: 'COMMISSION', en: 'Commission', hi: 'कमीशन', head: 'COMMISSION', charge: 'NO', photo: 'NO', limit: 10000, reasons: ['Broker commission|ब्रोकर कमीशन', 'Munshiyana|मुंशियाना'] },
    { id: 'OTHER', en: 'Other', hi: 'दूसरा खर्चा', head: 'N/A', charge: 'NO', photo: 'YES', limit: 3000, reasons: [] }
  ];
  var OFFICE_TYPES = [
    { id: 'RENT', en: 'Rent', hi: 'किराया', limit: 0 },
    { id: 'SALARY', en: 'Salary', hi: 'सैलरी', limit: 0 },
    { id: 'TRAVEL', en: 'Conveyance', hi: 'आना-जाना', limit: 3000 },
    { id: 'OFFICE EXP', en: 'Office items', hi: 'ऑफिस सामान', limit: 3000 },
    { id: 'COURIER', en: 'Courier', hi: 'कूरियर', limit: 1500 },
    { id: 'OWN TRUCK', en: 'Our own truck', hi: 'अपनी गाड़ी', limit: 20000 },
    { id: 'OFFICE OTHER', en: 'Other', hi: 'दूसरा', limit: 3000 }
  ].map(function (t) { t.head = 'OFFICE'; t.charge = 'NO'; t.photo = 'NO'; t.office = true; t.reasons = []; return t; });

  // Every cost goes to the customer unless the owner decides otherwise, and that decision needs a reason.
  var WHY = ['Included in our rate', 'Our mistake', 'Good relation', 'Customer refused'];
  function needsWhy(type) { return !type.office && type.head !== 'FREIGHT' && type.head !== 'COMMISSION'; }

  function Fail(code, message) { var e = new Error(message); e.code = code; return e; }

  // "  135539 - a " -> "135539-A", 135186 -> "135186", 135186.0 -> "135186"
  function normLr(v) {
    var s = String(v === null || v === undefined ? '' : v).trim().toUpperCase();
    if (/^\d+\.0+$/.test(s)) s = s.replace(/\.0+$/, '');
    return s.replace(/\s*-\s*/g, '-').replace(/\s+/g, '');
  }
  function clean(v, max) { return String(v === null || v === undefined ? '' : v).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max || 200); }

  // Accepts 2120, "2,120", "₹2120.50". Anything else is refused.
  function parseAmount(v) {
    var s = String(v === null || v === undefined ? '' : v).replace(/[₹,\s]/g, '');
    if (!/^\d+(\.\d{1,2})?$/.test(s)) return NaN;
    var n = Math.round(parseFloat(s) * 100) / 100;
    return n > 0 && n <= 10000000 ? n : NaN;
  }
  // Split so that the parts always add up to exactly the total (paise go to the first ones).
  function split(total, n) {
    var p = Math.round(total * 100), each = Math.floor(p / n), left = p - each * n, out = [];
    for (var i = 0; i < n; i++) out.push((each + (i < left ? 1 : 0)) / 100);
    return out;
  }
  function sum(list, f) { return Math.round(list.reduce(function (a, x) { return a + (Number(f(x)) || 0); }, 0) * 100) / 100; }
  function rupees(n) {
    var neg = n < 0, s = Math.abs(Math.round(n * 100) / 100).toFixed(2).split('.');
    var i = s[0], last = i.slice(-3), rest = i.slice(0, -3);
    if (rest) last = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + last;
    return (neg ? '-' : '') + '₹' + last + (s[1] === '00' ? '' : '.' + s[1]);
  }

  /*
   * store must provide (all synchronous):
   *   users() types() branches() lrs() lr(no) expenses() append(rows) update(no, patch)
   *   links() addLink(lr, main, by) savePhoto(dataUrl, name) readPhoto(ref)
   *   log(user, action, no, text) fails(key, add|null, seconds) now()
   */
  function service(store) {
    function user(name) {
      var u = store.users().filter(function (x) { return x.active && x.name.toLowerCase() === String(name || '').trim().toLowerCase(); })[0];
      if (!u) throw Fail('LOGIN', 'Please log in again');
      return u;
    }
    function isBoss(u) { return u.role === 'APPROVER' || u.role === 'ADMIN'; }
    function boss(name) { var u = user(name); if (!isBoss(u)) throw Fail('ROLE', 'Only an approver can do this'); return u; }
    function typeOf(id) {
      var t = store.types().filter(function (x) { return x.id === id; })[0];
      if (!t) throw Fail('TYPE', 'Choose the type of expense');
      return t;
    }
    function group(rows) {               // sheet rows -> one entry per slip number
      var by = {}, order = [];
      rows.forEach(function (r) {
        if (!by[r.no]) { by[r.no] = { no: r.no, at: r.at, type: r.type, reason: r.reason, paidTo: r.paidTo, branch: r.branch, vehicle: r.vehicle, by: r.by, photo: !!r.photo, status: r.status, charge: r.charge, why: r.why, bill: 0, decidedBy: r.decidedBy, decidedAt: r.decidedAt, note: r.note, paidBy: r.paidBy, paidAt: r.paidAt, ref: r.ref, flags: r.flags, lines: [] }; order.push(r.no); }
        by[r.no].lines.push({ lr: r.lr, amount: r.amount });
        by[r.no].bill += r.charge !== 'YES' ? 0 : (r.bill > 0 ? r.bill : r.amount);
      });
      return order.map(function (no) { var e = by[no]; e.total = sum(e.lines, function (l) { return l.amount; }); e.bill = Math.round(e.bill * 100) / 100; return e; });
    }
    // What an operator may see about an LR. Billing amounts are never included.
    function pub(l) { return { lr: l.lr, date: l.date, party: l.party, from: l.from, to: l.to, vehicle: l.vehicle, branch: l.branch, ch: l.ch || '', billed: !!l.billNo }; }
    function decorate(e) {
      e.lines.forEach(function (l) { var m = store.lr(l.lr); if (m) { l.party = m.party; l.from = m.from; l.to = m.to; l.vehicle = m.vehicle; l.billNo = m.billNo || ''; } });
      return e;
    }
    // What the customer pays is only for approvers.
    function show(e, u) { decorate(e); if (!isBoss(u)) delete e.bill; return e; }
    // The truck may cost 8,000 a day while the customer agreed to 5,000. Blank means the customer pays all of it.
    function billParts(q, e) {
      if (q.charge !== 'YES' || q.bill === undefined || q.bill === null || String(q.bill).trim() === '') return '';
      var b = parseAmount(q.bill);
      if (isNaN(b)) throw Fail('AMOUNT', 'Enter how much the customer will pay');
      if (b * 100 < e.lines.length || b > e.total * 5) throw Fail('AMOUNT', 'Check how much the customer will pay');
      return b === e.total ? '' : split(b, e.lines.length);
    }
    function one(no) {
      var rows = store.expenses().filter(function (r) { return r.no === no; });
      if (!rows.length) throw Fail('NOT_FOUND', 'Entry ' + no + ' was not found');
      return group(rows)[0];
    }

    // One truck can carry many LRs on one challan, and the freight is written on only one of them.
    function truckKey(m) { return m.ch && m.vehicle ? m.ch + '|' + m.vehicle : m.lr; }
    function mates(m) { var k = truckKey(m); return m.ch && m.vehicle ? store.lrs().filter(function (x) { return truckKey(x) === k; }) : [m]; }
    function truckMoney(m, live) {
      var set = {}, ms = mates(m); ms.forEach(function (x) { set[x.lr] = 1; });
      var freight = sum(ms, function (x) { return x.freight; }), tds = sum(ms, function (x) { return x.tds; });
      var paid = sum(live.filter(function (r) { return set[r.lr] && (r.type === 'ADVANCE' || r.type === 'BALANCE'); }), function (r) { return r.amount; });
      return { lrs: set, freight: freight, paid: paid, left: Math.round((freight - tds - paid) * 100) / 100 };
    }
    // Everything that should make a person stop and look.
    function warnings(lines, type, hasPhoto, skipNo) {
      var out = [], seen = {}, all = store.expenses().filter(function (r) { return LIVE[r.status] && r.no !== skipNo; });
      lines.forEach(function (l) {
        if (l.lr === OFFICE) return;
        if (l.lr === PENDING) { out.push({ code: 'LR PENDING', text: 'LR number not made yet', hi: 'LR नंबर अभी नहीं बना', stop: false }); return; }
        var m = store.lr(l.lr);
        if (!m) out.push({ code: 'LR NOT IN REGISTER', text: 'LR ' + l.lr + ' is not in the GR register', hi: 'LR ' + l.lr + ' रजिस्टर में नहीं है', stop: true });
        var same = all.filter(function (r) { return r.lr === l.lr && r.type === type.id && Math.abs(r.amount - l.amount) < 0.01; })[0];
        if (same) out.push({ code: 'DUPLICATE?', text: 'LR ' + l.lr + ': ' + type.en + ' ' + rupees(l.amount) + ' is already entered in ' + same.no + ' by ' + same.by, hi: 'यह खर्चा पहले से डला है: ' + same.no, stop: true });
        if (m && type.head === 'FREIGHT' && !seen[truckKey(m)]) {
          seen[truckKey(m)] = 1;
          var tr = truckMoney(m, all), due = tr.left;
          var now = sum(lines.filter(function (x) { return tr.lrs[x.lr]; }), function (x) { return x.amount; });
          if (tr.freight > 0 && now > due + 0.009) out.push({ code: 'MORE THAN FREIGHT', text: 'LR ' + l.lr + ': only ' + rupees(Math.max(due, 0)) + ' of truck freight is left', hi: 'गाड़ी का सिर्फ ' + rupees(Math.max(due, 0)) + ' बाकी है', stop: true });
        }
        if (m && m.billNo && type.charge === 'YES') out.push({ code: 'BILL ALREADY MADE', text: 'Bill ' + m.billNo + ' is already made for LR ' + l.lr, hi: 'इस LR का बिल बन चुका है', stop: false });
      });
      var total = sum(lines, function (l) { return l.amount; });
      if (type.limit && total > type.limit) out.push({ code: 'HIGH AMOUNT', text: 'More than the usual limit of ' + rupees(type.limit), hi: 'रकम लिमिट से ज़्यादा है', stop: false });
      if (type.photo === 'YES' && !hasPhoto) out.push({ code: 'NO PHOTO', text: 'No bill or photo added', hi: 'बिल / फोटो नहीं है', stop: false });
      return out;
    }

    var api = {
      login: function (q) {
        var name = clean(q.name, 60);
        var u = store.users().filter(function (x) { return x.active && x.name.toLowerCase() === name.toLowerCase(); })[0];
        // A 4-digit PIN is short, so guessing is stopped twice: 5 in 10 minutes and 20 in 6 hours. A new PIN in the sheet unlocks at once.
        var key = name + (u ? '|' + u.pin : ''), long = key + '|long';
        if (store.fails(key, 0) >= 5 || store.fails(long, 0) >= 20) throw Fail('LOCKED', 'Too many wrong PINs. Wait 10 minutes or ask the office for a new PIN');
        if (!u || !u.pin || String(u.pin) !== String(q.pin || '').trim()) { store.fails(key, 1, 600); store.fails(long, 1, 21600); throw Fail('PIN', 'Name or PIN is wrong'); }
        store.fails(key, null); store.fails(long, null);
        return api.boot({ user: u.name });   // everything the first screen needs, so the phone asks only once
      },
      // For the list on the login screen, before anyone has logged in. Names only.
      names: function () { return { names: store.users().filter(function (x) { return x.active && x.pin; }).map(function (x) { return x.name; }) }; },
      boot: function (q) {
        var u = user(q.user);
        return { user: { name: u.name, role: u.role, branch: u.branch }, types: store.types(), lrs: store.lrs().map(pub), branches: store.branches() };
      },
      // Everything spent so far on one LR and the LRs linked to it.
      lrInfo: function (q) {
        var u = user(q.user), lr = normLr(q.lr), m = store.lr(lr), links = store.links();
        var main = links[lr] || lr, set = {}; set[main] = 1; set[lr] = 1;
        Object.keys(links).forEach(function (k) { if (links[k] === main) set[k] = 1; });
        var all = store.expenses().filter(function (r) { return set[r.lr]; });
        var live = all.filter(function (r) { return LIVE[r.status]; });
        var mine = live.filter(function (r) { return r.lr === lr; });
        var out = { lr: lr, found: !!m, info: m ? pub(m) : null, linked: Object.keys(set).filter(function (k) { return k !== lr; }).map(function (k) { var x = store.lr(k); return x ? pub(x) : { lr: k }; }),
          total: sum(mine, function (r) { return r.amount; }), jobTotal: sum(live, function (r) { return r.amount; }),
          rows: all.sort(function (a, b) { return b.at - a.at; }).map(function (r) { return { no: r.no, at: r.at, lr: r.lr, type: r.type, amount: r.amount, reason: r.reason, by: r.by, status: r.status, charge: r.charge }; }) };
        if (m) {
          var tr = truckMoney(m, store.expenses().filter(function (r) { return LIVE[r.status]; }));
          if (tr.freight > 0) out.freightLeft = Math.max(tr.left, 0);
          out.mates = mates(m).filter(function (x) { return x.lr !== lr; }).map(pub);
        }
        if (isBoss(u) && m) { out.boss = { billNo: m.billNo || '', billing: m.billing || 0, cost: m.cost || 0 }; }
        return out;
      },
      add: function (q) {
        var u = user(q.user), cid = clean(q.cid, 60);
        if (!cid) throw Fail('CID', 'Please refresh the page and try again');
        var before = store.expenses().filter(function (r) { return r.cid === cid; });
        if (before.length) return { entry: show(group(before)[0], u), repeat: true };     // same tap sent twice
        var type = typeOf(q.type), amount = parseAmount(q.amount);
        if (isNaN(amount)) throw Fail('AMOUNT', 'Enter the amount in numbers');
        var reason = clean(q.reason, 200);
        if (reason.length < 3) throw Fail('REASON', 'Choose or write the reason');
        var vehicle = clean(q.vehicle, 20).toUpperCase(), lrs;
        if (type.office) lrs = [OFFICE];
        else if (q.pending) { if (vehicle.length < 4) throw Fail('VEHICLE', 'Write the truck number'); lrs = [PENDING]; }
        else {
          lrs = []; (q.lrs || []).forEach(function (x) { var n = normLr(x); if (n && lrs.indexOf(n) < 0) lrs.push(n); });
          if (!lrs.length) throw Fail('LR', 'Enter the LR number');
          if (lrs.length > 20) throw Fail('LR', 'Not more than 20 LRs in one entry');
          if (lrs.some(function (n) { return !/^[A-Z0-9][A-Z0-9\/-]{1,19}$/.test(n) || !/\d/.test(n); })) throw Fail('LR', 'This LR number does not look right');
        }
        if (type.id === 'OWN TRUCK' && vehicle.length < 4) throw Fail('VEHICLE', 'Write the truck number');
        if (amount * 100 < lrs.length) throw Fail('AMOUNT', 'Amount is too small for so many LRs');
        var parts = split(amount, lrs.length);
        var lines = lrs.map(function (lr, i) { return { lr: lr, amount: parts[i] }; });
        var warn = warnings(lines, type, !!q.photo);
        if (!q.confirm && warn.some(function (w) { return w.stop; })) return { needConfirm: true, warnings: warn.filter(function (w) { return w.stop; }) };
        var max = 1000;
        store.expenses().forEach(function (r) { var n = parseInt(String(r.no).replace(/\D/g, ''), 10); if (n > max) max = n; });
        var no = 'E-' + (max + 1), photo = q.photo ? store.savePhoto(q.photo, no) : '', at = store.now();
        var codes = []; warn.forEach(function (w) { if (codes.indexOf(w.code) < 0) codes.push(w.code); });
        var rows = lines.map(function (l, i) {
          return { no: no, at: at, lr: l.lr, type: type.id, amount: l.amount, reason: reason, paidTo: clean(q.paidTo, 80), branch: clean(q.branch, 40) || u.branch || (store.lr(l.lr) || {}).branch || '', vehicle: vehicle, by: u.name, photo: photo, status: 'WAITING', charge: '', why: '', decidedBy: '', decidedAt: '', note: '', paidBy: '', paidAt: '', ref: '', flags: codes.join(', '), bill: '', cid: cid };
        });
        store.append(rows);
        store.log(u.name, 'ENTERED', no, type.id + ' ' + amount + ' on ' + lrs.join(', '));
        return { entry: show(group(rows)[0], u) };
      },
      get: function (q) { var u = user(q.user); return show(one(clean(q.no, 20).toUpperCase()), u); },
      // mine: own entries. Approvers can ask for everything or for one status.
      list: function (q) {
        var u = user(q.user), all = store.expenses(), s = clean(q.q, 40).toUpperCase();
        if (!isBoss(u) || q.mine) all = all.filter(function (r) { return r.by === u.name; });
        var es = group(all);
        if (q.status) es = es.filter(function (e) { return e.status === q.status; });
        if (s) es = es.filter(function (e) { return e.no.indexOf(s) >= 0 || e.by.toUpperCase().indexOf(s) >= 0 || e.lines.some(function (l) { return l.lr.indexOf(s) >= 0; }); });
        es.sort(function (a, b) { return b.at - a.at || (a.no < b.no ? 1 : -1); });
        return { total: es.length, sum: sum(es, function (e) { return e.total; }), entries: es.slice(0, Math.min(q.limit || 60, 200)).map(function (e) { return show(e, u); }) };
      },
      decide: function (q) {
        var u = boss(q.user), e = one(q.no);
        if (e.status !== 'WAITING' && !(e.status === 'APPROVED' && !q.ok)) throw Fail('STATE', e.no + ' is already ' + e.status);
        var note = clean(q.note, 200);
        if (!q.ok && note.length < 3) throw Fail('NOTE', 'Write why it is rejected');
        if (q.ok && q.charge !== 'YES' && q.charge !== 'NO') throw Fail('CHARGE', 'Choose if the customer will pay this');
        if (q.ok && q.charge === 'YES' && e.lines[0].lr === OFFICE) throw Fail('CHARGE', 'Office expense cannot go on a customer bill');
        var why = q.ok && q.charge === 'NO' ? clean(q.why, 60) : '';
        if (q.ok && q.charge === 'NO' && needsWhy(typeOf(e.type)) && !why) throw Fail('WHY', 'Choose why the customer will not pay');
        var patch = { status: q.ok ? 'APPROVED' : 'REJECTED', charge: q.ok ? q.charge : '', why: why, bill: q.ok ? billParts(q, e) : '', decidedBy: u.name, decidedAt: store.now(), note: note };
        if (q.ok && e.by === u.name) patch.flags = (e.flags ? e.flags + ', ' : '') + 'SELF APPROVED';
        store.update(e.no, patch); store.log(u.name, patch.status, e.no, (patch.charge ? 'bill to customer: ' + patch.charge + ' ' + (patch.charge === 'YES' ? one(e.no).bill + ' ' : '') : '') + note);
        return decorate(one(e.no));
      },
      pay: function (q) {
        var u = boss(q.user), e = one(q.no);
        if (e.status !== 'APPROVED') throw Fail('STATE', e.status === 'PAID' ? e.no + ' is already PAID. Do not pay again' : e.no + ' is not approved yet');
        store.update(e.no, { status: 'PAID', paidBy: u.name, paidAt: store.now(), ref: clean(q.ref, 60) });
        store.log(u.name, 'PAID', e.no, clean(q.ref, 60));
        return decorate(one(e.no));
      },
      // The customer refused later, or it was marked wrongly.
      setCharge: function (q) {
        var u = boss(q.user), e = one(q.no), why = q.charge === 'NO' ? clean(q.why, 60) : '';
        if (e.status !== 'APPROVED' && e.status !== 'PAID') throw Fail('STATE', e.no + ' is not approved yet');
        if (e.lines[0].lr === OFFICE) throw Fail('CHARGE', 'Office expense cannot go on a customer bill');
        if (q.charge !== 'YES' && q.charge !== 'NO') throw Fail('CHARGE', 'Choose if the customer will pay this');
        if (q.charge === 'NO' && !why) throw Fail('WHY', 'Choose why the customer will not pay');
        store.update(e.no, { charge: q.charge, why: why, bill: billParts(q, e) }); store.log(u.name, 'BILLING CHANGED', e.no, 'bill to customer: ' + q.charge + ' ' + (q.charge === 'YES' ? one(e.no).bill : why));
        return decorate(one(e.no));
      },
      cancel: function (q) {
        var u = user(q.user), e = one(q.no);
        if (e.by !== u.name) throw Fail('ROLE', 'Only ' + e.by + ' can cancel this entry');
        if (e.status !== 'WAITING') throw Fail('STATE', e.no + ' is already ' + e.status);
        store.update(e.no, { status: 'CANCELLED', decidedBy: u.name, decidedAt: store.now(), note: 'Wrong entry' });
        store.log(u.name, 'CANCELLED', e.no, '');
        return decorate(one(e.no));
      },
      // Money was spent before the LR existed; put the number in now.
      setLr: function (q) {
        var u = user(q.user), e = one(q.no), lr = normLr(q.lr);
        var was = e.lines[0].lr;
        if (e.by !== u.name && !isBoss(u)) throw Fail('ROLE', 'Only ' + e.by + ' or an approver can do this');
        if (e.lines.length !== 1 || was === OFFICE) throw Fail('STATE', 'The LR of this entry cannot be changed');
        // Papers change on the way and a new LR is cut, or the wrong LR was typed. Only an approver may move the money.
        if (was !== PENDING && !isBoss(u)) throw Fail('STATE', 'This entry already has an LR number. Ask the approver to change it');
        if (was === lr) throw Fail('LR', 'It is already on LR ' + lr);
        if (e.status === 'REJECTED' || e.status === 'CANCELLED') throw Fail('STATE', e.no + ' is ' + e.status);
        if (!store.lr(lr)) throw Fail('LR', 'LR ' + lr + ' is not in the GR register');
        var warn = warnings([{ lr: lr, amount: e.total }], typeOf(e.type), e.photo, e.no), codes = [];
        if (!q.confirm && warn.some(function (w) { return w.stop; })) return { needConfirm: true, warnings: warn.filter(function (w) { return w.stop; }) };
        warn.forEach(function (w) { if (codes.indexOf(w.code) < 0) codes.push(w.code); });
        if (String(e.flags).indexOf('SELF APPROVED') >= 0) codes.push('SELF APPROVED');
        store.update(e.no, { lr: lr, flags: codes.join(', ') }); store.log(u.name, was === PENDING ? 'LR ADDED' : 'LR CHANGED', e.no, was + ' to ' + lr);
        return { entry: show(one(e.no), u) };
      },
      // India LR + Nepal LR of the same job.
      link: function (q) {
        var u = user(q.user), a = normLr(q.lr), b = normLr(q.other), links = store.links();
        if (!a || !b || a === b) throw Fail('LR', 'Enter the other LR number');
        [a, b].forEach(function (x) { if (!store.lr(x)) throw Fail('LR', 'LR ' + x + ' is not in the GR register'); });
        var main = links[a] || a, mainB = links[b] || b;
        if (main === mainB) throw Fail('STATE', 'These LRs are already linked');
        Object.keys(links).forEach(function (k) { if (links[k] === mainB) store.addLink(k, main, u.name); });
        store.addLink(mainB, main, u.name);
        store.log(u.name, 'LINKED', '', b + ' with ' + main);
        return { main: main };
      },
      photo: function (q) {
        var u = user(q.user), rows = store.expenses().filter(function (r) { return r.no === q.no; });
        if (!rows.length || !rows[0].photo) throw Fail('NOT_FOUND', 'No photo');
        if (!isBoss(u) && rows[0].by !== u.name) throw Fail('ROLE', 'Not allowed');
        return { photo: store.readPhoto(rows[0].photo) };
      }
    };
    return api;
  }

  return { OFFICE: OFFICE, PENDING: PENDING, TYPES: TYPES, OFFICE_TYPES: OFFICE_TYPES, WHY: WHY, needsWhy: needsWhy, normLr: normLr, parseAmount: parseAmount, split: split, sum: sum, rupees: rupees, clean: clean, service: service, Fail: Fail };
})();
if (typeof module !== 'undefined') module.exports = Core;
