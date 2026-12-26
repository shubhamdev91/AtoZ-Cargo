/* Demo data. Every name, LR and amount here is invented. Used at /?demo=1 and in the tests. */
var Demo = (function () {
  'use strict';
  var DAY = 864e5, KEY = 'atoz-demo-1';
  function lr(no, ago, party, branch, from, to, vehicle, ch, freight, extra) { return Object.assign({ lr: no, date: 0, ago: ago, party: party, branch: branch, from: from, to: to, vehicle: vehicle, ch: ch, billNo: '', freight: freight, tds: 0, cost: freight, billing: Math.round(freight * 1.18 / 100) * 100 }, extra || {}); }
  function seed(now) {
    var lrs = [
      lr('501201', 1, 'SUNRISE FOODS', 'KUNDLI', 'KUNDLI', 'AMBALA', 'HR-00A-1101', '9001', 10500),
      lr('501202', 1, 'SUNRISE FOODS', 'KUNDLI', 'KUNDLI', 'GHAZIABAD', 'HR-00A-1102', '9002', 8500),
      lr('501188', 9, 'SUNRISE FOODS', 'KUNDLI', 'KUNDLI', 'ZIRAKPUR', 'HR-00A-1103', '8990', 10500, { billNo: '70112' }),
      lr('501203', 3, 'HIMAL POWER', 'DELHI', 'BENGALURU', 'RAXAUL', 'KA-00B-2201', '9003', 98000),
      lr('401050', 2, 'HIMAL POWER', 'BORDER', 'RAXAUL', 'KATHMANDU', 'NA-0KH-3301', '9004', 47500),
      lr('501204-A', 4, 'GRIDLINE INFRA', 'DELHI', 'JABALPUR', 'RUPEDIHA', 'UP-00C-4401', '9005', 71000),
      lr('501204-B', 4, 'GRIDLINE INFRA', 'DELHI', 'JABALPUR', 'RUPEDIHA', 'UP-00C-4401', '9005', 0),
      lr('501204-C', 4, 'GRIDLINE INFRA', 'DELHI', 'JABALPUR', 'RUPEDIHA', 'UP-00C-4401', '9005', 0),
      lr('301877', 5, 'KAVERI PAPER', 'TRICHY', 'KARUR', 'CHENNAI', 'TN-00D-5501', '9006', 24500),
      lr('501205', 0, 'SWITCHWELL', 'HARIDWAR', 'HARIDWAR', 'THANE', 'HR-00E-6601', '9007', 45000)
    ];
    lrs.forEach(function (l) { l.date = now - l.ago * DAY; delete l.ago; });
    return { users: [{ name: 'Ramesh', pin: '1111', role: 'OPERATOR', branch: 'KUNDLI', active: true }, { name: 'Owner', pin: '9999', role: 'ADMIN', branch: 'DELHI', active: true }], lrs: lrs, exp: [], links: {}, log: [], photos: {} };
  }
  function store(db, save, clock) {
    var fails = {};
    var s = {
      now: clock || function () { return Date.now(); },
      users: function () { return db.users; }, types: function () { return Core.TYPES.concat(Core.OFFICE_TYPES); }, branches: function () { return ['KUNDLI', 'DELHI', 'HARIDWAR', 'TRICHY', 'BORDER']; },
      lrs: function () { return db.lrs; }, lr: function (n) { return db.lrs.filter(function (l) { return l.lr === n; })[0] || null; },
      expenses: function () { return db.exp; }, append: function (r) { r.forEach(function (x) { db.exp.push(x); }); save(); },
      update: function (no, p) { db.exp.filter(function (r) { return r.no === no; }).forEach(function (r, i) { Object.keys(p).forEach(function (k) { r[k] = Array.isArray(p[k]) ? p[k][i] : p[k]; }); }); save(); },
      links: function () { return db.links; }, addLink: function (a, m) { db.links[a] = m; save(); },
      savePhoto: function (d, no) { db.photos[no] = d; return no; }, readPhoto: function (no) { return db.photos[no]; },
      log: function (who, what, no, text) { db.log.push([s.now(), who, what, no, text]); save(); },
      fails: function (n, add) { n = n.toLowerCase(); if (add === null) fails[n] = 0; else fails[n] = (fails[n] || 0) + add; return fails[n]; }
    };
    return s;
  }
  function open(persist) {
    var db, save = function () { if (persist) try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { /* storage full or blocked: keep going in memory */ } };
    if (persist) try { db = JSON.parse(localStorage.getItem(KEY)); } catch (e) { db = null; }
    if (!db) {
      var now = Date.now(); db = seed(now);
      // Two earlier entries, so the screens are not empty.
      var t = now - 9 * DAY, sv = Core.service(store(db, function () {}, function () { return t; }));
      sv.add({ user: 'Ramesh', cid: 'seed1', lrs: ['501188'], type: 'LABOUR', amount: 1430, reason: 'Unloading', paidTo: 'Labour head', confirm: true });
      t = now - 2 * DAY; sv.add({ user: 'Ramesh', cid: 'seed2', lrs: ['501203'], type: 'DETENTION', amount: 6000, reason: 'Papers not ready, 3 days', paidTo: 'Driver', confirm: true });
      t = now - DAY; sv.add({ user: 'Ramesh', cid: 'seed3', lrs: ['501201'], type: 'ADVANCE', amount: 10000, reason: 'Loading done', paidTo: 'Truck owner', confirm: true });
      sv.decide({ user: 'Owner', no: 'E-1003', ok: true, charge: 'NO' }); sv.pay({ user: 'Owner', no: 'E-1003', ref: 'UTR 000111' });
      save();
    }
    return { service: Core.service(store(db, save)), db: db, reset: function () { try { localStorage.removeItem(KEY); } catch (e) { /* nothing saved */ } } };
  }
  return { open: open, seed: seed, store: store };
})();
if (typeof module !== 'undefined') module.exports = Demo;
