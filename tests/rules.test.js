const { test, beforeEach } = require('node:test'); const assert = require('node:assert/strict');
global.Core = require('../public/core.js'); const Core = global.Core, Demo = require('../public/demo.js');
let db, s, now;
beforeEach(() => { now = Date.parse('2026-12-26T06:00:00Z'); db = Demo.seed(now); s = Core.service(Demo.store(db, () => {}, () => now)); });
const code = (c) => (e) => { assert.equal(e.code, c, e.message); return true; };
let n = 0; const add = (o) => s.add({ user: 'Ramesh', cid: 'c' + ++n, lrs: ['501201'], type: 'LABOUR', amount: 2120, reason: 'Unloading', photo: 'x', ...o });

test('LR numbers are tidied the same way everywhere', () => {
  for (const [a, b] of [[135186, '135186'], ['135186.0', '135186'], [' 135539 - a ', '135539-A'], ['lot-157', 'LOT-157'], [null, '']]) assert.equal(Core.normLr(a), b);
});
test('amounts: only real money is accepted', () => {
  assert.equal(Core.parseAmount('₹2,120.50'), 2120.5);
  for (const bad of ['', '0', '-5', 'abc', '1e5', '12.345', '10 000 001', 'NaN', null, '5+5']) assert.ok(Number.isNaN(Core.parseAmount(bad)), String(bad));
});
test('a split always adds up to the exact total', () => {
  for (let i = 0; i < 3000; i++) { const t = Math.ceil(Math.random() * 1e7) / 100, k = 1 + (i % 20); if (t * 100 < k) continue; const p = Core.split(t, k); assert.equal(p.length, k); assert.equal(Math.round(p.reduce((a, b) => a + b * 100, 0)), Math.round(t * 100)); assert.ok(p.every((x) => x > 0)); }
});
test('rupees use Indian commas', () => { assert.equal(Core.rupees(1234567), '₹12,34,567'); assert.equal(Core.rupees(999.5), '₹999.50'); assert.equal(Core.rupees(100000), '₹1,00,000'); });

test('a normal entry waits for approval and shows the right customer', () => {
  const e = add().entry; assert.equal(e.no, 'E-1001'); assert.equal(e.status, 'WAITING'); assert.equal(e.lines[0].party, 'SUNRISE FOODS'); assert.equal(e.flags, ''); assert.equal(add({ type: 'TOLL', amount: 90 }).entry.no, 'E-1002');
});
test('LR, type, amount and reason are all compulsory', () => {
  assert.throws(() => add({ lrs: [] }), code('LR')); assert.throws(() => add({ type: 'X' }), code('TYPE')); assert.throws(() => add({ amount: 0 }), code('AMOUNT')); assert.throws(() => add({ reason: ' ' }), code('REASON')); assert.throws(() => add({ lrs: ['hello'] }), code('LR')); assert.equal(db.exp.length, 0);
});
test('the same tap sent twice is saved once', () => { const a = add({ cid: 'same' }), b = add({ cid: 'same' }); assert.equal(b.repeat, true); assert.equal(a.entry.no, b.entry.no); assert.equal(db.exp.length, 1); });
test('a repeated expense is stopped, and marked if saved anyway', () => {
  add(); const r = add(); assert.ok(r.needConfirm); assert.equal(r.warnings[0].code, 'DUPLICATE?'); assert.equal(db.exp.length, 1);
  assert.match(add({ confirm: true }).entry.flags, /DUPLICATE\?/);
});
test('a rejected or cancelled entry does not count as a repeat', () => { const e = add().entry; s.cancel({ user: 'Ramesh', no: e.no }); assert.ok(add().entry); });
test('an LR missing from the register is questioned, not blocked', () => { const r = add({ lrs: ['999999'] }); assert.equal(r.warnings[0].code, 'LR NOT IN REGISTER'); assert.match(add({ lrs: ['999999'], confirm: true }).entry.flags, /NOT IN REGISTER/); });
test('truck cannot quietly be paid more than its freight', () => {
  assert.ok(add({ type: 'ADVANCE', amount: 10000 }).entry); const r = add({ type: 'BALANCE', amount: 501 }); assert.equal(r.warnings[0].code, 'MORE THAN FREIGHT'); assert.match(r.warnings[0].text, /₹500 /); assert.ok(add({ type: 'BALANCE', amount: 500 }).entry);
});
test('freight written on one LR covers every LR on the same truck', () => {
  const all = ['501204-A', '501204-B', '501204-C']; const e = add({ lrs: all, type: 'ADVANCE', amount: 71000 }).entry; assert.equal(e.lines.length, 3); assert.equal(e.total, 71000);
  const r = add({ lrs: ['501204-B'], type: 'BALANCE', amount: 1 }); assert.equal(r.warnings[0].code, 'MORE THAN FREIGHT');
});
test('one expense on many LRs is divided and stays one slip', () => { const e = add({ lrs: ['501204-A', '501204-B', '501204-c', '501204-A'], amount: 1000 }).entry; assert.deepEqual(e.lines.map((l) => l.amount), [333.34, 333.33, 333.33]); assert.equal(e.total, 1000); assert.equal(new Set(db.exp.map((r) => r.no)).size, 1); });
test('late expense after the bill is made gets a warning', () => { assert.match(add({ lrs: ['501188'] }).entry.flags, /BILL ALREADY MADE/); });
test('high amount and missing photo are marked', () => { const e = add({ amount: 9000, photo: '' }).entry; assert.match(e.flags, /HIGH AMOUNT/); assert.match(e.flags, /NO PHOTO/); });

