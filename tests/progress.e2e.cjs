// v2026-12-31-10 客戶進度：4 天情境（多報、接著算、漏按補記、兩人同時改、完成）。執行：cd tests && npm i && node progress.e2e.cjs
const {chromium} = require('playwright');
const fs = require('fs'), path = require('path');
const NM = process.env.LIBS || path.join(__dirname, 'node_modules'), ROOT = path.join(__dirname, '..');
const MAP = {'firebase-app-compat.js': 'firebase/firebase-app-compat.js', 'firebase-auth-compat.js': 'firebase/firebase-auth-compat.js', 'firebase-firestore-compat.js': 'firebase/firebase-firestore-compat.js'};
let pass = 0, fail = 0; const errs = [];
const ok = (name, cond, extra = '') => { if(cond){ pass++; console.log('✓', name); } else { fail++; console.log('✗', name, extra); } };
const DAY = 864e5, T0 = Date.parse('2027-01-04T17:30:00+08:00');   // 第 1 天（一）17:30
(async () => {
  const browser = await chromium.launch(process.env.PW_CHROME ? {executablePath: process.env.PW_CHROME} : {});
  const ctx = await browser.newContext({viewport: {width: 390, height: 844}, timezoneId: 'Asia/Taipei', permissions: ['clipboard-read', 'clipboard-write']}), page = await ctx.newPage();
  await page.route(/^https:\/\/(cdnjs|cdn\.jsdelivr|www\.gstatic)/, r => { const u = r.request().url(), k = Object.keys(MAP).find(k => u.endsWith(k));
    if(!k) return r.fulfill({status: 404, body: ''}); r.fulfill({contentType: 'application/javascript', body: fs.readFileSync(path.join(NM, MAP[k]))}); });
  await page.route('http://localhost/**', r => r.fulfill({contentType: 'text/html; charset=utf-8', body: fs.readFileSync(path.join(ROOT, new URL(r.request().url()).pathname))}));
  page.on('pageerror', e => errs.push(e.message));
  const dialogs = []; page.on('dialog', d => { dialogs.push(d.message()); d.accept(); });
  await page.clock.setFixedTime(T0);
  await page.goto('http://localhost/seeding.html?demo=1&big=1');
  await page.locator('[data-wh="汐止倉"]').click();
  await page.locator('[data-lt="big"]').click(); await page.getByText('好玩國際 12 月專案').click();
  await page.locator('#progBtn').waitFor();
  const txt = s => page.locator(s).innerText(), open = async () => { await page.click('#progBtn'); await page.locator('#pgSave').waitFor(); };
  // 做到累計 n 單：依序把籃子勾成檢查完成，時間＝現在
  const doTo = n => page.evaluate(n => { const L = S.rounds.flatMap(r => r.orders.map(o => [r, o])); let P = {};
    L.forEach(([r, o], i) => { if(i >= n) return; o.items.forEach(it => { const k = o.slot + '_' + it.k; if(!(r.checked || {})[k]) (P[r.id] = P[r.id] || {})['checked.' + k] = stamp(); }); });
    return Promise.all(Object.entries(P).map(([id, p]) => api.updateRound('demobig', id, p))); }, n);
  // ---- 第 1 天：示範資料實際 270，回報 350 ----
  await open();
  ok('自動帶入實際 270 / 700', /實際包好 270 \/ 700/.test(await txt('#pgAct')) && await page.inputValue('#pgCum') === '270', await txt('#pgAct'));
  ok('沒存檔不能複製', await page.locator('#pgCopy').isDisabled());
  await page.fill('#pgCum', '701'); ok('超過總單數不能存', await page.locator('#pgSave').isDisabled() && /不能超過/.test(await txt('#pgInfo')));
  await page.fill('#pgCum', ''); ok('空白不能存', await page.locator('#pgSave').isDisabled());
  await page.fill('#pgCum', '350');
  ok('多報 80，提醒還沒撿的', /多報 80/.test(await txt('#pgInfo')) && /還沒撿貨/.test(await txt('#pgInfo')), await txt('#pgInfo'));
  await page.click('#pgSave'); await page.locator('[data-pg="2027-01-04"]').waitFor();
  const t1 = await txt('#pgText');
  ok('多報的文字：已包好 270、80 處理中，不寫已完成 350', /已包好 270 單，另有 80 單處理中，預計明天上午完成/.test(t1) && !/350/.test(t1), t1);
  await page.click('#pgCopy'); ok('複製到剪貼簿', (await page.evaluate(() => navigator.clipboard.readText())) === t1);
  if(process.env.SHOT) await page.screenshot({path: process.env.SHOT});
  await page.click('#pgSave'); await page.waitForTimeout(100);
  ok('同一天再按不會多一筆', await page.locator('[data-pg]').count() === 1);
  await page.click('#mClose');
  // ---- 第 2 天漏按（做到 500）；第 3 天 600 ----
  await page.clock.setFixedTime(T0 + DAY); await doTo(500);
  await page.clock.setFixedTime(T0 + 2 * DAY); await doTo(600); await open();
  ok('第 3 天預設 600、從 350 開始算＝250', await page.inputValue('#pgCum') === '600' && /本日回報 250 單（從 1\/4 的 350 開始算）/.test(await txt('#pgInfo')), await txt('#pgInfo'));
  await page.click('#pgSave'); await page.locator('[data-pg="2027-01-06"]').waitFor();
  await page.fill('#pgDay', '2027-01-05'); await page.waitForTimeout(100);
  ok('補記第 2 天：推算當天做到 500', await page.inputValue('#pgCum') === '500', await txt('#pgAct'));
  await page.click('#pgSave'); await page.locator('[data-pg="2027-01-05"]').waitFor();
  const L = await txt('#pgList'); ok('本日＝350、150、100', /1\/4　本日 350[\s\S]*1\/5　本日 150[\s\S]*1\/6　本日 100/.test(L), L);
  // ---- 改前一天，後一天跟著重算 ----
  await page.fill('#pgCum', '550'); await page.click('#pgSave'); await page.waitForTimeout(100);
  ok('改第 2 天為 550：第 3 天本日變 50', /1\/5　本日 200[\s\S]*1\/6　本日 50/.test(await txt('#pgList')));
  ok('實際數字還留著', /1\/5[\s\S]*實際 500・多報 50/.test(await txt('#pgList')));
  // ---- 兩人同時改 ----
  await page.evaluate(() => { const x = window.__demoProg.demobig; x.v++; x.days['2027-01-05'].cum = 520; });
  await page.fill('#pgCum', '540'); await page.click('#pgSave'); await page.waitForTimeout(200);
  ok('別人先改過：不蓋掉，換成最新 520', await page.inputValue('#pgCum') === '520' && (await page.evaluate(() => window.__demoProg.demobig.days['2027-01-05'].cum)) === 520);
  dialogs.length = 0; await page.fill('#pgCum', '300'); await page.click('#pgSave'); await page.waitForTimeout(100);
  ok('比前一天少：先確認', dialogs.some(d => /350/.test(d)));
  await page.click('#pgDel'); await page.waitForTimeout(100);
  ok('刪除節點，第 3 天改從第 1 天算', /1\/6　本日 250/.test(await txt('#pgList')) && await page.locator('[data-pg]').count() === 2);
  ok('修改紀錄有刪除', /刪除/.test(await page.locator('#sheet details').textContent()));
  await page.click('#mClose');
  // ---- 第 4 天完成 ----
  await page.clock.setFixedTime(T0 + 3 * DAY); await doTo(700); await open();
  ok('第 4 天：全部包好', /共 700 單，已全部包好/.test(await txt('#pgText')) && /本日回報 100/.test(await txt('#pgInfo')), await txt('#pgText'));
  await page.click('#pgSave'); await page.waitForTimeout(100); await page.click('#mClose');
  // ---- 計算規則 ----
  const R = await page.evaluate(() => {
    const at = Date.now(), v = {by: 'x', at}, list = JSON.stringify(Array.from({length: 10}, (_, i) => ({seq: i + 1}))), B = o => ({kind: 'batch', id: 'b', code: 'A', n: 10, list, items: [], picked: {}, placed: {}, checked: {}, issues: {}, ...o});
    const f = (o, cut) => { const c = progCount([], [B(o)], cut); return [c.total, c.done, c.picked].join(); };
    const w = o => { const c = progCount([{orders: [1, 2, 3].map(slot => ({slot, items: [{k: 0, name: 'n' + slot, qty: 1}]})), ...o}], []); return [c.total, c.done, c.picked].join(); };
    const dn = {checked: {done: v}, placed: {start: v}};
    return {no: f({}), pick: f({picked: {start: v, done: v}}), cp: f({picked: {done: v}, placed: {cp_1: {from: 1, to: 4, ...v}}}), dn: f(dn), short: f({...dn, issues: {all: {type: 'short', n: 3}}}), one: f({...dn, issues: {2: {type: 'wrong'}}}), cx: f({...dn, issues: {2: {type: 'cancel'}}}),
      cut: f(dn, at - 1), w: w({checked: {'1_0': v, '2_0': v}, issues: {2: {type: 'short'}}, placed: {'2_0': v}}), cancel: w({flags: {3: {type: 'cancel'}}, checked: {'1_0': v}}), hold: w({issues: {3: {type: 'other', solved: {outcome: 'hold', at}}}}), pass: w({issues: {3: {type: 'other', solved: {outcome: 'pass', at}}}})};
  });
  const E = {no: '10,0,0', pick: '10,0,10', cp: '10,4,6', dn: '10,10,0', short: '10,7,3', one: '10,9,1', cx: '9,9,0', cut: '10,0,0', w: '3,1,1', cancel: '2,1,0', hold: '2,0,0', pass: '3,1,0'};
  Object.keys(E).forEach(k => ok('計算 ' + k, R[k] === E[k], R[k] + ' 應為 ' + E[k]));
  // ---- 誰看得到 ----
  const see = p => page.evaluate(p => { const old = me; me = {...me, ...p}; render(); const n = !!$('#progBtn'), c = canProg(S.task); me = old; render(); return n || c; }, p);
  ok('主管看得到、員工／臨時／訪客看不到', await see({}) && !(await see({admin: false})) && !(await see({guest: true})) && !(await see({viewer: true})) && await see({admin: false, email: 'boss@test'}));
  // ---- 日常任務從 ⋯ 進去 ----
  await page.click('#backBtn'); await page.locator('[data-lt="daily"]').click(); await page.getByText('測試任務 1125').click();
  await page.click('#taskMore'); await page.click('#progOpen'); await page.locator('#pgSave').waitFor();
  ok('日常任務在 ⋯ 裡', /包好 12 \/ 103/.test(await txt('#pgAct')), await txt('#pgAct'));
  ok('頁面沒有錯誤', !errs.length, errs.join('\n'));
  await browser.close(); console.log(`\n${pass} 通過，${fail} 失敗`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
