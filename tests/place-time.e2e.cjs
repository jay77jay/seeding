// v2026-12-30-4 播種開始／結束時間、每人每日統計。執行：cd tests && node place-time.e2e.cjs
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
  const browser = await chromium.launch(), page = await open(browser), TMP = require('os').tmpdir(), XLSX = require(path.join(NM, 'xlsx'));
  page.on('dialog', d => d.accept()); const shot = n => page.screenshot({path: path.join(TMP, `pt_${n}.png`), fullPage: false}), wait = () => page.waitForTimeout(100), text = s => page.locator(s).innerText();
  await page.getByText('測試任務 1125').click(); if(await page.locator('[data-tt="loose"]').count()) await page.locator('[data-tt="loose"]').click();
  await page.locator('[data-r="001"]').click(); await page.locator('[data-m="item"]').click(); await page.locator('[data-k]').first().click(); await wait();
  ok('還沒開始：提示先按開始播種', /還沒開始/.test(await text('#ptime')) && await text('#own') === '開始播種'); await shot('before');
  await page.click('#own'); await wait(); ok('按了：顯示我、開始時間，可以取消', /我・\d\d:\d\d 開始播種/.test(await text('#ptime')) && await text('#own') === '取消開始', await text('#ptime')); await shot('start');
  const need = await page.locator('.cell.need').count(); await page.locator('.cell.need').first().click(); await wait(); ok('放了一格後：按鈕變成換別人放', await text('#own') === '換別人放');
  for(let i = 1; i < need; i++) await page.locator('.cell.need').first().click(); await wait();
  ok('放完：自動有結束時間、按鈕收起來', /測試員 \d\d:\d\d–\d\d:\d\d（/.test(await text('#ptime')) && !(await page.locator('#own').count()), await text('#ptime')); await shot('done');
  await page.locator('.cell.put').first().click(); await wait(); ok('點錯取消一格：回到進行中', await page.locator('#own').count() === 1 && /開始播種/.test(await text('#ptime')));
  await page.locator('.cell.need').first().click(); await wait(); await page.click('#toList'); await wait(); ok('商品清單看得到時間', /⏱ 測試員 \d\d:\d\d–/.test(await text('#app'))); await shot('list');
  // 固定資料驗證計算（台灣時間 2026/12/29）
  const xl = async () => { await page.evaluate(() => { S.pack = null; }); const [dl] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => downloadStaffStats(__demo.task, __demo.rounds))]); const f = path.join(TMP, 'pt.xlsx'); await dl.saveAs(f); const wb = XLSX.readFile(f); const J = n => wb.Sheets[n] ? XLSX.utils.sheet_to_json(wb.Sheets[n], {header: 1, defval: ''}) : []; return {wb, J, obj: n => { const [h, ...r] = J(n); return r.map(x => Object.fromEntries(h.map((k, i) => [k, x[i]]))); }}; };
  await page.evaluate(() => {
    const T = (h, m, s = 0, d = 29) => Date.UTC(2026, 11, d, h - 8, m, s), A = at => ({by: 'guest:u1', byName: '小甲（臨時）', at}), A2 = at => ({by: 'guest:u2', byName: '小甲（臨時）', at}), B = at => ({by: 'b@t', byName: '小乙', at}), C = at => ({by: 'c@t', byName: '小乙', at});
    const mk = (slot, its) => ({slot, seq: slot, id: 'O' + slot, name: 'N' + slot, p3: '111', items: its.map(([name, qty], k) => ({k, name, sku: name, qty}))});
    const r = __demo.rounds.find(x => x.id === '001'); __demo.rounds.splice(0, __demo.rounds.length, r);
    Object.assign(r, {no: 1, orders: [mk(1, [['甲', 1], ['乙', 3]]), mk(2, [['甲', 2]]), mk(3, [['甲', 1]]), mk(4, [['乙', 1]])], picked: {}, flags: {}, issues: {}, owners: {
        [hk(itemKeyOf({name: '甲', sku: '甲'}))]: {email: 'guest:u1', name: '小甲（臨時）', at: T(9, 0), item: '甲'}, [hk(itemKeyOf({name: '乙', sku: '乙'}))]: {email: 'b@t', name: '小乙', at: T(8, 0), item: '乙'}},
      placed: {'1_0': A(T(9, 2)), '2_0': A(T(9, 4)), '3_0': A(T(10, 4)), '1_1': B(T(9, 30)), '4_0': B(T(9, 36))},
      checked: {'1_0': A2(T(23, 50)), '1_1': A2(T(23, 55)), '2_0': A2(T(0, 5, 0, 30)), '3_0': C(T(11, 0))}});
    const L = [1, 2, 3].map(i => ({seq: 100 + i, id: 'B' + i, name: 'n', p3: '1'}));
    __demo.rounds.push({id: 'b1', kind: 'batch', code: 'A1', n: 3, seqFrom: 101, seqTo: 103, list: JSON.stringify(L), items: [{name: '甲', qty: 1}], pick: [{name: '甲', qty: 3}], picked: {start: B(T(13, 0)), done: B(T(13, 40))}, placed: {start: A(T(14, 0))}, checked: {done: A(T(14, 50))}, issues: {}});
  });
  const x = await xl(), pl = x.obj('播種明細'), d = x.obj('每人每日'), ppl = x.obj('人員統計'), bk = x.obj('籃子明細');
  const a = pl.find(r => r.商品 === '甲'), b = pl.find(r => r.商品 === '乙');
  ok('播種明細：開始用按鈕時間、中間停 60 分不算、件數對', a.開始 === '2026/12/29 09:00:00' && a.結束 === '2026/12/29 10:04:00' && a['作業時間（分）'] === 4 && a['停頓超過15分（分）'] === 60 && a.籃數 === 3 && a.件數 === 4 && a.開始時間來源 === '按開始播種' && a.商品狀態 === '放完', JSON.stringify(a));
  ok('太早按開始（1.5 小時前）：改用第一格、標估', b.開始 === '2026/12/29 09:30:00' && b['作業時間（分）'] === 6 && /估/.test(b.開始時間來源) && b.件數 === 4, JSON.stringify(b));
  const g = d.filter(r => r.人員 === '小甲（臨時）'), g1 = g[0], g2 = g[1];
  ok('每人每日：跨午夜分兩天（台灣時間）', g.length === 2 && g1.日期 === '2026/12/29' && g2.日期 === '2026/12/30' && g1.第一筆 === '09:00' && g1.最後一筆 === '23:55', JSON.stringify(g));
  ok('每人每日：播種 4 分＋批次包裝 50 分（自己開始到完成照算）＋檢查 5 分', g1['作業時間（分）'] === 59 && g1['播種時間（分）'] === 4 && g1['批次包裝時間（分）'] === 50 && g1['檢查時間（分）'] === 5 && g1['作業時間（分）'] + g1['停頓（分）'] === 895, JSON.stringify(g1));
  ok('每小時：50 分 3 單＝3.6；不到 10 分鐘留空白', g1['批次包裝每小時（單）'] === 3.6 && g1['播種每小時（件）'] === '' && g1['批次包裝（單）'] === 3, JSON.stringify(g1));
  const bb = d.filter(r => r.人員 === '小乙'); ok('員工同名不合併（帳號不同）', bb.length === 2 && ppl.filter(r => r.人員 === '小乙').length === 2 && bb.some(r => r['批次撿貨時間（分）'] === 40 && r['批次撿貨（件）'] === 3), JSON.stringify(bb));
  const pa = ppl.filter(r => r.人員 === '小甲（臨時）'); ok('人員統計：重新報到的臨時人員合併一列、數量加總', pa.length === 1 && /合併 2 個/.test(pa[0].帳號) && pa[0]['播種（項）'] === 3 && pa[0]['檢查（籃）'] === 2 && pa[0]['批次包裝（單）'] === 3, JSON.stringify(pa));
  const S = (f, rows) => rows.reduce((s, r) => s + (Number(r[f]) || 0), 0); ok('兩張表總數一致', ['播種（件）', '檢查（籃）', '批次包裝（單）', '批次撿貨（件）'].every(f => S(f, ppl) === S(f, d)) && S('播種（件）', ppl) === S('件數', pl), JSON.stringify(['播種（件）', '檢查（籃）', '批次包裝（單）', '批次撿貨（件）'].map(f => [S(f, ppl), S(f, d)])));
  ok('籃子明細有播種開始、完成', bk[0].播種開始 === '2026/12/29 09:02:00' && bk[0].播種完成 === '2026/12/29 09:30:00', JSON.stringify(bk[0])); ok('有說明頁', x.wb.SheetNames.at(-1) === '說明');
  await page.evaluate(() => { const r = __demo.rounds[0]; Object.assign(r, {owners: {}, placed: {}, checked: {}, picked: {}}); __demo.rounds.splice(1); }); const e = await xl(); ok('完全沒紀錄也能下載', e.wb.SheetNames.join() === '人員統計,籃子明細,撿貨明細,說明', e.wb.SheetNames.join());
  ok('沒有程式錯誤', !errs.length, errs.join()); console.log(pass + ' 通過，' + fail + ' 失敗'); await browser.close(); process.exit(fail ? 1 : 0);
})();
