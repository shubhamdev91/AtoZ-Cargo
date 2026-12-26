// Opens the tool like a phone and does the whole job: enter, warn, slip, approve, pay.
const { test, before, after, beforeEach, afterEach } = require('node:test'); const assert = require('node:assert/strict'); const path = require('path'), fs = require('fs'), os = require('os');
const { chromium } = require('playwright'); const start = require('./dev-server');
const SHOTS = process.env.SHOTS; let browser, srv, ctx, errors; const JPG = path.join(os.tmpdir(), 'atoz-bill.jpg');
before(async () => { browser = await chromium.launch(); const p = await browser.newPage(); await p.setContent('<body style="margin:0;background:#fff;font:40px sans-serif;padding:60px">LABOUR BILL<br><br>Unloading 106 boxes x 20<br><br><b>Total 2,120</b></body>'); fs.writeFileSync(JPG, await p.screenshot({ type: 'jpeg' })); await p.close(); });
after(() => browser.close());
beforeEach(async () => { srv = await start(); ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: 'en-IN' }); ctx.setDefaultTimeout(8000); errors = []; });
afterEach(async () => { await ctx.close(); srv.close(); assert.deepEqual(errors, []); });
async function open(name, pin, hash = '') {
  const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  // The login cookie is "Secure"; localhost counts as secure in Chromium.
  await ctx.clearCookies(); await p.goto(srv.url + '/' + hash); await p.selectOption('#name', name); await p.fill('#pin', pin); await p.click('text=Log in >> nth=-1'); await p.waitForSelector('#nav:not([hidden])'); return p;
}
const shot = async (p, n) => { if (SHOTS) { await p.waitForTimeout(350); await p.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
const pick = async (p, q, lr) => { await p.fill('#lrq', q); await p.click(`[data-lr="${lr}"]`); };
const fill = async (p, type, amt, reason) => { await p.click(`[data-type="${type}"]`); await p.fill('#amt', String(amt)); await p.click(`[data-reason="${reason}"]`); };
const wide = (p) => p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
const rows = () => srv.w.sheet('EXPENSES').cells.slice(2).filter(Boolean);

test('whole job: enter with photo, slip, approve, pay', async () => {
  let p = await open('Ramesh', '1111'); await shot(p, '1-new-entry'); await pick(p, '1101', '501201'); assert.match(await p.textContent('.chosen'), /SUNRISE FOODS/);
  await shot(p, '2-lr-found'); await fill(p, 'LABOUR', '2,120', 'Unloading'); await p.fill('#to', 'Labour head'); await p.setInputFiles('#ph', JPG); await p.waitForSelector('.photo img'); assert.match(await p.textContent('#save'), /₹2,120/); assert.equal(await wide(p), false); await p.evaluate(() => document.querySelector('#rest').scrollIntoView()); await shot(p, '3-amount-reason');
  await p.click('#save'); await p.waitForSelector('#slip[src^=data]'); assert.match(await p.getAttribute('#slip', 'alt'), /E-1001 \| LR 501201 \| Labour ₹2,120 \| Unloading.*Waiting/s); await shot(p, '4-slip-waiting'); assert.equal(rows().length, 1); assert.equal(rows()[0][12], 'WAITING');
  p = await open('Owner', '9999'); await p.waitForSelector('[data-card="E-1001"]'); await p.waitForFunction(() => /Billing/.test(document.querySelector('[data-spent]').textContent)); await p.click('[data-photo]'); await p.waitForSelector('img[alt="Bill photo"]'); await p.evaluate(() => scrollTo(0, 0)); await shot(p, '5-approve');
  assert.equal(await p.getAttribute('[data-g=charge] [data-v=YES]', 'aria-pressed'), 'true'); await p.click('[data-ok]'); await p.waitForSelector('text=Nothing is waiting'); assert.equal(rows()[0][13], 'YES');
  await p.click('[data-tab=APPROVED]'); await p.fill('[data-ref]', '512345678901'); await shot(p, '6-to-pay'); await p.click('[data-pay]'); await p.waitForSelector('text=Nothing to pay'); assert.equal(rows()[0][12], 'PAID'); assert.equal(rows()[0][20], '512345678901');
  await p.click('[data-tab=""]'); await p.click('[data-open="E-1001"]'); await p.waitForSelector('#slip[src^=data]'); assert.match(await p.getAttribute('#slip', 'alt'), /Paid/); await shot(p, '7-slip-paid'); await p.click('#done'); await p.click('[data-go=lr]'); await p.fill('#tq', '501201'); await p.click('[data-track="501201"]'); await p.waitForSelector('text=All expenses'); assert.match(await p.textContent('#out'), /Labour/); await shot(p, '8-track-lr');
});
test('log in: pick a name from the sheet, new person appears, typing still works if names cannot load', async () => {
  const p = await ctx.newPage(); await p.goto(srv.url); await p.waitForFunction(() => document.querySelectorAll('#name option').length > 1);
  const names = () => p.locator('#name option').allTextContents(); assert.deepEqual((await names()).slice(1), ['Ramesh', 'Owner']); await shot(p, '0-login');
  await p.click('text=Log in >> nth=-1'); assert.match(await p.textContent('#lerr'), /Choose your name/); await p.selectOption('#name', 'Ramesh'); await p.click('text=Log in >> nth=-1'); assert.match(await p.textContent('#lerr'), /Write your PIN/);
  srv.w.sheet('USERS').appendRow(['Suresh KLB', '0042']); await p.reload(); await p.waitForFunction(() => [...document.querySelectorAll('#name option')].some((o) => o.textContent === 'Suresh KLB'));
  await p.selectOption('#name', 'Suresh KLB'); await p.fill('#pin', '0042'); let boots = 0; p.on('request', (r) => { if (/"boot"/.test(r.postData() || '')) boots++; }); await p.click('text=Log in >> nth=-1'); await p.waitForSelector('#lrq'); assert.equal(boots, 0); assert.match(await p.textContent('#who'), /Suresh KLB/);
  await p.click('#out1'); await p.waitForSelector('#pin'); assert.equal(await p.inputValue('#name'), 'Suresh KLB');
  const c2 = await browser.newContext({ viewport: { width: 390, height: 844 } }); const q = await c2.newPage(); await q.route('**/api/rpc', (r) => (/"names"/.test(r.request().postData()) ? r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":false,"code":"ACTION","message":"Unknown action"}' }) : r.continue()));
  await q.goto(srv.url); await q.waitForSelector('input#name'); await q.fill('#name', 'Ramesh'); await q.fill('#pin', '1111'); await q.click('text=Log in >> nth=-1'); await q.waitForSelector('#lrq'); await c2.close();
});
test('repeat expense: stopped, can go back, or be saved with a warning', async () => {
  const p = await open('Ramesh', '1111'); const once = async () => { await pick(p, '501201', '501201'); await fill(p, 'LABOUR', 2120, 'Unloading'); await p.click('#save'); }; await once(); await p.click('#done');
  await pick(p, '501201', '501201'); await p.waitForSelector('text=Already entered'); await fill(p, 'LABOUR', 2120, 'Unloading'); await p.click('#save'); await p.waitForSelector('#yes'); assert.match(await p.textContent('#sheet'), /already entered in E-1001 by Ramesh/); await shot(p, '9-duplicate'); await p.click('#back'); assert.equal(rows().length, 1); assert.equal(await p.inputValue('#amt'), '2120');
  await p.click('#save'); await p.click('#yes'); await p.waitForSelector('#slip[src^=data]'); assert.equal(rows().length, 2); assert.match(rows()[1][21], /DUPLICATE\?/);
});
test('nothing can be missed: each empty step tells what to do', async () => {
  const p = await open('Ramesh', '1111'); const err = async (re) => { await p.click('#save'); assert.match(await p.textContent('#err'), re); }; await err(/LR number/); await pick(p, '501202', '501202'); await err(/what it is for/); await p.click('[data-type=OTHER]'); await err(/amount/); await p.fill('#amt', '12a'); await err(/amount/); await p.fill('#amt', '100'); await err(/reason/); await p.fill('#own', 'Tarpaulin'); await p.click('#save'); await p.waitForSelector('#slip'); assert.equal(rows()[0][6], 'Tarpaulin');
});
test('truck with 3 LRs: divided equally in one tap', async () => {
  const p = await open('Ramesh', '1111'); await pick(p, '4401', '501204-A'); await p.click('#mates'); assert.equal(await p.locator('.chosen').count(), 3); await fill(p, 'CUSTOM', 1000, 'Slot booking'); assert.match(await p.textContent('#hint'), /divided on 3 LRs/); await shot(p, '10-split'); await p.click('#save'); await p.waitForSelector('#slip[src^=data]'); assert.deepEqual(rows().map((r) => r[5]), [333.34, 333.33, 333.33]); assert.equal(new Set(rows().map((r) => r[1])).size, 1); await shot(p, '11-split-slip');
});
test('LR not made yet, then added; office expense; cancel', async () => {
  const p = await open('Ramesh', '1111'); await p.click('[data-mode=pending]'); await p.fill('#veh', 'NA-1KH-55'); await fill(p, 'LABOUR', 500, 'Loading'); await p.click('#save'); await p.waitForSelector('#slip'); await p.click('#done'); assert.equal(rows()[0][3], 'LR PENDING');
  await p.click('[data-go=mine]'); await p.click('[data-open="E-1001"]'); await p.fill('[data-lrform] input', '401050'); await p.click('[data-setlr]'); await p.waitForSelector('text=is on the new LR'); assert.equal(rows()[0][3], '401050');
  await p.click('[data-go=new]'); await p.click('[data-mode=office]'); await p.selectOption('#br', 'BORDER'); await p.click('[data-type=RENT]'); await p.fill('#amt', '18000'); await p.fill('#own', 'December rent'); await p.click('#save'); await p.waitForSelector('#slip'); assert.equal(rows()[1][3], 'OFFICE'); assert.equal(rows()[1][8], 'BORDER'); await p.click('#done');
  await p.click('[data-go=mine]'); await p.click('[data-open="E-1002"]'); await p.click('#cx'); await p.waitForSelector('text=E-1002 cancelled'); assert.equal(rows()[1][12], 'CANCELLED');
});
test('bad network: nothing is lost and nothing is saved twice', async () => {
  const p = await open('Ramesh', '1111'); await pick(p, '501201', '501201'); await fill(p, 'TOLL', 90, 'Toll'); srv.setDown(true); const e = console.error; console.error = () => {}; await p.click('#save'); await p.waitForFunction(() => /Could not reach/.test(document.querySelector('#err').textContent)); console.error = e; srv.setDown(false); assert.equal(rows().length, 0); assert.equal(await p.inputValue('#amt'), '90');
  await p.reload(); await p.waitForSelector('#amt'); assert.equal(await p.inputValue('#amt'), '90'); srv.setSlow(400); await p.evaluate(() => { for (let i = 0; i < 5; i++) document.querySelector('#save').click(); }); await p.waitForSelector('#slip[src^=data]'); assert.equal(rows().length, 1);
});
test('approver: link from WhatsApp opens the entry; reject; not billing needs a reason', async () => {
  let p = await open('Ramesh', '1111'); await pick(p, '501203', '501203'); await fill(p, 'DETENTION', 6000, 'Our delay'); await p.click('#save'); await p.waitForSelector('text=Enter how many days'); await p.fill('#days', '2'); await p.click('#save'); await p.waitForSelector('#slip'); await p.click('#done'); await pick(p, '501202', '501202'); await fill(p, 'RTO', 700, 'Challan'); await p.click('#save'); await p.waitForSelector('#slip');
  p = await open('Owner', '9999', '#E-1001'); await p.waitForSelector('#sheet [data-card="E-1001"]'); assert.equal(await p.getAttribute('#sheet [data-v="Our mistake"]', 'aria-pressed'), 'true'); await p.click('#sheet [data-ok]'); await p.waitForSelector('#sheet', { state: 'hidden' }); assert.deepEqual([rows()[0][13], rows()[0][14]], ['NO', 'Our mistake']);
  await p.waitForSelector('[data-card="E-1002"]'); await p.click('[data-ok]'); await p.waitForSelector('text=Choose why the customer will not pay'); assert.equal(rows()[1][12], 'WAITING'); await p.click('[data-rej]'); await p.fill('[data-note]', 'No challan copy'); await p.click('[data-rejgo]'); await p.waitForSelector('text=Nothing is waiting'); assert.equal(rows()[1][12], 'REJECTED');
});
test('customer pays a part; wrong LR is moved by the approver', async () => {
  let p = await open('Ramesh', '1111'); await pick(p, '501203', '501203'); await fill(p, 'DETENTION', 8000, 'Customer delay'); await p.fill('#days', '2'); await p.click('#save'); await p.waitForSelector('#slip'); assert.equal(rows()[0][6], 'Customer delay, 2 days');
  p = await open('Owner', '9999'); const c = p.locator('[data-card="E-1001"]'); assert.match(await c.textContent(), /₹4,000 a day/); await c.locator('[data-billamt]').fill('5000'); await shot(p, '12-part-billing'); await c.locator('[data-ok]').click(); await p.waitForSelector('text=Nothing is waiting'); assert.deepEqual([rows()[0][13], rows()[0][22]], ['YES', 5000]);
  await p.click('[data-tab=APPROVED]'); assert.match(await c.textContent(), /Customer pays ₹5,000, we bear ₹3,000/); await c.locator('summary >> text=Wrong LR').click(); await c.locator('[data-lrform] input').fill('501202'); await c.locator('[data-setlr]').click(); await p.waitForSelector('text=is on the new LR'); assert.equal(rows()[0][3], '501202');
});
test('names with code in them are shown as plain text', async () => { srv.w.sheet('LR DATA').getRange(2, 3).setValue('<img src=x onerror=window.bad=1>'); const p = await open('Ramesh', '1111'); await pick(p, '501201', '501201'); assert.match(await p.textContent('.chosen'), /<img src=x/); assert.equal(await p.evaluate(() => window.bad), undefined); });
test('demo works without any server, in dark mode and on a tiny phone', async () => {
  const out = path.join(os.tmpdir(), 'atoz-demo.html'); require('child_process').execFileSync('node', [path.join(__dirname, '../scripts/build.js'), 'demo', out]); const c = await browser.newContext({ viewport: { width: 330, height: 640 }, colorScheme: 'dark' }); const p = await c.newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto('file://' + out);
  await p.waitForSelector('#lrq'); await pick(p, '501205', '501205'); await fill(p, 'ADVANCE', 40000, 'Loading done'); assert.equal(await wide(p), false); await p.click('#save'); await p.waitForSelector('#slip[src^=data]'); await p.click('#done'); await p.click('[data-as=Owner]'); await p.waitForSelector('[data-card="E-1004"]'); assert.equal(await wide(p), false); if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'dark-small.png') }); await p.click('[data-card="E-1004"] [data-ok]'); await p.waitForFunction(() => !document.querySelector('[data-card="E-1004"]')); await c.close();
});
