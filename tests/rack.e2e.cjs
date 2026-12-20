// v2026-12-20-1 分輪出貨：同專案還有別的任務沒做完 → 提醒換層架；顯示「第 N 輪」；order-batcher 退回待貨寫的取消照樣算。執行：cd tests && node rack.e2e.cjs
// 示範模式（?demo=1），把假 API 換成兩個同專案的任務
const {chromium} = require('playwright');
const fs = require('fs'), path = require('path');
const NM = process.env.LIBS || path.join(__dirname, 'node_modules'), ROOT = path.join(__dirname, '..');
const MAP = {'qrcodejs/1.0.0/qrcode.min.js': 'qrcodejs/qrcode.min.js', 'xlsx/0.18.5/xlsx.full.min.js': 'xlsx/dist/xlsx.full.min.js',
  'firebase-app-compat.js': 'firebase/firebase-app-compat.js', 'firebase-auth-compat.js': 'firebase/firebase-auth-compat.js', 'firebase-firestore-compat.js': 'firebase/firebase-firestore-compat.js'};
let pass = 0, fail = 0; const errs = [];
const ok = (name, cond, extra = '') => { if(cond){ pass++; console.log('✓', name); } else { fail++; console.log('✗', name, extra); } };
const wave = (no, seq0, n) => ({id: String(no).padStart(3, '0'), no, seqFrom: seq0, seqTo: seq0 + n - 1, placed: {}, flags: {}, checked: {}, picked: {}, owners: {}, issues: {},
  orders: Array.from({length: n}, (_, i) => ({slot: i + 1, seq: seq0 + i, id: 'YS' + (seq0 + i), name: '測試' + (seq0 + i), p3: '123', note: '', ship: '宅配', items: [{k: 0, name: '海報', sku: 'SKU-A', qty: 1}, {k: 1, name: '毛巾', sku: 'SKU-B', qty: 1}]}))});
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({viewport: {width: 390, height: 844}}), page = await ctx.newPage();
  await page.route(/^https:\/\/(cdnjs|cdn\.jsdelivr|www\.gstatic)/, r => { const u = r.request().url(), k = Object.keys(MAP).find(k => u.endsWith(k));
    if(!k) return r.fulfill({status: 404, body: ''}); r.fulfill({contentType: 'application/javascript', body: fs.readFileSync(path.join(NM, MAP[k]))}); });
  await page.route('http://t.local/**', r => r.fulfill({contentType: 'text/html; charset=utf-8', body: fs.readFileSync(path.join(ROOT, new URL(r.request().url()).pathname))}));
  page.on('pageerror', e => errs.push(e.message)); page.on('dialog', d => d.accept());
  await page.goto('http://t.local/seeding.html?demo=1'); await page.locator('[data-wh="汐止倉"]').click(); await page.getByText('測試任務 1125').waitFor();
  const W = [wave(1, 92, 32), wave(1, 124, 50), wave(1, 300, 5)];
  await page.evaluate(W => {
    const now = Date.now(), base = {wh: '汐止倉', project: 'yoasobi', ships: ['宅配'], createdBy: 'boss@test', createdByName: '主管', assignees: [], members: [], status: 'open', big: true};
    const t1 = {...base, id: 'T1', name: 'yoasobi_第1輪_1220', round: 1, rounds: 1, orders: 32, createdAt: now - 3 * 3600e3};
    const t2 = {...base, id: 'T2', name: 'yoasobi_第2輪_1221', round: 2, rounds: 1, orders: 50, createdAt: now};
    const t3 = {...base, id: 'T3', name: '舊任務_第3輪_1219', project: '別的專案', rounds: 1, orders: 5, createdAt: now - 864e5};   // 舊版發布：沒有 round 欄位
    W[0].orders.slice(0, 10).forEach(o => o.items.forEach(it => { W[0].placed[`${o.slot}_${it.k}`] = {by: 'x', byName: '同事', at: now}; }));
    W[0].flags[5] = {type: 'cancel', by: 'boss@test', byName: '主管', at: now, src: 'order-batcher', note: '退回待貨，改到下一輪出'};
    window.__T = {T1: [t1, [W[0]]], T2: [t2, [W[1]]], T3: [t3, [W[2]]]}; window.__list = () => [t1, t2, t3].filter(t => !t.gone);
    window.__subs = new Set(); window.__emit = () => __subs.forEach(f => f());
    api.watchTasks = cb => { const f = () => cb(__list()); __subs.add(f); f(); return () => __subs.delete(f); };
    api.watchTask = (id, cb) => { const f = () => { const [t, r] = __T[id]; cb({...t}, JSON.parse(JSON.stringify(r))); }; __subs.add(f); f(); return () => __subs.delete(f); };
    api.getRounds = async id => JSON.parse(JSON.stringify(__T[id][1])); api.join = async () => {}; api.updateTask = async () => {};
    if(S.unsubTasks){ S.unsubTasks(); S.unsubTasks = null; } S.listTab = 'big'; openTasks();
  }, W);
  await page.waitForTimeout(500);
  let txt = await page.locator('#app').innerText();
  ok('任務清單：兩個任務都標「第 N 輪」', /yoasobi_第1輪_1220\s*第 1 輪/.test(txt) && /yoasobi_第2輪_1221\s*第 2 輪/.test(txt), txt.slice(0, 600));
  ok('舊版任務沒有 round 欄位：從名稱抓「第 3 輪」', /舊任務_第3輪_1219\s*第 3 輪/.test(txt));
  await page.evaluate(() => openTask('T2')); await page.waitForTimeout(500);
  let warn = await page.locator('#rackWarn').innerText().catch(() => '');
  ok('第 2 輪任務頁提醒：同專案還有第 1 輪沒做完、請用不同層架', /yoasobi_第1輪_1220/.test(warn) && /不同的層架/.test(warn), warn);
  ok('別的專案的任務不算', !/舊任務/.test(warn));
  await page.evaluate(() => openTask('T1')); await page.waitForTimeout(500);
  warn = await page.locator('#rackWarn').innerText().catch(() => '');
  ok('第 1 輪任務頁也提醒有第 2 輪', /yoasobi_第2輪_1221/.test(warn), warn);
  await page.evaluate(() => openTask('T3')); await page.waitForTimeout(500);
  ok('沒有同專案任務：不提醒', !(await page.locator('#rackWarn').count()));
  // 用網址直接打開（任務清單的監聽還沒開）也要提醒
  await page.evaluate(() => { if(S.unsubTasks){ S.unsubTasks(); S.unsubTasks = null; } S.tasks = []; openTask('T2'); }); await page.waitForTimeout(500);
  ok('直接打開任務頁：一樣有提醒', await page.locator('#rackWarn').count() === 1);
  // 第 1 輪做完（doneDay）→ 第 2 輪不再提醒
  await page.evaluate(() => { __T.T1[0].doneDay = '20261221'; __emit(); }); await page.waitForTimeout(500);
  ok('第 1 輪完成後提醒消失', !(await page.locator('#rackWarn').count()));
  // 波次、籃子頁顯示輪次
  await page.locator('[data-r="001"]').first().click(); await page.waitForTimeout(400);
  ok('波次頁標題「第 2 輪・第 1 波」', (await page.locator('#title').textContent()) === '第 2 輪・第 1 波', await page.locator('#title').textContent());
  await page.evaluate(() => { S.mode = 'slot'; S.slot = 1; S.view = 'slot'; render(); }); await page.waitForTimeout(300);
  ok('籃子頁「1 號籃」旁邊有「第 2 輪」', /1 號籃\s*第 2 輪/.test(await page.locator('#app').innerText()));
  // order-batcher 寫的取消：撿貨、播種、包材都扣掉
  const st = await page.evaluate(() => { const r = __T.T1[1][0]; return {cancel: isCancel(r, 5), total: roundStat(r).total, baskets: checkStat(r).total, pack: packExpected([r], []).宅配}; });
  ok('order-batcher 標的取消：那一籃算取消，不算進播種、檢查、包材', st.cancel && st.total === 31 * 2 && st.baskets === 31 && st.pack === 31, JSON.stringify(st));
  ok('沒有錯誤', !errs.length, errs.join('\n'));
  await browser.close(); console.log(`\n${pass} 通過、${fail} 失敗`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
