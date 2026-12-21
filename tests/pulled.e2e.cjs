// v2026-12-21-3 退回待貨／取消的單不算「沒做完」：批次、整波、任務完成、同專案提醒。執行：cd tests && node pulled.e2e.cjs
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
  const browser = await chromium.launch(), page = await open(browser), os = require('os');
  const card = id => page.locator(`[data-b="${id}"]`).innerText(), heads = () => page.locator('.grp-h').allInnerTexts();
  await page.evaluate(() => { window.cx = (id, seqs, src = 'order-batcher') => { const b = __demo.rounds.find(r => r.id === id);
    seqs.forEach(q => { b.issues[q] = {type: 'cancel', seq: q, orderId: 'x' + q, name: 'n', by: 'me@test', byName: 'Jay', at: Date.now(), ...(src ? {src, note: '退回待貨，改到下一輪出'} : {})}; }); __demo.emit(); }; });
  await page.getByText('測試任務 1125').click(); await page.locator('[data-tt="batch"]').click();
  await page.evaluate(() => cx('b001', [3, 5]));   // A1 做完 12 單，退回 2
  let c = await card('b001');
  ok('做完的批次有退回 → 仍是完成，寫明哪幾單', /✓ 完成/.test(c) && /10 單/.test(c) && /退回待貨 2 單，不要包：單序 3、5/.test(c), c);
  ok('上方不顯示「有問題」', !(await page.locator('#app, body').first().innerText()).includes('批有問題') && !(await heads()).some(x => x.includes('問題')));
  await page.evaluate(() => cx('b002', [13, 14]));   // A2 處理中 8 單，退回 2 → 揀貨量 16→12、8→6
  c = await card('b002');
  ok('沒做完的批次：單數、揀貨量扣掉退回', /6 單/.test(c) && /M×12、毛巾×6/.test(c), c);
  await page.locator('[data-b="b002"]').click();
  ok('批次裡有提醒，也沒有「已處理」按鈕', /退回待貨 2 單，不要包：單序 13、14/.test(await page.locator('#bCxNote').innerText()) && !(await page.locator('[data-solve]').count()));
  ok('那一單標「不要包」', /取消・不要包/.test(await page.locator('[data-bs="13"]').innerText()));
  await page.screenshot({path: path.join(os.tmpdir(), 'pulled1.png')});
  await page.evaluate(() => { const b = __demo.rounds.find(r => r.id === 'b002'); b.placed.cp_1_a = {from: 15, to: 18, n: 4, by: 'x', byName: '同事', at: Date.now()}; __demo.emit(); });
  await page.click('#backBtn'); c = await card('b002');
  ok('斷點：剩下的不含退回的單', /已完成 4\/6 單・剩單序 19–20/.test(c), c);
  await page.evaluate(() => cx('b003', Array.from({length: 10}, (_, i) => 21 + i)));
  ok('整批退回 → 排到最下面「全部退回待貨」', /全部退回待貨/.test(await card('b003')) && (await heads()).at(-1).includes('已完成・2 批'), JSON.stringify(await heads()));
  await page.screenshot({path: path.join(os.tmpdir(), 'pulled2.png'), fullPage: true});
  // 真的問題仍然要擋
  await page.evaluate(() => { __demo.rounds.find(r => r.id === 'b001').issues[4] = {type: 'short', by: 'x', at: Date.now()}; __demo.emit(); });
  ok('缺件仍算有問題', (await heads()).some(x => x.includes('還有問題沒處理')));
  await page.evaluate(() => { __demo.rounds.find(r => r.id === 'b001').issues[4].solved = {by: 'x', at: Date.now()}; __demo.rounds.find(r => r.id === 'b002').checked.done = {by: 'x', at: Date.now()};
    const [r1, r2] = __demo.rounds; r1.orders.forEach(o => { r1.flags[o.slot] = {type: 'cancel', by: 'x', at: Date.now(), src: 'order-batcher'}; }); __demo.emit(); });
  ok('還有散單沒做完 → 任務不算完成', !(await page.evaluate(() => __demo.task.doneDay)));
  await page.locator('[data-tt="loose"]').click();
  ok('整波取消 → 不顯示未開始', /全部取消/.test(await page.locator('[data-r="001"]').innerText()));
  await page.evaluate(() => { const r = __demo.rounds[1]; r.orders.forEach(o => o.items.forEach(it => { r.checked[`${o.slot}_${it.k}`] = {by: 'x', byName: '同事', at: Date.now()}; })); __demo.emit(); });
  await page.waitForTimeout(80);
  ok('其他都做完 → 第 1 輪自動變「已完成」', !!(await page.evaluate(() => __demo.task.doneDay)));
  ok('另一輪不再跳「還沒做完」提醒', await page.evaluate(() => { S.tasks = [{...__demo.task}]; return sameProjectOpen({id: 'T2', project: __demo.task.project, wh: __demo.task.wh}).length === 0; }));
  await browser.close();
  console.log('頁面錯誤：', errs.length ? errs.join('\n') : '無'); console.log(`${pass} 通過，${fail} 失敗`);
  process.exit(fail || errs.length ? 1 : 0);
})().catch(e => { console.error('腳本中斷：', e.message, errs); process.exit(2); });
