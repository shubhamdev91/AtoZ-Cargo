/* AtoZ expense entry: all screens. No framework, no build step. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var DEMO = window.ATOZ_DEMO === true || /[?&]demo=1/.test(location.search);
  var demo = DEMO ? Demo.open(true) : null;
  var R = Core.rupees;
  var mem = { get: function (k) { try { return JSON.parse(localStorage.getItem('atoz-' + k)); } catch (e) { return null; } }, set: function (k, v) { try { if (v === null) localStorage.removeItem('atoz-' + k); else localStorage.setItem('atoz-' + k, JSON.stringify(v)); } catch (e) { /* storage blocked: the app still works */ } } };

  var me = null, types = [], lrs = [], branches = [], view = 'new', waitingCount = 0, demoUser = 'Ramesh';

  /* ---------- talking to the server ---------- */
  function call(action, data) {
    if (DEMO) return new Promise(function (ok, no) {
      setTimeout(function () {
        try { ok(JSON.parse(JSON.stringify(demo.service[action](Object.assign({}, data, { user: demoUser }))))); } catch (e) { no(e.code ? e : Core.Fail('SERVER', 'Something went wrong')); if (!e.code) console.error(e); }
      }, 120);
    });
    return fetch('/api/rpc', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ action: action, data: data || {} }) })
      .then(function (r) { return r.json(); }, function () { throw Core.Fail('NETWORK', 'No internet. Try again'); })
      .catch(function (e) { throw e.code ? e : Core.Fail('NETWORK', 'Could not reach the server. Try again'); })
      .then(function (r) { if (r.ok) return r.data; if (r.code === 'LOGIN') { me = null; showLogin(); } throw Core.Fail(r.code, r.message); });
  }
  var toastT; function toast(m) { $('toast').textContent = m; $('toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(function () { $('toast').classList.remove('on'); }, 2500); }
  // One tap = one request, even if the button is tapped five times.
  function busy(btn, p) { if (btn.disabled) return; var t = btn.innerHTML; btn.disabled = true; btn.textContent = 'Wait… / रुकिए…'; return p().catch(function (e) { toast(e.message); }).then(function () { if (btn.isConnected) { btn.disabled = false; btn.innerHTML = t; } }); }

  /* ---------- small pieces ---------- */
  var ICON = {
    ADVANCE: '<path d="M2 7h11v9H2zM13 10h4l4 3v3h-8z"/><circle cx="6.5" cy="17.5" r="2"/><circle cx="17" cy="17.5" r="2"/><path d="M6 4h5M8.5 2v4"/>', BALANCE: '<path d="M2 7h11v9H2zM13 10h4l4 3v3h-8z"/><circle cx="6.5" cy="17.5" r="2"/><circle cx="17" cy="17.5" r="2"/><path d="M5 11l2 2 4-4"/>',
    LABOUR: '<circle cx="9" cy="5" r="2.5"/><path d="M9 8v7l-3 6M9 15l3 6M9 10l5 1"/><path d="M14 7h7v7h-7z"/>', HYDRA: '<path d="M3 21h9M5 21V6l14-3v6M5 10l8-5.5"/><path d="M19 9v2a2 2 0 1 1-2 2"/>',
    DETENTION: '<circle cx="12" cy="13" r="8"/><path d="M12 8v5l3 2M9 2h6"/>', CUSTOM: '<path d="M9 3h6v5l-1 4h-4L9 8zM5 12h14v4H5zM4 20h16"/>', GODOWN: '<path d="M3 21V9l9-5 9 5v12M7 21v-8h10v8M7 17h10"/>',
    RTO: '<path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>', TOLL: '<path d="M4 21V8h5v13M9 10l12-4v3L9 13M2 21h20"/>', COMMISSION: '<circle cx="7" cy="7" r="3"/><circle cx="17" cy="17" r="3"/><path d="M19 5L5 19"/>',
    RENT: '<path d="M3 11l9-7 9 7M5 10v11h14V10M10 21v-6h4v6"/>', SALARY: '<circle cx="9" cy="7" r="3.5"/><path d="M3 21c0-5 2.5-7 6-7s6 2 6 7M17 8h5M17 12h5"/>', TRAVEL: '<circle cx="5.5" cy="17" r="3.5"/><circle cx="18.5" cy="17" r="3.5"/><path d="M5.5 17l4-8h6l3 8M9 6h3"/>',
    'OFFICE EXP': '<path d="M4 20l1-5L16 4l4 4L9 19z"/>', COURIER: '<path d="M3 6h18v13H3zM3 7l9 7 9-7"/>', OTHER: '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>',
    plus: '<path d="M12 4v16M4 12h16"/>', list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>', find: '<circle cx="11" cy="11" r="7"/><path d="M16 16l5 5"/>', check: '<path d="M4 12l5 6L20 6"/>', camera: '<path d="M3 8h4l2-3h6l2 3h4v12H3z"/><circle cx="12" cy="13.5" r="4"/>'
  };
  ICON['OWN TRUCK'] = '<path d="M2 7h11v9H2zM13 10h4l4 3v3h-8z"/><circle cx="6.5" cy="17.5" r="2"/><circle cx="17" cy="17.5" r="2"/>'; ICON['OFFICE OTHER'] = ICON.OTHER;
  function icon(k) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICON[k] || ICON.OTHER) + '</svg>'; }
  function T(id) { return types.filter(function (t) { return t.id === id; })[0] || { id: id, en: id, hi: '', reasons: [], head: 'N/A' }; }
  function when(ms) { return new Date(ms).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true }); }
  function day(ms) { return ms ? new Date(ms).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short' }) : ''; }
  function plate(t) { return '<span class="plate">' + esc(t) + '</span>'; }
  function route(l) { return l && l.from ? esc(l.from) + ' → ' + esc(l.to) : ''; }
  function boss() { return me && (me.role === 'APPROVER' || me.role === 'ADMIN'); }
  var STATUS = { WAITING: 'Waiting', APPROVED: 'Approved', PAID: 'Paid', REJECTED: 'Rejected', CANCELLED: 'Cancelled' };
  function badge(s) { return '<span class="st ' + esc(s) + '">' + (STATUS[s] || esc(s)) + '</span>'; }
  function lrName(e) { return e.lines.length > 1 ? e.lines[0].lr + ' +' + (e.lines.length - 1) : e.lines[0].lr; }

  /* ---------- login ---------- */
  function showLogin() {
    closeSheet(); $('nav').hidden = true; $('who').innerHTML = '';
    var u = (/[?&]u=([^&]+)/.exec(location.search) || [])[1];
    var mine = u ? decodeURIComponent(u) : mem.get('name') || '', typed = '<input id="name" autocomplete="username" autocapitalize="words" value="' + esc(mine) + '">';
    $('main').innerHTML = '<h1>Log in</h1><form id="lf"><label for="name">Your name <small>अपना नाम चुनिए</small></label><div id="nbox"></div><label for="pin">PIN <small>पिन</small></label><input id="pin" class="big" type="password" inputmode="numeric" autocomplete="current-password" maxlength="8"><p class="err" id="lerr" role="alert"></p><button class="btn">Log in</button></form>';
    // The names come from the USERS tab. The last list is kept, so it shows at once next time.
    function pickName(names) {
      if (!$('nbox')) return;
      var now = ($('name') && $('name').value) || mine;
      $('nbox').innerHTML = names ? '<select id="name"><option value="">Choose your name / नाम चुनिए</option>' + names.map(function (n) { return '<option' + (n.toLowerCase() === now.trim().toLowerCase() ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('') + '</select>' : typed;
    }
    var had = mem.get('names'); if (had && had.length) pickName(had); else $('nbox').innerHTML = '<select id="name" disabled><option value="">Loading names… / रुकिए…</option></select>';
    call('names').then(function (r) { mem.set('names', r.names); if (!had || had.join('|') !== r.names.join('|')) pickName(r.names.length ? r.names : null); }, function () { if (!had || !had.length) pickName(null); });
    $('lf').onsubmit = function (ev) {
      ev.preventDefault(); var n = $('name').value.trim(), p = $('pin').value.trim(); $('lerr').textContent = '';
      if (!n || !p) { $('lerr').textContent = n ? 'Write your PIN' : 'Choose your name'; return; }
      busy(ev.target.querySelector('button'), function () { return call('login', { name: n, pin: p }).then(function (u) { mem.set('name', (u.user || u).name); return start(u.user ? u : null); }, function (e) { if ($('lerr')) $('lerr').textContent = e.message; }); });
    };
  }

  /* ---------- new entry ---------- */
  var F; // the form being filled
  function blank() { return { mode: 'lr', lrs: [], q: '', type: '', amount: '', reason: '', own: '', days: '', paidTo: '', vehicle: '', branch: '', photo: '', cid: 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10), err: '' }; }
  function keep() { var d = Object.assign({}, F, { photo: '' }); mem.set('draft-' + me.name, F.lrs.length || F.type || F.amount || F.q ? d : null); }
  function known(n) { return lrs.filter(function (l) { return l.lr === n; })[0]; }
  var info = {}; // what was already spent on an LR

  function viewNew() {
    if (!F) { F = blank(); var d = mem.get('draft-' + me.name); if (d) F = Object.assign(F, d); }
    var h = '';
    if (F.mode === 'lr') {
      h += '<h2 style="margin-top:4px">LR number <small>LR नंबर</small></h2><div id="lrs"></div><div id="lrbox"></div>';
      if (!F.lrs.length) h += '<div class="row" style="margin-top:12px"><button class="btn line" data-mode="pending">LR not made yet<br><small>LR अभी नहीं बना</small></button><button class="btn line" data-mode="office">Office expense<br><small>ऑफिस का खर्चा</small></button></div>';
    } else {
      h += '<button class="link" data-mode="lr">← Enter an LR number</button><h2 style="margin-top:4px">' + (F.mode === 'office' ? 'Office expense <small>ऑफिस का खर्चा</small>' : 'LR not made yet <small>LR अभी नहीं बना</small>') + '</h2>';
      if (F.mode === 'pending') h += '<label for="veh">Truck number <small>गाड़ी नंबर</small></label><input id="veh" autocapitalize="characters" autocomplete="off" value="' + esc(F.vehicle) + '" placeholder="HR-55-1234"><p class="soft" style="margin-top:8px">Add the LR number later from My entries.</p>';
      if (F.mode === 'office') h += '<label for="br">Branch <small>ब्रांच</small></label><select id="br">' + branches.map(function (b) { return '<option' + (b === (F.branch || me.branch) ? ' selected' : '') + '>' + esc(b) + '</option>'; }).join('') + '</select>';
    }
    h += '<h2>What is it for? <small>किस चीज़ का खर्चा?</small></h2><div class="tiles">' + types.filter(function (t) { return !!t.office === (F.mode === 'office'); }).map(function (t) { return '<button class="tile" data-type="' + esc(t.id) + '" aria-pressed="' + (F.type === t.id) + '">' + icon(t.id) + esc(t.en) + '<small>' + esc(t.hi) + '</small></button>'; }).join('') + '</div><div id="rest"></div>';
    h += '<div class="savebar" id="bar"><p class="err" id="err" role="alert"></p><button class="btn" id="save"></button></div>';
    $('main').innerHTML = h; drawLrs(); drawRest(); drawSave();
  }
  function drawLrs() {
    if (F.mode !== 'lr') return;
    $('lrs').innerHTML = F.lrs.map(function (n) {
      var l = known(n), i = info[n], rows = i ? i.rows.filter(function (r) { return r.lr === n && STATUS[r.status] && r.status !== 'REJECTED' && r.status !== 'CANCELLED'; }) : [];
      return '<div class="chosen">' + '<span>' + plate(n) + '</span><button class="x" data-del="' + esc(n) + '" aria-label="Remove ' + esc(n) + '">×</button>' +
        (l ? '<p><b>' + esc(l.party) + '</b><br>' + route(l) + '<br><span class="soft">' + esc(l.vehicle) + '</span></p>' : '<p class="err">Not in the GR register. Check the number. <br>रजिस्टर में नहीं है, नंबर देखिए</p>') +
        (rows.length ? '<p class="soft">Already entered: ' + rows.slice(0, 4).map(function (r) { return esc(T(r.type).en) + ' ' + R(r.amount); }).join(', ') + (rows.length > 4 ? ' and ' + (rows.length - 4) + ' more' : '') + '</p>' : '') + '</div>';
    }).join('');
    var mates = F.lrs.length ? lrs.filter(function (l) { return F.lrs.indexOf(l.lr) < 0 && F.lrs.some(function (n) { var k = known(n); return k && k.ch && k.vehicle && k.ch === l.ch && k.vehicle === l.vehicle; }); }) : [];
    if (mates.length) $('lrs').innerHTML += '<div class="note">This truck has ' + (mates.length === 1 ? 'one more LR' : mates.length + ' more LRs') + ': <b>' + mates.map(function (m) { return esc(m.lr); }).join(', ') + '</b>. Is this expense for all of them?<button class="btn line" id="mates">Yes, divide it on all ' + (mates.length + F.lrs.length) + '<br><small>सब में बराबर बाँटो</small></button></div>';
    if ($('mates')) $('mates').onclick = function () { mates.forEach(function (m) { F.lrs.push(m.lr); load(m.lr); }); keep(); drawLrs(); drawRest(); drawSave(); };
    if (F.lrs.length && !F.more) { $('lrbox').innerHTML = '<button class="link" id="more">+ Add another LR</button>'; $('more').onclick = function () { F.more = true; drawLrs(); $('lrq').focus(); }; return; }
    if (!$('lrq')) {
      $('lrbox').innerHTML = '<input id="lrq" class="big" style="margin-top:' + (F.lrs.length ? 10 : 0) + 'px" inputmode="numeric" autocomplete="off" placeholder="LR number" aria-label="LR number, or last 4 digits of the truck" value="' + esc(F.q) + '"><p class="soft" style="margin:6px 0 0">Or the last 4 digits of the truck / या गाड़ी के आखिरी 4 नंबर</p><div id="hits"></div>';
      $('lrq').oninput = function () { F.q = this.value; keep(); hits(); };
      $('lrq').onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); var b = $('hits').querySelector('.pick'); if (b) b.click(); } };
    }
    hits();
  }
  // Finds by LR number, or by the last digits of the truck when nobody knows the LR.
  function search(text) {
    var q = Core.normLr(text), t = q.replace(/-/g, ''); if (q.length < 2) return [];
    var rank = function (l) { var v = l.vehicle.replace(/[^A-Z0-9]/gi, '').toUpperCase(); return l.lr === q ? 5 : l.lr.indexOf(q) === 0 ? 4 : t.length >= 3 && v.slice(-t.length) === t ? 3 : l.lr.indexOf(q) >= 0 ? 2 : t.length >= 4 && v.indexOf(t) >= 0 ? 1 : 0; };
    return lrs.map(function (l) { return [rank(l), l]; }).filter(function (x) { return x[0]; }).sort(function (a, b) { return b[0] - a[0] || b[1].date - a[1].date; }).map(function (x) { return x[1]; });
  }
  function hits() {
    var q = Core.normLr(F.q), box = $('hits'); if (!box) return;
    if (q.length < 2) { box.innerHTML = ''; return; }
    var m = search(q).filter(function (l) { return F.lrs.indexOf(l.lr) < 0; });
    var h = m.slice(0, 5).map(function (l) { return '<button class="pick" data-lr="' + esc(l.lr) + '"><b>' + esc(l.lr) + ' · ' + esc(l.party) + '</b><span>' + route(l) + '</span><span class="soft">' + esc(l.vehicle) + ' · ' + day(l.date) + '</span></button>'; }).join('');
    if (!known(q) && (!m.length || q.length > 4) && q.length >= 3 && F.lrs.indexOf(q) < 0) h += '<button class="pick" data-lr="' + esc(q) + '"><b>Use ' + esc(q) + '</b><span class="soft">Not in the GR register / रजिस्टर में नहीं है</span></button>';
    box.innerHTML = h;
  }
  function load(n) { call('lrInfo', { lr: n }).then(function (i) { info[n] = i; if (view === 'new' && F && F.lrs.indexOf(n) >= 0 && $('lrs')) { drawLrs(); drawHint(); } }, function () { /* only a hint; the server checks again on save */ }); }
  // Detention and storage are charged by the day, and the customer always asks how many days.
  function byDay(id) { return id === 'DETENTION' || id === 'GODOWN'; }
  function reasonText() { var w = F.own.trim() || F.reason, d = parseInt(F.days, 10); return w && byDay(F.type) && d > 0 ? w + ', ' + d + (d === 1 ? ' day' : ' days') : w; }
  function perDay(e) { var m = byDay(e.type) && /, (\d+) days?$/.exec(e.reason); return m && +m[1] > 1 ? ' (' + R(Math.round(e.total / m[1])) + ' a day)' : ''; }
  function drawRest() {
    if (!F.type) { $('rest').innerHTML = ''; return; }
    var t = T(F.type);
    $('rest').innerHTML = '<h2>Amount <small>रकम</small></h2><input id="amt" class="big" inputmode="decimal" autocomplete="off" placeholder="₹" aria-label="Amount in rupees" value="' + esc(F.amount) + '"><p class="soft" id="hint" style="margin-top:6px"></p>' +
      '<h2>Reason <small>वजह</small></h2>' + (t.reasons.length ? '<div class="chips">' + t.reasons.map(function (r) { var p = r.split('|'); return '<button class="chip" data-reason="' + esc(p[0]) + '" aria-pressed="' + (F.reason === p[0]) + '">' + esc(p[0]) + (p[1] ? '<small>' + esc(p[1]) + '</small>' : '') + '</button>'; }).join('') + '</div>' : '') +
      '<input id="own" style="margin-top:10px" autocomplete="off" maxlength="200" placeholder="' + (t.reasons.length ? 'Or write here / या यहाँ लिखें' : 'Write here / यहाँ लिखें') + '" aria-label="Write the reason" value="' + esc(F.own) + '">' +
      (byDay(t.id) ? '<label for="days">How many days? <small>कितने दिन?</small></label><input id="days" inputmode="numeric" autocomplete="off" maxlength="3" value="' + esc(F.days) + '">' : '') +
      (t.id === 'OWN TRUCK' ? '<label for="veh2">Truck number <small>गाड़ी नंबर</small></label><input id="veh2" autocapitalize="characters" autocomplete="off" value="' + esc(F.vehicle) + '">' : '') +
      '<label for="to">Paid to <small>किसको दिया</small></label><input id="to" autocomplete="off" maxlength="80" value="' + esc(F.paidTo) + '" placeholder="Name / नाम">' +
      '<h2>Bill or photo <small>बिल / फोटो</small></h2><label class="photo">' + (F.photo ? '<img src="' + esc(F.photo) + '" alt="Your photo"><span>Photo added. Tap to change</span>' : icon('camera') + '<span>Add photo / फोटो लगाओ' + (t.photo === 'YES' ? '' : ' <small class="soft">(if you have it)</small>') + '</span>') + '<input type="file" accept="image/*" id="ph"></label>';
    $('amt').oninput = function () { F.amount = this.value; keep(); drawHint(); drawSave(); };
    $('own').oninput = function () { F.own = this.value; keep(); };
    $('to').oninput = function () { F.paidTo = this.value; keep(); };
    if ($('days')) $('days').oninput = function () { F.days = this.value.replace(/\D/g, ''); keep(); };
    if ($('veh2')) $('veh2').oninput = function () { F.vehicle = this.value; keep(); };
    $('ph').onchange = function () { var f = this.files[0]; if (f) shrink(f).then(function (d) { F.photo = d; drawRest(); }, function () { toast('This photo cannot be used. Take it again'); }); };
    drawHint();
  }
  function drawHint() {
    if (!$('hint')) return;
    var a = Core.parseAmount(F.amount), t = T(F.type), out = [];
    if (F.lrs.length > 1 && !isNaN(a)) out.push(R(a) + ' divided on ' + F.lrs.length + ' LRs = ' + R(Core.split(a, F.lrs.length)[0]) + ' each');
    if (t.head === 'FREIGHT' && F.lrs.length) { var i = info[F.lrs[0]]; if (i && i.freightLeft !== undefined) out.push('Truck freight left: ' + R(i.freightLeft)); }
    $('hint').textContent = out.join('. ');
  }
  function drawSave() { $('bar').className = F.type ? 'savebar on' : 'savebar'; var a = Core.parseAmount(F.amount); $('save').textContent = 'Save / सेव करें' + (isNaN(a) ? '' : '  ' + R(a)); }
  // Phone photos are 5 MB. Make them about 200 KB so they go through on a slow network.
  function shrink(file) {
    return new Promise(function (ok, no) {
      var u = URL.createObjectURL(file), im = new Image();
      im.onerror = no; im.onload = function () {
        var k = Math.min(1, 1400 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(im.width * k)); c.height = Math.max(1, Math.round(im.height * k));
        var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u); ok(c.toDataURL('image/jpeg', 0.72));
      }; im.src = u;
    });
  }
  function problem() {
    if (F.mode === 'lr' && !F.lrs.length) return ['Enter the LR number and tap it / LR नंबर डालकर चुनिए', 'lrq'];
    if (F.mode === 'pending' && F.vehicle.trim().length < 4) return ['Write the truck number / गाड़ी नंबर लिखिए', 'veh'];
    if (!F.type) return ['Choose what it is for / खर्चा चुनिए', ''];
    if (isNaN(Core.parseAmount(F.amount))) return ['Enter the amount / रकम डालिए', 'amt'];
    if (reasonText().length < 3) return ['Choose or write the reason / वजह चुनिए', 'own'];
    if (byDay(F.type) && !(parseInt(F.days, 10) > 0)) return ['Enter how many days / कितने दिन, लिखिए', 'days'];
    if (F.type === 'OWN TRUCK' && F.vehicle.trim().length < 4) return ['Write the truck number / गाड़ी नंबर लिखिए', 'veh2'];
    return null;
  }
  function save(confirm) {
    var p = problem(); $('err').textContent = p ? p[0] : '';
    if (p) { if (p[1] && $(p[1])) { $(p[1]).focus(); $(p[1]).scrollIntoView({ block: 'center' }); } return; }
    var btn = confirm ? $('yes') : $('save');
    busy(btn, function () {
      return call('add', { cid: F.cid, lrs: F.mode === 'lr' ? F.lrs : [], pending: F.mode === 'pending', type: F.type, amount: F.amount, reason: reasonText(), paidTo: F.paidTo, vehicle: F.vehicle, branch: F.mode === 'office' ? (F.branch || me.branch) : '', photo: F.photo, confirm: !!confirm }).then(function (r) {
        if (r.needConfirm) return askConfirm(r.warnings, function () { save(true); });
        F = null; info = {}; mem.set('draft-' + me.name, null); viewNew(); window.scrollTo(0, 0); showSlip(r.entry, true);
      }, function (e) { if ($('err')) $('err').textContent = e.message; if (!$('sheet').hidden) { closeSheet(); } });
    });
  }
  function askConfirm(ws, yes) {
    openSheet('<h1>Stop. Check this<br><small class="soft">रुकिए, एक बार देखिए</small></h1>' + ws.map(function (w) { return '<div class="warn"><p><b>' + esc(w.text) + '</b></p><p>' + esc(w.hi) + '</p></div>'; }).join('') + '<div style="height:18px"></div><button class="btn" id="back">Go back and correct<br><small>वापस जाकर ठीक करें</small></button><button class="btn no" id="yes">It is correct, save it<br><small>सही है, सेव करें</small></button>');
    $('back').onclick = closeSheet; $('yes').onclick = yes;
  }

  /* ---------- slip: the picture that goes to the WhatsApp group ---------- */
  var LOOK = { WAITING: ['#ffc400', '#111', 'NOT APPROVED YET', 'अभी मंज़ूर नहीं हुआ'], APPROVED: ['#0b7a3e', '#fff', 'APPROVED', 'मंज़ूर हो गया'], PAID: ['#111', '#fff', 'PAID. DO NOT PAY AGAIN', 'पैसा दे दिया। दोबारा मत देना'], REJECTED: ['#c62020', '#fff', 'REJECTED', 'मना कर दिया'], CANCELLED: ['#c62020', '#fff', 'CANCELLED', 'कैंसल'] };
  function drawSlip(e) {
    var W = 720, P = 40, L = LOOK[e.status] || LOOK.WAITING, fam = '"Anek Latin","Anek Devanagari","Noto Sans Devanagari",sans-serif';
    var c = document.createElement('canvas'), x = c.getContext('2d');
    function wrap(t, font, w) { x.font = font; var out = [], line = ''; String(t).split(/\s+/).forEach(function (word) { while (x.measureText(word).width > w) { var n = word.length; while (n > 1 && x.measureText(word.slice(0, n)).width > w) n--; if (line) { out.push(line); line = ''; } out.push(word.slice(0, n)); word = word.slice(n); } if (x.measureText(line + ' ' + word).width > w && line) { out.push(line); line = word; } else line = line ? line + ' ' + word : word; }); if (line) out.push(line); return out; }
    var parties = [], routes = []; e.lines.forEach(function (l) { if (l.party && parties.indexOf(l.party) < 0) parties.push(l.party); var r = l.from ? l.from + ' → ' + l.to : ''; if (r && routes.indexOf(r) < 0) routes.push(r); });
    var office = e.lines[0].lr === Core.OFFICE, veh = e.lines[0].vehicle || e.vehicle;
    var rows = [[office ? 'For' : (e.lines.length > 1 ? 'LR numbers' : 'LR number'), office ? 'OFFICE, ' + e.branch : e.lines.map(function (l) { return l.lr; }).join(', '), 1], ['Customer', parties.join(', ')], ['Route', routes.join(' | ')], ['Truck', veh], ['Expense', T(e.type).en + (T(e.type).hi ? ' (' + T(e.type).hi + ')' : ''), 1], ['Reason', e.reason], ['Paid to', e.paidTo], ['Entered by', e.by + (e.branch && !office ? ', ' + e.branch : '')], ['Time', when(e.at)], ['Photo', e.photo ? 'Added' : 'Not added']];
    if (e.lines.length > 1) rows.splice(5, 0, ['Each LR', R(e.lines[0].amount)]);
    if (e.status === 'REJECTED') rows.push(['Why rejected', e.note]);
    if (e.status === 'APPROVED' || e.status === 'PAID') rows.push(['Approved by', e.decidedBy + ', ' + when(e.decidedAt)]);
    if (e.status === 'PAID') rows.push(['Payment ref', e.ref]);
    rows = rows.filter(function (r) { return r[1]; }).map(function (r) { return [r[0], wrap(r[1], (r[2] ? '800 32px ' : '600 28px ') + fam, W - P * 2 - 170), r[2]]; });
    var fl = e.status === 'WAITING' && e.flags ? wrap('Check: ' + e.flags.toLowerCase(), '800 26px ' + fam, W - P * 2 - 32) : [];
    var H = 330 + rows.reduce(function (a, r) { return a + r[1].length * 38 + 14; }, 0) + (fl.length ? fl.length * 34 + 48 : 0) + 74;
    c.width = W; c.height = H; x.textBaseline = 'alphabetic';
    x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.fillStyle = L[0]; x.fillRect(0, 0, W, 186); x.fillStyle = L[1];
    x.font = '800 28px ' + fam; x.fillText('AtoZ Cargo Movers', P, 50); x.textAlign = 'right'; x.font = '800 44px ' + fam; x.fillText(e.no, W - P, 58); x.textAlign = 'left';
    x.font = '800 42px ' + fam; x.fillText(L[2], P, 122); x.font = '600 28px ' + fam; x.fillText(L[3], P, 162);
    x.fillStyle = '#111'; x.font = '800 84px ' + fam; x.fillText(R(e.total), P, 282); var y = 330;
    rows.forEach(function (r) { x.fillStyle = '#d9d6cb'; x.fillRect(P, y - 16, W - P * 2, 1.5); x.fillStyle = '#5b5a55'; x.font = '400 25px ' + fam; x.fillText(r[0], P, y + 20); x.fillStyle = '#111'; x.font = (r[2] ? '800 32px ' : '600 28px ') + fam; r[1].forEach(function (t, i) { x.fillText(t, P + 170, y + 21 + i * 38); }); y += r[1].length * 38 + 14; });
    if (fl.length) { x.fillStyle = '#fdeaea'; x.fillRect(P, y - 4, W - P * 2, fl.length * 34 + 28); x.fillStyle = '#c62020'; x.font = '800 26px ' + fam; fl.forEach(function (t, i) { x.fillText(t, P + 16, y + 32 + i * 34); }); y += fl.length * 34 + 48; }
    x.fillStyle = '#5b5a55'; x.font = '400 23px ' + fam; x.fillText('Check this number in the app before paying: ' + e.no, P, H - 28);
    return c;
  }
  function slipText(e) { return e.no + ' | ' + (e.lines[0].lr === Core.OFFICE ? 'Office' : 'LR ' + e.lines.map(function (l) { return l.lr; }).join(', ')) + ' | ' + T(e.type).en + ' ' + R(e.total) + ' | ' + e.reason + (DEMO ? '' : '\n' + location.origin + '/#' + e.no); }
  function showSlip(e, fresh) {
    openSheet('<p class="ok">' + (fresh ? 'Saved / सेव हो गया' : '') + '</p><img class="slip" id="slip" alt="Slip ' + esc(slipText(e)) + ', ' + STATUS[e.status] + '"><div style="height:14px"></div><button class="btn go" id="share">Send on WhatsApp<br><small>ग्रुप में भेजो</small></button><button class="btn line" id="done">' + (fresh ? 'New entry / नई एंट्री' : 'Close / बंद करें') + '</button>');
    if (!fresh) $('sheet').querySelector('.ok').remove();
    var blob = null, ready = document.fonts && document.fonts.load ? Promise.race([Promise.all(['800 40px "Anek Latin"', '600 28px "Anek Latin"', '400 25px "Anek Latin"'].map(function (f) { return document.fonts.load(f); }).concat(['800 40px "Anek Devanagari"', '600 28px "Anek Devanagari"'].map(function (f) { return document.fonts.load(f, 'मंज़ूर'); }))), new Promise(function (r) { setTimeout(r, 1500); })]) : Promise.resolve();
    ready.catch(function () { /* draw with the phone's own font */ }).then(function () { if (!$('slip')) return; var c = drawSlip(e); $('slip').src = c.toDataURL('image/png'); c.toBlob(function (b) { blob = b; }, 'image/png'); });
    $('done').onclick = function () { closeSheet(); if (location.hash) history.replaceState(null, '', location.pathname + location.search); };
    $('share').onclick = function () {
      var f = blob && window.File ? new File([blob], e.no + '.png', { type: 'image/png' }) : null;
      if (f && navigator.canShare && navigator.canShare({ files: [f] })) return navigator.share({ files: [f], text: slipText(e) }).catch(function (x) { if (x.name !== 'AbortError') toast('Take a screenshot and send it'); });
      if (DEMO) return toast('On a phone this opens WhatsApp with the slip');
      var w = window.open('https://wa.me/?text=' + encodeURIComponent(slipText(e)), '_blank', 'noopener'); toast(w === null ? 'Take a screenshot and send it' : 'Also send a screenshot of this slip');
    };
  }
  function openSheet(h) { $('sheet').innerHTML = '<div>' + h + '</div>'; $('sheet').hidden = false; $('sheet').scrollTop = 0; document.body.style.overflow = 'hidden'; }
  function closeSheet() { $('sheet').hidden = true; $('sheet').innerHTML = ''; document.body.style.overflow = ''; }

  /* ---------- lists ---------- */
  function itemRow(e) { return '<button class="item" data-open="' + esc(e.no) + '"><b>' + esc(lrName(e)) + '</b><span><b>' + R(e.total) + '</b></span><span>' + esc(T(e.type).en) + ', ' + esc(e.reason) + '</span><span>' + badge(e.status) + '</span><span class="soft">' + esc(e.no) + ' · ' + (view === 'mine' ? '' : esc(e.by) + ' · ') + day(e.at) + '</span><span></span></button>'; }
  function viewMine() {
    $('main').innerHTML = '<h1>My entries</h1><div id="out"><p class="wait">Loading…</p></div>';
    call('list', { mine: true }).then(function (r) { if (view !== 'mine') return; $('out').innerHTML = r.entries.length ? r.entries.map(itemRow).join('') : '<p class="wait">No entries yet. Tap New to add one.</p>'; }, fail);
  }
  function fail(e) { if ($('out')) $('out').innerHTML = '<p class="wait">' + esc(e.message) + '</p><button class="btn line" id="again">Try again</button>'; if ($('again')) $('again').onclick = draw; }
  function openEntry(no) {
    call('get', { no: no }).then(function (e) {
      if (boss() && (e.status === 'WAITING' || e.status === 'APPROVED')) { openSheet('<button class="link" id="x">← Close</button>' + card(e)); $('x').onclick = function () { closeSheet(); history.replaceState(null, '', location.pathname + location.search); }; wire($('sheet')); return; }
      showSlip(e);
      var add = '';
      if (e.by === me.name && e.status === 'WAITING') add += '<button class="btn no" id="cx">Wrong entry, cancel it<br><small>गलत एंट्री, कैंसल करो</small></button>';
      if (canMove(e)) add += lrForm(e);
      if (boss() && e.status === 'PAID' && e.lines[0].lr !== Core.OFFICE) add += chargeForm(e);
      $('done').insertAdjacentHTML('beforebegin', add); wire($('sheet'), e);
      if ($('cx')) $('cx').onclick = function () { busy(this, function () { return call('cancel', { no: e.no }).then(function () { closeSheet(); toast(e.no + ' cancelled'); draw(); }); }); };
    }).catch(function (x) { toast(x.message); });
  }
  function canMove(e) { return e.lines.length === 1 && e.lines[0].lr !== Core.OFFICE && e.status !== 'REJECTED' && e.status !== 'CANCELLED' && (e.lines[0].lr === Core.PENDING || boss()); }
  function lrForm(e) {
    var fresh = e.lines[0].lr === Core.PENDING, form = '<input class="big" inputmode="numeric" autocomplete="off" aria-label="LR number"><button class="btn" data-setlr>' + (fresh ? 'Add LR number' : 'Move to this LR') + '</button>';
    return '<div class="note" data-lrform="' + esc(e.no) + '">' + (fresh ? '<label style="margin-top:0">LR number is made now? <small>LR नंबर डालिए</small></label>' + form
      : '<details><summary>Wrong LR, or a new LR was made?</summary><label>Correct LR number</label>' + form + '</details>') + '</div>';
  }
  function chargeForm(e) { return '<div class="note" data-chg="' + esc(e.no) + '"><p><b>' + (e.charge === 'YES' ? 'Customer pays ' + R(e.bill) + (e.bill < e.total ? ', we bear ' + R(e.total - e.bill) : '') : 'Not billed to the customer' + (e.why ? ': ' + esc(e.why) : '')) + '</b></p>' + (e.charge === 'YES' ? '<p class="soft">Customer will not pay? Choose why:</p><div class="chips">' + Core.WHY.map(function (w) { return '<button class="chip" data-chgno="' + esc(w) + '">' + esc(w) + '</button>'; }).join('') + '</div>' : '') + '<details><summary>' + (e.charge === 'YES' ? 'Change the amount' : 'Put it on the customer bill') + '</summary><label>Customer pays<input data-chgamt inputmode="decimal" autocomplete="off" value="' + esc(e.charge === 'YES' ? e.bill : e.total) + '" style="margin-top:6px"></label><button class="btn line" data-chgyes style="margin-top:10px">Save</button></details></div>'; }

  /* ---------- approving ---------- */
  function guess(e) { if (e.lines[0].lr === Core.OFFICE) return ['NO', '']; if (/^(our delay|truck breakdown)(,|$)/i.test(e.reason)) return ['NO', 'Our mistake']; return [T(e.type).charge || 'NO', '']; }
  function card(e) {
    var office = e.lines[0].lr === Core.OFFICE, g = guess(e), l = e.lines[0], wait = e.status === 'WAITING';
    var spent = '<p class="soft" data-spent="' + esc(e.lines[0].lr) + '"></p>';
    return '<section class="card" data-card="' + esc(e.no) + '"><div class="head"><span class="amt">' + R(e.total) + '</span><span>' + esc(e.no) + ' ' + badge(e.status) + '</span></div><p style="margin:8px 0 0">' + e.lines.map(function (x) { return plate(x.lr); }).join(' ') + '</p>' +
      '<dl><dt>Expense</dt><dd><b>' + esc(T(e.type).en) + '</b>, ' + esc(e.reason) + perDay(e) + '</dd>' + (l.party ? '<dt>Customer</dt><dd>' + esc(l.party) + '</dd><dt>Route</dt><dd>' + route(l) + '</dd>' : '') + (l.vehicle || e.vehicle ? '<dt>Truck</dt><dd>' + esc(l.vehicle || e.vehicle) + '</dd>' : '') + (e.paidTo ? '<dt>Paid to</dt><dd>' + esc(e.paidTo) + '</dd>' : '') + '<dt>By</dt><dd>' + esc(e.by) + ', ' + when(e.at) + '</dd>' + (l.billNo ? '<dt>Bill</dt><dd>' + esc(l.billNo) + ' already made</dd>' : '') + '</dl>' +
      (e.flags ? '<div class="warn"><p><b>Check: ' + esc(e.flags.toLowerCase()) + '</b></p></div>' : '') + (office || l.lr === Core.PENDING ? '' : spent) + (e.photo ? '<button class="link" data-photo="' + esc(e.no) + '">See bill / photo</button><div></div>' : '') +
      (wait ? '<div class="ask">' + (office ? '' : '<p>Will the customer pay this extra?</p><div class="chips" data-g="charge"><button class="chip" data-v="YES" aria-pressed="' + (g[0] === 'YES') + '">Yes, put on bill</button><button class="chip" data-v="NO" aria-pressed="' + (g[0] === 'NO') + '">No</button></div><div data-bill ' + (g[0] === 'YES' ? '' : 'hidden') + '><label>Customer pays <small>change it if the customer agreed to less</small><input data-billamt inputmode="decimal" autocomplete="off" value="' + esc(e.total) + '" style="margin-top:6px"></label></div>' + (Core.needsWhy(T(e.type)) ? '<div data-why ' + (g[0] === 'YES' ? 'hidden' : '') + '><p style="margin-top:12px">Why not?</p><div class="chips" data-g="why">' + Core.WHY.map(function (w) { return '<button class="chip" data-v="' + esc(w) + '" aria-pressed="' + (g[1] === w) + '">' + esc(w) + '</button>'; }).join('') + '</div></div>' : '')) +
        '<div class="row" style="margin-top:14px"><button class="btn go" data-ok>Approve</button><button class="btn no" data-rej>Reject</button></div><div data-rejbox hidden><label>Why? <input data-note maxlength="200" autocomplete="off"></label><button class="btn no" data-rejgo style="margin-top:10px">Reject ' + esc(e.no) + '</button></div></div>'
        : '<div class="ask"><label style="margin-top:0">Payment ref / UTR <small>(if you have it)</small><input data-ref maxlength="60" autocomplete="off" style="margin-top:6px"></label><button class="btn" data-pay style="margin-top:10px">Mark as paid ' + R(e.total) + '</button></div>' + (office ? '' : chargeForm(e))) + (canMove(e) ? lrForm(e) : '') + '</section>';
  }
  function wire(root, one) {
    root.querySelectorAll('[data-card]').forEach(function (c) {
      var no = c.dataset.card, q = function (s) { return c.querySelector(s); }, val = function (g) { var b = c.querySelector('[data-g=' + g + '] [aria-pressed=true]'); return b ? b.dataset.v : ''; };
      c.querySelectorAll('[data-g]').forEach(function (g) { g.onclick = function (ev) { var b = ev.target.closest('.chip'); if (!b) return; g.querySelectorAll('.chip').forEach(function (x) { x.setAttribute('aria-pressed', x === b); }); if (g.dataset.g === 'charge') { q('[data-bill]').hidden = b.dataset.v !== 'YES'; if (q('[data-why]')) q('[data-why]').hidden = b.dataset.v === 'YES'; } }; });
      var done = function (msg) { return function () { toast(msg); closeSheet(); if (location.hash) history.replaceState(null, '', location.pathname + location.search); draw(); }; };
      if (q('[data-ok]')) q('[data-ok]').onclick = function () { busy(this, function () { return call('decide', { no: no, ok: true, charge: q('[data-g=charge]') ? val('charge') : 'NO', why: val('why'), bill: val('charge') === 'YES' ? q('[data-billamt]').value : '' }).then(done(no + ' approved')); }); };
      if (q('[data-rej]')) q('[data-rej]').onclick = function () { q('[data-rejbox]').hidden = false; q('[data-note]').focus(); };
      if (q('[data-rejgo]')) q('[data-rejgo]').onclick = function () { busy(this, function () { return call('decide', { no: no, ok: false, note: q('[data-note]').value }).then(done(no + ' rejected')); }); };
      if (q('[data-pay]')) q('[data-pay]').onclick = function () { busy(this, function () { return call('pay', { no: no, ref: q('[data-ref]').value }).then(done(no + ' marked paid')); }); };
      if (q('[data-spent]')) call('lrInfo', { lr: q('[data-spent]').dataset.spent }).then(function (i) { var b = i.boss, t = 'Spent on this LR with this entry: ' + R(i.total) + (i.linked.length ? '. Whole job: ' + R(i.jobTotal) : '') + (b && b.billing ? '. Billing ' + R(b.billing) + ', cost in register ' + R(b.cost) : ''); if (q('[data-spent]')) q('[data-spent]').textContent = t; }, function () { /* extra detail only */ });
    });
    root.querySelectorAll('[data-photo]').forEach(function (b) { b.onclick = function () { busy(b, function () { return call('photo', { no: b.dataset.photo }).then(function (r) { if (/^data:image\/(jpeg|png|webp);base64,/.test(r.photo)) b.nextElementSibling.innerHTML = '<img class="slip" alt="Bill photo" src="' + esc(r.photo) + '">'; }); }); }; });
    root.querySelectorAll('[data-lrform]').forEach(function (f) {
      var no = f.dataset.lrform, go = function (confirm, btn) { busy(btn, function () { return call('setLr', { no: no, lr: f.querySelector('input') ? f.querySelector('input').value : f.dataset.val, confirm: confirm }).then(function (r) { if (r.needConfirm) { f.dataset.val = f.querySelector('input').value; return askConfirm(r.warnings, function () { go2(no, f.dataset.val); }); } toast(no + ' is on the new LR'); closeSheet(); draw(); }); }); };
      f.querySelector('[data-setlr]').onclick = function () { go(false, this); };
    });
    function go2(no, lr) { busy($('yes'), function () { return call('setLr', { no: no, lr: lr, confirm: true }).then(function () { toast(no + ' is on the new LR'); closeSheet(); draw(); }); }); }
    root.querySelectorAll('[data-chg]').forEach(function (f) { f.onclick = function (ev) { var n = ev.target.closest('[data-chgno]'), y = ev.target.closest('[data-chgyes]'); if (!n && !y) return; busy(n || y, function () { return call('setCharge', { no: f.dataset.chg, charge: y ? 'YES' : 'NO', why: n ? n.dataset.chgno : '', bill: y ? f.querySelector('[data-chgamt]').value : '' }).then(function (e) { toast(e.no + (y ? ' goes on the bill' : ' will not be billed')); closeSheet(); draw(); }); }); }; });
  }
  var tab = 'WAITING', find = '';
  function viewApprove() {
    $('main').innerHTML = '<h1>Approve expenses</h1><div class="seg" role="group" aria-label="Show">' + [['WAITING', 'Waiting'], ['APPROVED', 'To pay'], ['', 'All']].map(function (t) { return '<button data-tab="' + t[0] + '" aria-pressed="' + (tab === t[0]) + '">' + t[1] + '</button>'; }).join('') + '</div>' + (tab === '' ? '<input id="find" style="margin-top:12px" placeholder="Entry no, LR or name" aria-label="Search" autocomplete="off" value="' + esc(find) + '">' : '') + '<div id="out"><p class="wait">Loading…</p></div>';
    var t = tab, go = function () { call('list', { status: t, q: t === '' ? find : '' }).then(function (r) {
      if (view !== 'approve' || t !== tab) return; if (t === 'WAITING') { waitingCount = r.total; drawNav(); }
      $('out').innerHTML = !r.entries.length ? '<p class="wait">' + (t === 'WAITING' ? 'Nothing is waiting.' : t === 'APPROVED' ? 'Nothing to pay.' : 'No entries found.') + '</p>' : '<p class="soft" style="margin-top:12px">' + r.total + (r.total === 1 ? ' entry, ' : ' entries, ') + R(r.sum) + '</p>' + (t === '' ? r.entries.map(itemRow).join('') : r.entries.map(card).join('')); if (t !== '') wire($('out'));
    }, fail); };
    if ($('find')) { var d; $('find').oninput = function () { find = this.value; clearTimeout(d); d = setTimeout(go, 300); }; }
    go();
  }

  /* ---------- one LR, start to end ---------- */
  var track = '';
  function viewLr() {
    $('main').innerHTML = '<h1>Track an LR</h1><input id="tq" class="big" inputmode="numeric" autocomplete="off" placeholder="LR or truck number" aria-label="LR or truck number" value="' + esc(track) + '"><div id="thits"></div><div id="out"></div>';
    $('tq').oninput = function () { track = ''; $('out').innerHTML = ''; var q = Core.normLr(this.value); $('thits').innerHTML = q.length < 2 ? '' : search(q).slice(0, 6).map(function (l) { return '<button class="pick" data-track="' + esc(l.lr) + '"><b>' + esc(l.lr) + ' · ' + esc(l.party) + '</b><span>' + route(l) + '</span></button>'; }).join('') || '<p class="wait">No LR like this in the register.</p>'; };
    if (track) showLr(track);
  }
  function showLr(n) {
    track = n; $('tq').value = n; $('thits').innerHTML = ''; $('out').innerHTML = '<p class="wait">Loading…</p>';
    call('lrInfo', { lr: n }).then(function (i) {
      if (view !== 'lr' || track !== n) return; var l = i.info, b = i.boss;
      $('out').innerHTML = '<div class="chosen"><span>' + plate(n) + '</span>' + (l ? '<p><b>' + esc(l.party) + '</b><br>' + route(l) + '<br><span class="soft">' + esc(l.vehicle) + ' · ' + day(l.date) + '</span></p>' : '<p class="err">Not in the GR register</p>') + '</div><div class="sum"><div>Spent on this LR<b>' + R(i.total) + '</b></div>' + (i.linked.length ? '<div>Whole job<b>' + R(i.jobTotal) + '</b></div>' : '') + (i.freightLeft !== undefined ? '<div>Truck freight left<b>' + R(i.freightLeft) + '</b></div>' : '') + (b ? '<div>Billing<b>' + (b.billing ? R(b.billing) : 'Not set') + '</b></div><div>Bill no<b>' + (b.billNo ? esc(b.billNo) : 'Not made') + '</b></div>' : '') + '</div>' +
        (i.linked.length ? '<p>Linked with ' + i.linked.map(function (x) { return plate(x.lr); }).join(' ') + '</p>' : '') + '<h2>All expenses</h2>' + (i.rows.length ? i.rows.map(function (r) { return '<button class="item" data-open="' + esc(r.no) + '"><b>' + esc(T(r.type).en) + '</b><span><b>' + R(r.amount) + '</b></span><span>' + esc(r.reason) + (r.lr !== n ? ' (LR ' + esc(r.lr) + ')' : '') + '</span><span>' + badge(r.status) + '</span><span class="soft">' + esc(r.no) + ' · ' + esc(r.by) + ' · ' + day(r.at) + (r.charge === 'YES' ? ' · on customer bill' : '') + '</span><span></span></button>'; }).join('') : '<p class="wait">Nothing spent yet.</p>') +
        (i.found ? '<div class="note" id="lk"><label for="other" style="margin-top:0">Same job has another LR? <small>India LR + Nepal LR</small></label><input id="other" inputmode="numeric" autocomplete="off" placeholder="Other LR number"><button class="btn line" id="link">Link them</button></div>' : '');
      if ($('link')) $('link').onclick = function () { busy(this, function () { return call('link', { lr: n, other: $('other').value }).then(function () { toast('Linked'); showLr(n); }); }); };
    }, fail);
  }

  /* ---------- frame ---------- */
  function drawNav() {
    var items = boss() ? [['approve', 'check', 'Approve'], ['new', 'plus', 'New'], ['lr', 'find', 'Track LR']] : [['new', 'plus', 'New / नया'], ['mine', 'list', 'My entries / मेरी'], ['lr', 'find', 'Track LR']];
    $('nav').hidden = false; $('nav').innerHTML = items.map(function (i) { return '<button data-go="' + i[0] + '"' + (view === i[0] ? ' aria-current="page"' : '') + '>' + icon(i[1]) + i[2] + (i[0] === 'approve' && waitingCount ? '<i>' + waitingCount + '</i>' : '') + '</button>'; }).join('');
    $('who').innerHTML = esc(me.name) + (DEMO ? '' : ' <button id="out1">Log out</button>');
    if ($('out1')) $('out1').onclick = function () { call('logout').then(function () { me = null; F = null; mem.set('lrs', null); showLogin(); }, function (e) { toast(e.message); }); };
  }
  function draw() { drawNav(); ({ 'new': viewNew, mine: viewMine, approve: viewApprove, lr: viewLr })[view](); }
  function go(v) { view = v; draw(); window.scrollTo(0, 0); }

  document.addEventListener('click', function (ev) {
    var b = ev.target.closest('button'); if (!b) return; var d = b.dataset;
    if (d.go) go(d.go);
    else if (d.mode) { F.mode = d.mode; F.type = ''; F.reason = ''; F.lrs = []; keep(); viewNew(); }
    else if (d.type && F) { if (F.type !== d.type) { F.type = d.type; F.reason = ''; } keep(); document.querySelectorAll('.tile').forEach(function (t) { t.setAttribute('aria-pressed', t.dataset.type === F.type); }); drawRest(); drawSave(); $('amt').focus({ preventScroll: true }); $('rest').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    else if (d.reason !== undefined) { F.reason = F.reason === d.reason ? '' : d.reason; keep(); document.querySelectorAll('[data-reason]').forEach(function (t) { t.setAttribute('aria-pressed', t.dataset.reason === F.reason); }); }
    else if (d.lr) { F.lrs.push(d.lr); F.q = ''; F.more = false; keep(); viewNew(); load(d.lr); }
    else if (d.del) { F.lrs = F.lrs.filter(function (n) { return n !== d.del; }); keep(); viewNew(); }
    else if (d.open) openEntry(d.open);
    else if (d.track) showLr(d.track);
    else if (d.tab !== undefined) { tab = d.tab; viewApprove(); }
    else if (b.id === 'save') save(false);
  });
  document.addEventListener('input', function (ev) { if (!F) return; if (ev.target.id === 'veh') { F.vehicle = ev.target.value; keep(); } });
  document.addEventListener('change', function (ev) { if (F && ev.target.id === 'br') { F.branch = ev.target.value; keep(); } });
  function fromHash() { var m = /^#(E-\d+)$/i.exec(location.hash); if (m && me) openEntry(m[1].toUpperCase()); }
  window.addEventListener('hashchange', fromHash);

  function start(ready) {
    var old = DEMO ? null : mem.get('lrs'); if (old) lrs = old;
    return (ready ? Promise.resolve(ready) : call('boot')).then(function (r) {
      me = r.user; types = r.types; lrs = r.lrs; branches = r.branches; if (!DEMO) mem.set('lrs', lrs);
      view = boss() ? 'approve' : 'new'; waitingCount = 0; draw(); fromHash();
    });
  }
  // A phone left open all day should still know the new LRs.
  setInterval(function () { if (me && !document.hidden) call('boot').then(function (r) { lrs = r.lrs; types = r.types; if (!DEMO) mem.set('lrs', lrs); }, function () { /* try again next time */ }); }, 10 * 60 * 1000);

  function demoBar() {
    $('demo').hidden = false; $('demo').innerHTML = '<span>Demo with made-up LRs. See it as:</span><div class="seg" role="group" aria-label="See it as">' + [['Ramesh', 'Operator'], ['Owner', 'Approver']].map(function (u) { return '<button data-as="' + u[0] + '" aria-pressed="' + (demoUser === u[0]) + '">' + u[1] + '</button>'; }).join('') + '</div><button class="link" id="reset">Start again</button>';
    $('demo').onclick = function (ev) { var b = ev.target.closest('button'); if (!b) return; if (b.id === 'reset') { demo.reset(); mem.set('draft-Ramesh', null); mem.set('draft-Owner', null); demo = Demo.open(true); } else demoUser = b.dataset.as; F = null; info = {}; closeSheet(); demoBar(); start(); };
  }
  if (DEMO) demoBar();
  start().catch(function (e) {
    if (e.code === 'LOGIN') return;
    $('main').innerHTML = '<h1>' + (e.code === 'SETUP' ? 'Almost ready' : 'Could not open') + '</h1><p>' + esc(e.message) + '.</p>' + (e.code === 'SETUP' ? '<p><a href="/?demo=1">Try the demo</a></p>' : '<button class="btn" onclick="location.reload()">Try again</button>');
  });
})();