test('customer agreed to less than the truck costs: only the agreed part is billed, and operators never see it', () => {
  const e = add({ type: 'DETENTION', amount: 32000, reason: 'Customer delay, 4 days', confirm: true }).entry, ok = (bill) => s.decide({ user: 'Owner', no: e.no, ok: true, charge: 'YES', bill });
  assert.throws(() => ok('abc'), code('AMOUNT')); assert.throws(() => ok(999999), code('AMOUNT')); assert.equal(ok('20,000').bill, 20000);
  assert.equal('bill' in s.get({ user: 'Ramesh', no: e.no }), false); assert.equal('bill' in s.list({ user: 'Ramesh' }).entries[0], false); assert.equal(s.get({ user: 'Owner', no: e.no }).bill, 20000);
  assert.equal(s.setCharge({ user: 'Owner', no: e.no, charge: 'YES' }).bill, 32000); assert.equal(s.setCharge({ user: 'Owner', no: e.no, charge: 'YES', bill: 25000 }).bill, 25000); assert.equal(s.setCharge({ user: 'Owner', no: e.no, charge: 'NO', why: 'Good relation' }).bill, 0);
});
test('customer part of a shared expense is divided on the same LRs', () => {
  const e = add({ lrs: ['501201', '501202', '501203'], amount: 3000 }).entry; s.decide({ user: 'Owner', no: e.no, ok: true, charge: 'YES', bill: 1000 }); assert.equal(s.get({ user: 'Owner', no: e.no }).bill, 1000);
});
test('papers changed on the way: only an approver can move an entry to the new LR, even after payment', () => {
  const e = add({ lrs: ['501201'], amount: 700 }).entry; assert.throws(() => s.setLr({ user: 'Ramesh', no: e.no, lr: '501202' }), code('STATE'));
  assert.throws(() => s.setLr({ user: 'Owner', no: e.no, lr: '501201' }), code('LR')); assert.throws(() => s.setLr({ user: 'Owner', no: e.no, lr: '999' }), code('LR'));
  s.decide({ user: 'Owner', no: e.no, ok: true, charge: 'YES' }); s.pay({ user: 'Owner', no: e.no }); const f = s.setLr({ user: 'Owner', no: e.no, lr: '501202', confirm: true }).entry;
  assert.equal(f.lines[0].lr, '501202'); assert.equal(f.status, 'PAID'); assert.equal(f.charge, 'YES');
  const o = add({ office: true, lrs: [], type: 'RENT', reason: 'Office rent', amount: 100 }).entry; assert.throws(() => s.setLr({ user: 'Owner', no: o.no, lr: '501202' }), code('STATE'));
});
test('LR not made yet: truck number first, LR later', () => {
  assert.throws(() => add({ pending: true, lrs: [], vehicle: '' }), code('VEHICLE')); const e = add({ pending: true, lrs: [], vehicle: 'hr-55-1234' }).entry; assert.equal(e.lines[0].lr, 'LR PENDING'); assert.equal(e.vehicle, 'HR-55-1234'); assert.match(e.flags, /LR PENDING/);
  assert.throws(() => s.setLr({ user: 'Ramesh', no: e.no, lr: '1' }), code('LR')); const f = s.setLr({ user: 'Ramesh', no: e.no, lr: '501202' }).entry; assert.equal(f.lines[0].lr, '501202'); assert.equal(f.flags, ''); assert.throws(() => s.setLr({ user: 'Ramesh', no: e.no, lr: '501201' }), code('STATE'));
});
test('office expense never touches an LR or a customer bill', () => { const e = add({ type: 'RENT', lrs: ['501201'], amount: 18000, reason: 'December rent', branch: 'BORDER' }).entry; assert.equal(e.lines[0].lr, 'OFFICE'); assert.equal(e.branch, 'BORDER'); assert.throws(() => s.decide({ user: 'Owner', no: e.no, ok: true, charge: 'YES' }), code('CHARGE')); assert.equal(s.decide({ user: 'Owner', no: e.no, ok: true, charge: 'NO' }).status, 'APPROVED'); });

