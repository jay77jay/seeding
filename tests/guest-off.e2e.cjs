// v2026-12-30-1 任務結束時臨時人員 QR Code 一起停用。執行：cd tests && node guest-off.e2e.cjs
const {chromium} = require('playwright');
const fs = require('fs'), path = require('path');
const NM = process.env.LIBS || path.join(__dirname, 'node_modules'), ROOT = path.join(__dirname, '..');
const MAP = {'qrcodejs/1.0.0/qrcode.min.js': 'qrcodejs/qrcode.min.js', 'xlsx/0.18.5/xlsx.full.min.js': 'xlsx/dist/xlsx.full.min.js',
  'firebase-app-compat.js': 'firebase/firebase-app-compat.js', 'firebase-auth-compat.js': 'firebase/firebase-auth-compat.js', 'firebase-firestore-compat.js': 'firebase/firebase-firestore-compat.js'};
let pass = 0, fail = 0; const errs = [];
const ok = (name, cond, extra = '') => { if(cond){ pass++; console.log('✓', name); } else { fail++; console.log('✗', name, extra); } };
async function open(browser){
  const ctx = await browser.newContext({viewport: {width: 390, height: 844}}), page = await ctx.newPage();
  await page.route(/^https:\/\/(cdnjs|cdn\.jsdelivr|www\.gstatic)/, r => { const u = r.request().url(), k = Object.keys(MAP).find(k => u.endsWith(k));
    if(!k) return r.fulfill({status: 404, body: ''}); r.fulfill({contentType: 'application/javascript', body: fs.readFileSync(path.join(NM, MAP[k]))}); });
  await page.route('http://t.local/**', r => r.fulfill({contentType: 'text/html; charset=utf-8', body: fs.readFileSync(path.join(ROOT, new URL(r.request().url()).pathname))}));
  page.on('pageerror', e => errs.push(e.message));
  await page.goto('http://t.local/seeding.html?demo=1'); await page.locator('[data-wh="汐止倉"]').click(); await page.getByText('測試任務 1125').waitFor();
  return page;
}
(async () => {
  const browser = await chromium.launch(), page = await open(browser);
  const set = (task, inv = {}) => page.evaluate(([task, inv]) => { S.warned = {}; me.cleaners = ['nobody@test']; $('#modal').hidden = true;
    Object.assign(__demo.invites.DEMO, {active: true}, inv); Object.assign(__demo.task, {status: 'open', doneDay: null, guestCode: 'DEMO', guestOff: null}, task); __demo.emit(); }, [task, inv]);
  const get = async () => { await page.waitForTimeout(80); return page.evaluate(() => ({on: __demo.invites.DEMO.active, st: __demo.task.status, off: __demo.task.guestOff})); };
  const today = await page.evaluate(() => todayTW()); let g;
  await set({}); g = await get(); ok('進行中的任務：QR Code 照常可用', g.on && g.st === 'open' && !g.off, JSON.stringify(g));
  await set({doneDay: today}); g = await get(); ok('今天剛做完：還沒結束，QR Code 照常可用', g.on && g.st === 'open', JSON.stringify(g));
  await set({doneDay: '20261201'}); g = await get(); ok('隔天自動結束：QR Code 一起停用', !g.on && g.st === 'closed' && g.off === 'DEMO', JSON.stringify(g));
  await set({status: 'closed'}); g = await get(); ok('以前結束、QR Code 還開著的任務：補停用', !g.on && g.off === 'DEMO', JSON.stringify(g));
  await set({status: 'closed', guestOff: 'OLD'}); g = await get(); ok('重開後換過新碼：再結束時停的是新碼', !g.on && g.off === 'DEMO', JSON.stringify(g));
  const n = await page.evaluate(async () => { let n = 0; const o = api.setInviteActive; api.setInviteActive = (...a) => { n++; return o(...a); }; S.warned = {}; __demo.emit(); __demo.emit(); await new Promise(r => setTimeout(r, 80)); api.setInviteActive = o; return n; });
  ok('停過的不會一直重寫', n === 0, n);
  await page.evaluate(() => { window.__o = api.setInviteActive; api.setInviteActive = async () => { throw new Error('斷線'); }; });
  await set({status: 'closed'}); g = await get(); ok('斷線沒停成功：不會誤記成已停用', g.on && !g.off, JSON.stringify(g));
  await page.evaluate(() => { api.setInviteActive = window.__o; __demo.emit(); }); g = await get(); ok('恢復連線後自動補停', !g.on && g.off === 'DEMO', JSON.stringify(g));
  await set({}); await page.evaluate(() => { me.viewer = true; Object.assign(__demo.task, {status: 'closed'}); __demo.emit(); }); g = await get(); ok('唯讀訪客打開清單：不寫入', g.on && !g.off, JSON.stringify(g));
  // 清單上的「直接刪除」
  await page.evaluate(() => { me.viewer = false; S.warned = {qr_DEMO: 1}; me.cleaners = ['me@test']; me.email = 'me@test'; Object.assign(__demo.task, {status: 'closed', doneDay: '20261201'}); __demo.emit(); });
  page.on('dialog', d => d.accept()); await page.click('#cDel'); g = await get(); ok('清單上刪除任務：QR Code 停用', !g.on && await page.evaluate(() => !!__demo.task.deleted), JSON.stringify(g));
  ok('沒有程式錯誤', !errs.length, errs.join());
  console.log(pass + ' 通過，' + fail + ' 失敗'); await browser.close(); process.exit(fail ? 1 : 0);
})();
