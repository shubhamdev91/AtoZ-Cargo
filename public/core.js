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