test('only an approver can approve or pay', () => { const e = add().entry; for (const f of ['decide', 'pay', 'setCharge']) assert.throws(() => s[f]({ user: 'Ramesh', no: e.no, ok: true, charge: 'YES' }), code('ROLE')); });
test('approve, pay once, never twice', () => {
  const e = add().entry; assert.throws(() => s.pay({ user: 'Owner', no: e.no }), code('STATE')); assert.throws(() => s.decide({ user: 'Owner', no: e.no, ok: true }), code('CHARGE'));
  assert.equal(s.decide({ user: 'Owner', no: e.no, ok: true, charge: 'YES' }).charge, 'YES'); assert.throws(() => s.decide({ user: 'Owner', no: e.no, ok: true, charge: 'YES' }), code('STATE'));
  assert.equal(s.pay({ user: 'Owner', no: e.no, ref: 'UTR1' }).status, 'PAID'); assert.throws(() => s.pay({ user: 'Owner', no: e.no }), code('STATE')); assert.throws(() => s.decide({ user: 'Owner', no: e.no, ok: false, note: 'no no' }), code('STATE')); assert.throws(() => s.cancel({ user: 'Ramesh', no: e.no }), code('STATE'));
});
test('not billing a customer needs a reason; truck freight does not', () => {
  const e = add().entry; assert.throws(() => s.decide({ user: 'Owner', no: e.no, ok: true, charge: 'NO' }), code('WHY')); assert.equal(s.decide({ user: 'Owner', no: e.no, ok: true, charge: 'NO', why: 'Our mistake' }).why, 'Our mistake');
  const f = add({ type: 'ADVANCE', amount: 100 }).entry; assert.equal(s.decide({ user: 'Owner', no: f.no, ok: true, charge: 'NO' }).status, 'APPROVED');
});
test('customer refused later: billing can be changed after paying', () => { const e = add().entry; s.decide({ user: 'Owner', no: e.no, ok: true, charge: 'YES' }); s.pay({ user: 'Owner', no: e.no }); const f = s.setCharge({ user: 'Owner', no: e.no, charge: 'NO', why: 'Customer refused' }); assert.equal(f.charge, 'NO'); assert.equal(f.status, 'PAID'); assert.equal(s.setCharge({ user: 'Owner', no: e.no, charge: 'YES' }).why, ''); });
test('reject needs a reason, and approving your own entry is marked', () => { const e = add().entry; assert.throws(() => s.decide({ user: 'Owner', no: e.no, ok: false, note: '' }), code('NOTE')); assert.equal(s.decide({ user: 'Owner', no: e.no, ok: false, note: 'No bill' }).status, 'REJECTED'); const f = add({ user: 'Owner', type: 'TOLL', amount: 50 }).entry; assert.match(s.decide({ user: 'Owner', no: f.no, ok: true, charge: 'YES' }).flags, /SELF APPROVED/); });

test('operators never receive billing amounts', () => {
  add(); const seen = JSON.stringify([s.boot({ user: 'Ramesh' }), s.lrInfo({ user: 'Ramesh', lr: '501201' }), s.list({ user: 'Ramesh' })]);
  assert.ok(!/billing|"cost"|"boss"|"pin"/.test(seen), 'billing data leaked'); assert.ok(s.lrInfo({ user: 'Owner', lr: '501201' }).boss.billing > 0);
});
test('operators see only their own entries', () => { add(); add({ user: 'Owner', type: 'TOLL', amount: 10 }); assert.equal(s.list({ user: 'Ramesh' }).total, 1); assert.equal(s.list({ user: 'Owner' }).total, 2); assert.equal(s.list({ user: 'Owner', q: '501201' }).total, 2); });
test('India and Nepal LRs join into one job', () => {
  add({ lrs: ['501203'], amount: 100 }); add({ lrs: ['401050'], amount: 200 }); assert.throws(() => s.link({ user: 'Ramesh', lr: '501203', other: '7' }), code('LR')); s.link({ user: 'Ramesh', lr: '501203', other: '401050' });
  const i = s.lrInfo({ user: 'Ramesh', lr: '401050' }); assert.equal(i.total, 200); assert.equal(i.jobTotal, 300); assert.equal(i.linked[0].lr, '501203'); assert.throws(() => s.link({ user: 'Ramesh', lr: '401050', other: '501203' }), code('STATE'));
  s.link({ user: 'Ramesh', lr: '501202', other: '501201' }); s.link({ user: 'Ramesh', lr: '501201', other: '501203' }); assert.equal(s.lrInfo({ user: 'Ramesh', lr: '401050' }).linked.length, 3);
});
test('login: wrong PIN is refused, five wrong tries lock the name', () => { assert.equal(s.login({ name: ' ramesh ', pin: '1111' }).user.role, 'OPERATOR'); for (let i = 0; i < 5; i++) assert.throws(() => s.login({ name: 'Ramesh', pin: '0' }), code('PIN')); assert.throws(() => s.login({ name: 'Ramesh', pin: '1111' }), code('LOCKED')); assert.throws(() => s.login({ name: 'Nobody', pin: '' }), code('PIN')); });
