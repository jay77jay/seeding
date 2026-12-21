// v2026-12-21-2 批次清單：做完的排到最下面。執行：cd tests && node batch-order.e2e.cjs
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
  const ids = () => page.locator('[data-b]').evaluateAll(xs => xs.map(x => x.dataset.b).join()), heads = () => page.locator('.grp-h').allInnerTexts();
  await page.getByText('測試任務 1125').click(); await page.locator('[data-tt="batch"]').click();
  let h = await heads();
  ok('A1 做完 → 排最下面', await ids() === 'b002,b003,b001', await ids());
  ok('標題：還剩幾批、已完成', h[0] === 'A 組・還剩 1 / 2 批・8 單' && h[1] === 'B 組・1 批・10 單' && h[2] === '✓ 已完成・1 批・12 單', JSON.stringify(h));
  await page.evaluate(() => { const b = __demo.rounds.find(r => r.id === 'b002'); b.checked.done = {by: 'x', byName: '同事', at: Date.now()}; b.issues.all = {type: 'short', n: 1, by: 'x', at: Date.now()}; __demo.emit(); });
  h = await heads();
  ok('做完但有問題 → 排在已完成前面，空的組不顯示', await ids() === 'b003,b002,b001' && h.length === 3 && h[1].includes('還有問題沒處理'), JSON.stringify(h));
  await page.screenshot({path: path.join(require('os').tmpdir(), 'order.png'), fullPage: true});
  await page.evaluate(() => { __demo.rounds.find(r => r.id === 'b002').issues.all.solved = {by: 'x', at: Date.now()}; __demo.emit(); });
  ok('問題處理好 → 併入已完成', (await heads())[1] === '✓ 已完成・2 批・20 單' && await ids() === 'b003,b001,b002', JSON.stringify(await heads()));
  await page.evaluate(() => { const b = __demo.rounds.find(r => r.id === 'b001'); delete b.checked.done; __demo.emit(); });
  ok('取消完成 → 回到原本的組', await ids() === 'b001,b003,b002', await ids());
  await page.locator('[data-b="b002"]').click(); ok('最下面的批次點得進去', await page.locator('#bUndo').isVisible());
  await browser.close();
  console.log('頁面錯誤：', errs.length ? errs.join('\n') : '無'); console.log(`${pass} 通過，${fail} 失敗`);
  process.exit(fail || errs.length ? 1 : 0);
})().catch(e => { console.error('腳本中斷：', e.message, errs); process.exit(2); });
