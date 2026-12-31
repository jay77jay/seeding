// v2026-12-28-1 批次分「同仁撿貨 → PT 檢查包裝」。執行：cd tests && node pick-pack.e2e.cjs
const {chromium} = require('playwright');
const fs = require('fs'), path = require('path');
const NM = process.env.LIBS || path.join(__dirname, 'node_modules'), ROOT = path.join(__dirname, '..');
const MAP = {'qrcodejs/1.0.0/qrcode.min.js': 'qrcodejs/qrcode.min.js', 'xlsx/0.18.5/xlsx.full.min.js': 'xlsx/dist/xlsx.full.min.js',
  'firebase-app-compat.js': 'firebase/firebase-app-compat.js', 'firebase-auth-compat.js': 'firebase/firebase-auth-compat.js', 'firebase-firestore-compat.js': 'firebase/firebase-firestore-compat.js'};
let pass = 0, fail = 0; const errs = [];
const ok = (name, cond, extra = '') => { if(cond){ pass++; console.log('✓', name); } else { fail++; console.log('✗', name, extra); } };
async function open(browser, q = '', guest = ''){
  const ctx = await browser.newContext({viewport: {width: 390, height: 844}}), page = await ctx.newPage();
  await page.route(/^https:\/\/(cdnjs|cdn\.jsdelivr|www\.gstatic)/, r => { const u = r.request().url(), k = Object.keys(MAP).find(k => u.endsWith(k));
    if(!k) return r.fulfill({status: 404, body: ''}); r.fulfill({contentType: 'application/javascript', body: fs.readFileSync(path.join(NM, MAP[k]))}); });
  await page.route('http://t.local/**', r => r.fulfill({contentType: 'text/html; charset=utf-8', body: fs.readFileSync(path.join(ROOT, new URL(r.request().url()).pathname))}));
  page.on('pageerror', e => errs.push(e.message));
  await page.goto('http://t.local/seeding.html?demo=1' + q);
  if(guest){ await page.fill('#gName', guest); await page.click('#gGo'); await page.locator('[data-tt="batch"]').click(); return page; }
  await page.locator('[data-wh="汐止倉"]').click(); await page.getByText('測試任務 1125').waitFor();
  return page;
}
(async () => {
  const browser = await chromium.launch(), TMP = require('os').tmpdir(), shot = (p, n) => p.screenshot({path: path.join(TMP, `pp_${n}.png`), fullPage: true});
  const wait = p => p.waitForTimeout(150), text = (p, s) => p.locator(s).innerText();
  const ids = p => p.locator('[data-b]').evaluateAll(xs => xs.map(x => x.dataset.b).join());
  const by = (n, x = {}) => ({by: n + '@t', byName: n, at: Date.now(), ...x});
  const set = (p, id, patch) => p.evaluate(([id, patch]) => { const b = __demo.rounds.find(r => r.id === id); for(const [f, o] of Object.entries(patch)) b[f] = {...(b[f] || {}), ...o}; __demo.emit(); }, [id, patch]);
  // ===== 同仁 =====
  const staff = async p => {
    const say = []; p.on('dialog', d => { say.push(d.message()); d.accept(); });
    await p.getByText('測試任務 1125').click(); await p.locator('[data-tt="batch"]').click();
    ok('同仁：四個篩選與數量', (await text(p, '#bSeg')).replace(/\s+/g, ' ') === '全部 3 待撿貨 2 待包裝 0 完成 1', await text(p, '#bSeg'));
    ok('更新前按「開始」的舊批次＝撿貨中', /測試員 撿貨中/.test(await text(p, '[data-b="b002"]')) && !/包裝：/.test(await text(p, '[data-b="b002"]')));
    // 舊批次是別人按的，由測試員按撿好：撿貨開始仍是原本的人，包裝沒有人
    await set(p, 'b002', {placed: {start: by('小葉')}}); await p.click('[data-b="b002"]'); await p.click('#pDone'); await p.click('#plSave'); await wait(p);
    const raw = await p.evaluate(() => { const b = __demo.rounds.find(r => r.id === 'b002'); return [b.picked.start.byName, b.picked.done.byName, !!b.placed.start]; });
    ok('舊批次按撿好 → 開始搬到撿貨、變待包裝', raw.join() === '小葉,測試員,false' && await p.locator('#bStart').isVisible(), raw.join()); await p.click('#backBtn');
    await p.click('[data-bf="pick"]'); ok('篩「待撿貨」只剩 B1', await ids(p) === 'b003', await ids(p));
    await p.click('[data-b="b003"]'); ok('沒撿好：不能開始包', await p.locator('#packWait').isVisible() && !(await p.locator('#bStart').count()));
    await shot(p, 'staff_pick');
    await p.click('#pStart'); await wait(p); ok('開始撿', /測試員 .* 開始撿/.test(await text(p, '#pickCard')) && await p.locator('#pUndo').isVisible());
    await p.click('#pUndo'); await wait(p); ok('放回待撿貨', await p.locator('#pStart').isVisible());
    await p.click('#pStart'); await p.click('#pOpen'); await p.fill('#plText', '3 號棧板'); await p.click('#plSave'); await wait(p);
    ok('先開放包裝：可以包、也還能按撿好', await p.locator('#bStart').isVisible() && await p.locator('#pDone').isVisible() && /3 號棧板/.test(await text(p, '#pickCard')));
    await p.click('#backBtn'); ok('先開放的批次：待撿貨、待包裝都看得到', await ids(p) === 'b003' && /待包裝 2/.test((await text(p, '#bSeg')).replace(/\s+/g, ' ')));
    await p.click('[data-b="b003"]'); await p.click('#pDone'); await p.click('#plSave'); await wait(p);
    ok('撿好後位置還在', /撿好/.test(await text(p, '#pickCard')) && /3 號棧板/.test(await text(p, '#pickCard')));
    await p.click('#pUndo'); await wait(p); ok('取消撿好', await p.locator('#pDone').isVisible());
    await p.click('#pDone'); await p.click('#plSave'); await wait(p);
    // 別人同時先按了開始包
    await p.evaluate(() => { const b = __demo.rounds.find(r => r.id === 'b003'); b.placed.start = {by: 'z@t', byName: '小華', at: Date.now()}; });
    await p.click('#bStart'); await wait(p); ok('兩人同時按：保留先按的人', /小華 已經先按了/.test(await text(p, '#toast')), await text(p, '#toast'));
    await p.evaluate(() => __demo.emit()); ok('內頁顯示小華包裝中', /小華/.test(await text(p, '#packCard')));
    // 多人分段包，最後由別人按完成 → 每單算給實際包的人
    await set(p, 'b003', {placed: {cp_1: by('小華', {from: 21, to: 24, n: 4})}});
    await p.click('#bDone'); ok('按完成的人沒有紀錄：先問從哪一單開始（v2026-12-31-1）', await p.locator('#finMe').isVisible()); await p.fill('#finFrom', '25'); await p.click('#finMe'); await p.locator('#finNo').waitFor(); await p.click('#finOk'); await wait(p); ok('包裝完成', /測試員 .* 完成/.test(await text(p, '#packCard')));
    await p.click('#backBtn'); await p.click('[data-bf="all"]');
    // 撿貨包裝同一人
    await p.evaluate(() => { const b = __demo.rounds.find(r => r.id === 'b002'); b.placed = {}; b.picked = {}; __demo.emit(); });
    await p.click('[data-b="b002"]'); await p.click('#pSolo'); await wait(p);
    ok('都我做：直接進包裝中', /撿貨、包裝同一人/.test(await text(p, '#pickCard')) && await p.locator('#bDone').isVisible());
    await p.click('#pUndo'); await wait(p); ok('都我做按錯：整個放回待撿貨', await p.locator('#pStart').isVisible());
    await p.click('#pSolo'); await wait(p); await p.click('#backBtn');
    await p.click('#taskMore'); const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#staffXls')]);
    const f = path.join(TMP, 'pp.xlsx'); await dl.saveAs(f); const XLSX = require(path.join(NM, 'xlsx')), wb = XLSX.readFile(f), J = n => XLSX.utils.sheet_to_json(wb.Sheets[n], {header: 1});
    const ppl = J('人員統計'), h = ppl[0], v = (n, c) => ppl.find(r => r[0] === n)[h.indexOf(c)];
    ok('統計：B1 小華包 4 單、測試員 6 單', v('小華', '批次包裝（單）') === 4 && v('測試員', '批次包裝（單）') === 6, JSON.stringify(ppl));
    ok('統計：測試員撿 2 批', v('測試員', '批次撿貨（批）') === 2);
    const bs = J('批次'), b1 = bs.find(r => r[0] === 'B1'); ok('批次分頁：撿貨人、位置、包裝人、狀態', b1[bs[0].indexOf('撿貨人')] === '測試員' && b1[bs[0].indexOf('貨放哪裡')] === '3 號棧板' && b1[bs[0].indexOf('包裝開始人')] === '小華' && b1[bs[0].indexOf('狀態')] === '完成', JSON.stringify(b1));
  };
  // ===== PT =====
  const pt = async p => {
    const say = []; p.on('dialog', d => { say.push(d.message()); d.accept(); });
    ok('PT：只有待包裝、完成', (await text(p, '#bSeg')).replace(/\s+/g, ' ') === '待包裝 0 完成 1', await text(p, '#bSeg'));
    ok('PT：待撿貨的不列出來，只說還有幾批', await ids(p) === '' && /另外 2 批還沒撿好/.test(await text(p, '#bWaitNote')));
    await set(p, 'b003', {picked: {start: by('小明'), done: by('小明'), place: by('小明', {text: '包裝台旁'})}});
    ok('同仁撿好 → 自動出現', (await ids(p)) === 'b003' && /另外 1 批/.test(await text(p, '#bWaitNote')));
    await shot(p, 'pt_list');
    await p.click('[data-b="b003"]'); let t = await text(p, '#packCard');
    ok('PT 內頁：誰撿的、放哪裡，沒有撿貨按鈕', /小明/.test(t) && /包裝台旁/.test(t) && !(await p.locator('#pickCard').count()));
    await p.click('#bStart'); await wait(p); await shot(p, 'pt_pack');
    await p.click('[data-bs="22"]'); await p.click('#rIss'); ok('PT 不能選「取消」', !(await p.locator('#itype [data-t="cancel"]').count()));
    await p.fill('#inote', '少一張'); await p.click('#isave'); await wait(p);
    ok('有問題：不能按完成、沒有「已處理」', await p.locator('#packBlock').isVisible() && !(await p.locator('#bDone').count()) && !(await p.locator('[data-solve]').count()));
    ok('寫明是誰撿的', /這批是 小明 撿的/.test(await text(p, '#app')));
    await shot(p, 'pt_issue');
    await p.click('[data-bs="22"]'); await p.click('#rIss'); ok('PT 問題視窗沒有「已處理好」', !(await p.locator('#iclr').count())); await p.click('#mClose');
    await p.click('#bCp'); await p.fill('#cpTo', '30'); say.length = 0; await p.click('#cpSave'); await wait(p);
    ok('全部記完但有問題：不會問完成', !say.length && !(await p.evaluate(() => __demo.rounds.find(r => r.id === 'b003').checked.done)), say.join());
    await p.evaluate(() => { __demo.rounds.find(r => r.id === 'b003').issues['22'].solved = {by: 'a', byName: '小明', at: Date.now()}; __demo.rounds.find(r => r.id === 'b003').issues['25'] = {type: 'cancel', by: 'a', at: Date.now()}; __demo.emit(); });
    await p.click('[data-bs="25"]'); ok('PT 點已取消的單：只提示不要包', /已經取消，不要包/.test(await text(p, '#toast')) && await p.locator('#modal').isHidden());
    await p.click('#bDone'); await wait(p); ok('問題處理好 → PT 可以完成、自己能取消', /小美（臨時） .* 完成/.test(await text(p, '#packCard')) && await p.locator('#bUndo').isVisible());
    await p.click('#backBtn'); await p.click('[data-bf="done"]'); ok('完成頁看得到', (await ids(p)).split(',').sort().join() === 'b001,b003', await ids(p));
    await p.click('[data-b="b001"]'); ok('別人完成的 PT 不能取消', !(await p.locator('#bUndo').count()));
  };
  const [a, b] = await Promise.all([open(browser), open(browser, '&join=DEMO', '小美')]); await Promise.all([staff(a), pt(b)]);
  await browser.close();
  console.log('頁面錯誤：', errs.length ? errs.join('\n') : '無'); console.log(`${pass} 通過，${fail} 失敗`);
  process.exit(fail || errs.length ? 1 : 0);
})().catch(e => { console.error('腳本中斷：', e.message, errs); process.exit(2); });
