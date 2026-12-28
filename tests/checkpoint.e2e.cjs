// 批次斷點 E2E（v2026-12-08-1）：大批次多人分段做、做到一半記斷點、重疊提醒、全部記完提示完成、刪除留紀錄、匯出
// 執行：cd tests && npm i && node checkpoint.e2e.cjs（playwright 另外裝或用 NODE_PATH 指到有裝的地方；chromium 找不到時設定 PW_CHROME）
const {chromium} = require('playwright');
const fs = require('fs'), path = require('path');
const NM = process.env.LIBS || path.join(__dirname, 'node_modules');
const XLSX = require(path.join(NM, 'xlsx'));
const ROOT = path.join(__dirname, '..');
const MAP = {
  'qrcodejs/1.0.0/qrcode.min.js': 'qrcodejs/qrcode.min.js',
  'xlsx/0.18.5/xlsx.full.min.js': 'xlsx/dist/xlsx.full.min.js',
  'firebase-app-compat.js': 'firebase/firebase-app-compat.js',
  'firebase-auth-compat.js': 'firebase/firebase-auth-compat.js',
  'firebase-firestore-compat.js': 'firebase/firebase-firestore-compat.js',
};
let pass = 0, fail = 0; const errs = [];
const ok = (name, cond, extra = '') => { if(cond){ pass++; console.log('✓', name); } else { fail++; console.log('✗', name, extra); } };

(async () => {
  const browser = await chromium.launch(process.env.PW_CHROME ? {executablePath: process.env.PW_CHROME} : {});
  const ctx = await browser.newContext({viewport: {width: 390, height: 844}, acceptDownloads: true});
  const page = await ctx.newPage();
  await page.route(/^https:\/\/(cdnjs|cdn\.jsdelivr|www\.gstatic)/, r => {
    const u = r.request().url(), k = Object.keys(MAP).find(k => u.endsWith(k));
    if(!k) return r.fulfill({status: 404, body: ''});
    r.fulfill({contentType: 'application/javascript', body: fs.readFileSync(path.join(NM, MAP[k]))});
  });
  await page.route('http://t.local/**', r => r.fulfill({contentType: 'text/html; charset=utf-8', body: fs.readFileSync(path.join(ROOT, new URL(r.request().url()).pathname))}));
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => { if(m.type() === 'error') errs.push('console: ' + m.text()); });
  const dialogs = []; page.on('dialog', d => { dialogs.push(d.message()); d.type() === 'prompt' ? d.dismiss() : d.accept(); });
  await page.goto('http://t.local/seeding.html?demo=1&bonly=1');
  await page.getByText('今天在哪個倉？').waitFor();
  await page.locator('[data-wh="汐止倉"]').click();
  await page.getByText('測試任務 1125').click();
  await page.locator('[data-b="b003"]').waitFor();
  ok('有版本號', /v\d{4}-\d\d-\d\d-\d+/.test(await page.locator('#ver').textContent()));

  // ---- B1（單序 21–30，未開始）：按鈕記第一段 21–25 ----
  await page.locator('[data-b="b003"]').click();
  ok('還沒撿：不能記斷點（v2026-12-28-1）', !(await page.locator('#bCp').count()));
  await page.click('#pStart'); await page.click('#pDone'); await page.click('#plSave'); await page.waitForTimeout(150);
  await page.click('#bCp');
  ok('起點預設＝第一個還沒有紀錄的單（21）', (await page.inputValue('#cpFrom')) === '21');
  await page.fill('#cpTo', '25');
  ok('顯示共 5 單', /共 5 單/.test(await page.locator('#cpInfo').innerText()));
  await page.click('#cpSave'); await page.waitForTimeout(150);
  let card = await page.locator('#app').innerText();
  ok('斷點紀錄：已完成 5 / 10、剩 26–30', /已完成 5 \/ 10 單・剩單序 26–30/.test(card), card.slice(0, 400));
  ok('沒按開始也自動記開始', /開始包裝/.test(card));
  ok('清單 21–25 變淡、25 標斷點', (await page.locator('li.cpd').count()) === 5 && /📍 斷點/.test(await page.locator('[data-bs="25"]').innerText()));

  // ---- 點清單的單序 28：我做到這一單（起點＝自己上一段的下一單 26） ----
  await page.locator('[data-bs="28"]').click();
  await page.click('#rCp');
  ok('點單序：起點 26、終點 28', (await page.inputValue('#cpFrom')) === '26' && (await page.inputValue('#cpTo')) === '28');
  await page.click('#cpSave'); await page.waitForTimeout(150);
  ok('已完成 8 / 10、剩 29–30', /已完成 8 \/ 10 單・剩單序 29–30/.test(await page.locator('#app').innerText()));

  // ---- 重疊：27–30，提醒 27–28 已記過；記完全部 → 問要不要標記完成 ----
  await page.click('#bCp');
  await page.fill('#cpFrom', '27'); await page.fill('#cpTo', '30');
  ok('重疊即時提醒', /已記過單序 27–28/.test(await page.locator('#cpInfo').innerText()));
  dialogs.length = 0;
  await page.click('#cpSave'); await page.waitForTimeout(300);
  ok('儲存前再確認重疊', dialogs.some(d => /已經被記過/.test(d)));
  ok('全部記完：問要不要標記完成', dialogs.some(d => /都有斷點紀錄了，要標記這一批完成嗎/.test(d)));
  card = await page.locator('#app').innerText();
  ok('B1 已完成', /✓ 測試員 .* 完成/.test(card));
  ok('完成後不再顯示「記錄斷點」與刪除', !(await page.locator('#bCp').count()) && !(await page.locator('[data-cpdel]').count()));

  // ---- A2（處理中）：記一段再刪除，留刪除紀錄 ----
  await page.click('#backBtn');
  await page.locator('[data-b="b002"]').waitFor();
  ok('批次卡顯示 B1 已完成', /完成/.test(await page.locator('[data-b="b003"]').innerText()));
  await page.locator('[data-b="b002"]').click();
  await page.click('#pDone'); await page.click('#plSave'); await page.waitForTimeout(150);
  await page.click('#bCp'); await page.fill('#cpTo', '16'); await page.click('#cpSave'); await page.waitForTimeout(150);
  await page.click('#backBtn');
  ok('批次卡顯示進度與最後斷點', /已完成 4\/8 單・剩單序 17–20/.test(await page.locator('[data-b="b002"]').innerText()) && /最後斷點：測試員 做到 16/.test(await page.locator('[data-b="b002"]').innerText()));
  await page.locator('[data-b="b002"]').click();
  await page.locator('[data-cpdel]').click(); await page.waitForTimeout(150);
  card = await page.locator('#app').innerText();
  ok('刪除後留紀錄（已刪除 測試員）、進度消失', /已刪除 測試員/.test(card) && !/已完成 4 \/ 8/.test(card), card.slice(0, 500));
  ok('刪除的斷點畫刪除線', (await page.locator('.cpl.del').count()) === 1);

  // ---- 單序清單點一單：也能回報問題 ----
  await page.locator('[data-bs="18"]').click();
  ok('點單序可以選回報問題', await page.locator('#rIss').isVisible());
  await page.click('#rIss');
  ok('回報問題畫面', await page.locator('#isave').isVisible());
  await page.click('#mClose');

  // ---- 匯出 ----
  await page.click('#backBtn');
  await page.click('#taskMore');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#staffXls')]);
  const f = path.join(require('os').tmpdir(), 'seed_cp.xlsx'); await dl.saveAs(f);
  const wb = XLSX.readFile(f);
  ok('人員統計多「批次斷點」分頁', wb.SheetNames.includes('批次斷點'), wb.SheetNames.join());
  const cp = XLSX.utils.sheet_to_json(wb.Sheets['批次斷點'], {header: 1});
  ok('批次斷點 4 筆（B1 三段＋A2 一段已刪除）', cp.length - 1 === 4 && cp.filter(r => /已刪除/.test(r[7] || '')).length === 1, JSON.stringify(cp));
  const ppl = XLSX.utils.sheet_to_json(wb.Sheets['人員統計'], {header: 1}), h = ppl[0], me = ppl.find(r => r[0] === '測試員');
  ok('人員統計：測試員批次斷點 3 筆 12 單（重疊照實算）', me && me[h.indexOf('批次斷點（筆）')] === 3 && me[h.indexOf('批次斷點（單）')] === 12, JSON.stringify([h, me]));
  const bs = XLSX.utils.sheet_to_json(wb.Sheets['批次'], {header: 1});
  ok('批次分頁有「斷點進度」欄', bs[0].includes('斷點進度'));

  ok('頁面沒有錯誤', !errs.length, errs.join('\n'));
  await browser.close();
  console.log(`\n${pass} 通過，${fail} 失敗`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
