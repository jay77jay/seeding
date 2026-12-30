// 播種頁示範模式 E2E（Playwright 自動操作手機畫面）
// 執行：cd tests && npm i && node e2e.cjs
// CDN 被擋時把 firebase、xlsx、qrcodejs 換成 tests/node_modules 裡的檔案；頁面也直接從 repo 讀，不用開伺服器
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

async function newPage(browser, qs){
  const ctx = await browser.newContext({viewport: {width: 390, height: 844}, acceptDownloads: true});
  const page = await ctx.newPage();
  await page.route(/^https:\/\/(cdnjs|cdn\.jsdelivr|www\.gstatic)/, r => {
    const u = r.request().url(), k = Object.keys(MAP).find(k => u.endsWith(k));
    if(!k) return r.fulfill({status: 404, body: ''});
    r.fulfill({contentType: 'application/javascript', body: fs.readFileSync(path.join(NM, MAP[k]))});
  });
  await page.route('http://t.local/**', r => {
    const p = new URL(r.request().url()).pathname;
    r.fulfill({contentType: 'text/html; charset=utf-8', body: fs.readFileSync(path.join(ROOT, p))});
  });
  page.on('pageerror', e => errs.push(`[${qs}] pageerror: ${e.message}`));
  page.on('console', m => { if(m.type() === 'error') errs.push(`[${qs}] console: ${m.text()}`); });
  page.on('dialog', d => d.type() === 'prompt' ? d.dismiss() : d.accept());
  await page.goto('http://t.local/seeding.html' + qs);
  return page;
}
const toastText = page => page.locator('#toast').textContent();
const noHScroll = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);

(async () => {
  const browser = await chromium.launch();
  // ===== 1. 一般正職流程 =====
  let page = await newPage(browser, '?demo=1');
  await page.getByText('今天在哪個倉？').waitFor();
  ok('登入後要選倉庫（帳號有 2 個倉）', true);
  await page.locator('[data-wh="汐止倉"]').click();
  await page.getByText('測試任務 1125').waitFor();
  ok('任務清單顯示汐止倉任務', true);
  ok('商品位置管理按鈕（管理員）', await page.locator('#locMgr').isVisible());
  ok('沒有大型專案時不顯示分頁', !(await page.locator('[data-lt]').count()));
  ok('任務清單無橫向捲動', await noHScroll(page));

  await page.getByText('測試任務 1125').click();
  await page.getByText('完成').first().waitFor();
  ok('任務頁顯示 2 個波次', (await page.locator('[data-r]').count()) === 2);
  ok('網址加上 ?task=demo', page.url().includes('task=demo'));
  await page.locator('[data-r="001"]').click();

  // 撿貨
  const firstPick = page.locator('[data-pi]').first();
  await firstPick.waitFor();
  const nPick = await page.locator('[data-pi]').count();
  const locs = await page.locator('[data-pi] .loc').allTextContents();
  console.log('   撿貨順序位置：', locs.join(' | '));
  await firstPick.click();
  await page.waitForTimeout(100);
  ok('撿貨打勾後顯示 ✓', (await page.locator('[data-pi]').first().locator('.ck').textContent()) === '✓');
  ok('撿貨進度 1/N', (await page.locator('.sticky .muted').textContent()).includes(`撿貨 1/${nPick}`));
  // 位置不對
  await page.locator('[data-lf]').first().click();
  await page.fill('#fxLoc', 'Z999');
  await page.click('#fxGo');
  await page.waitForTimeout(100);
  ok('位置修正後顯示新位置與「現場修正」', (await page.locator('[data-pi]').filter({hasText: 'Z999'}).count()) === 1 && (await page.getByText('現場修正').count()) >= 1);

  // 播種・商品
  await page.locator('[data-m="item"]').click();
  await page.locator('[data-k]').first().click();
  await page.click('#own');
  await page.waitForTimeout(50);
  ok('我負責', (await page.locator('#own').textContent()) === '取消開始');
  const needCells = page.locator('.cell.need[data-slot]');
  const nNeed = await needCells.count();
  for(let i = 0; i < nNeed; i++){ await page.locator('.cell.need[data-slot]').first().click(); await page.waitForTimeout(20); }
  ok('商品全部放完 → 出現「下一個商品」', await page.locator('#nextItem').isVisible());
  await page.click('#nextItem');
  ok('下一個商品跳到別的商品', (await page.locator('.sticky .big').count()) === 1);
  await page.click('#toList');

  // 播種・籃子
  await page.locator('[data-m="slot"]').click();
  ok('50 籃顯示 A、B 兩面', (await page.locator('.face').count()) === 2);
  await page.locator('.cell[data-slot="2"]').click();
  await page.getByText('2 號籃').waitFor();
  for(const li of await page.locator('.lines li').all()) await li.click();
  await page.waitForTimeout(50);
  ok('籃子內項目全部放好', (await page.locator('.lines li.put').count()) === (await page.locator('.lines li').count()));
  await page.click('#next');
  ok('下一籃 → 3 號籃', (await page.locator('.sticky .big').textContent()).includes('3 號籃'));
  await page.click('#backBtn');

  // 檢查
  await page.locator('[data-m="check"]').click();
  await page.locator('.cell[data-slot="1"]').click();
  for(const li of await page.locator('.lines li').all()){ await li.click(); await page.waitForTimeout(20); }
  await page.waitForTimeout(50);
  ok('核對完成 banner', (await page.getByText('核對完成，可以包裝').count()) === 1);
  await page.click('#issue');
  await page.locator('#itype [data-t="wrong"]').click();
  await page.fill('#inote', '放成白色');
  await page.click('#isave');
  await page.waitForTimeout(50);
  ok('回報問題後顯示「有問題：放錯商品：放成白色」', (await page.locator('.banner.cancel').textContent()).includes('放錯商品：放成白色'));
  // 處理問題三選一（v2026-12-03-5）：保留／例外放行一定要寫說明
  await page.click('#solve');
  await page.locator('[data-oc="hold"]').click();
  await page.click('#ssave');
  await page.waitForTimeout(50);
  ok('保留沒寫說明不能存', await page.locator('#modal').isVisible());
  await page.fill('#snote', '訂單取消，包裹不拆');
  await page.click('#ssave');
  await page.waitForTimeout(50);
  ok('保留不出貨 banner', (await page.locator('.banner.hold').count()) === 1);
  await page.click('#reship');
  await page.waitForTimeout(50);
  ok('改成照常出貨後回到核對完成', (await page.getByText('核對完成，可以包裝').count()) === 1 && (await page.locator('#issue').count()) === 1);
  await page.click('#issue');
  await page.click('#isave');
  await page.waitForTimeout(50);
  await page.click('#solve');
  await page.locator('[data-oc="pass"]').click();
  await page.fill('#snote', '客戶同意先寄');
  await page.click('#ssave');
  await page.waitForTimeout(50);
  ok('例外放行 banner', (await page.getByText('例外放行，可以包裝').count()) === 1);
  await page.click('#reship');
  await page.waitForTimeout(50);
  ok('問題已處理', (await page.locator('#issue').count()) === 1);
  // 找籃子
  await page.locator('#findBtn').click();
  await page.fill('#fq', '測試40');
  await page.waitForTimeout(50);
  const hits = await page.locator('#sheet [data-h]').count();
  ok('找籃子：輸入姓名找到 1 籃', hits === 1, `hits=${hits}`);
  ok('找籃子：輸入後游標仍在輸入框', await page.evaluate(() => document.activeElement.id === 'fq'));
  await page.locator('#sheet [data-h]').first().click();
  ok('點候選籃 → 進入檢查該籃', (await page.locator('.sticky .big').textContent()).includes('10 號籃'));

  // 異動：取消、優先、清除
  await page.click('#flagBtn');
  await page.fill('#q', '測試45');
  await page.waitForTimeout(50);
  await page.locator('#hits [data-t="cancel"]').first().click();
  await page.waitForTimeout(150);
  ok('取消標記', (await page.locator('#hits .pill.warn').count()) === 1);
  await page.locator('#hits [data-t="priority"]').first().click();
  await page.waitForTimeout(150);
  ok('改成優先', (await page.locator('#hits .pill.pri').count()) === 1);
  await page.locator('#hits [data-t="cancel"]').first().click();
  await page.waitForTimeout(150);
  await page.click('#mClose');
  await page.click('#backBtn');
  await page.locator('[data-m="slot"]').click();
  ok('籃子圖顯示 15 號籃取消', (await page.locator('.cell').nth(14).getAttribute('class')).includes('cancel'));
  await page.locator('[data-m="pick"]').click();
  ok('撿貨清單出現「扣取消」', (await page.getByText(/扣.*取消/).count()) >= 1);

  // ⋯ 選單：人員統計、臨時人員 QR
  await page.click('#backBtn');
  await page.click('#taskMore');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#staffXls')]);
  const p1 = path.join(require('os').tmpdir(), 'seed_staff.xlsx'); await dl.saveAs(p1);
  const wb = XLSX.readFile(p1);
  ok('人員統計 Excel 分頁', wb.SheetNames.join() === '人員統計,批次,每人每日,播種明細,籃子明細,撿貨明細,說明', wb.SheetNames.join());
  const ppl = XLSX.utils.sheet_to_json(wb.Sheets['人員統計'], {header: 1});
  console.log('   人員統計：', JSON.stringify(ppl.slice(0, 3)));
  ok('人員統計有測試員且檢查 ≥1 籃', ppl.some(r => r[0] === '測試員' && r[5] >= 1));
  await page.click('#guestQr');
  await page.click('#qrNew');
  await page.locator('#qrBox canvas, #qrBox img').first().waitFor({timeout: 3000}).catch(() => {});
  ok('產生臨時人員 QR Code', (await page.locator('#qrBox canvas, #qrBox img').count()) >= 1);
  await page.click('#qrStop');
  await page.waitForTimeout(100);
  ok('停用 QR Code 後顯示「已停用」', (await page.getByText('目前 QR Code 已停用').count()) === 1);
  await page.click('#qrClose');

  // 全部完成：把 2 波的 placed/checked 都填滿（直接改示範資料）
  await page.evaluate(() => { const {rounds, emit} = window.__demo; rounds.forEach(r => { r.flags = {}; r.issues = {}; if(r.kind === 'batch'){ r.checked = {done: {by: 'me@test', byName: '測試員', at: Date.now()}}; return; } r.orders.forEach(o => o.items.forEach(it => { const v = {by: 'me@test', byName: '測試員', at: Date.now()}; r.placed[`${o.slot}_${it.k}`] = v; r.checked[`${o.slot}_${it.k}`] = v; })); }); emit(); });
  await page.waitForTimeout(100);
  ok('全部檢查完 → 顯示完成 banner', (await page.getByText('這個任務全部檢查完成').count()) === 1);
  ok('全部檢查完 → 寫入 doneDay', await page.evaluate(() => !!window.__demo.task.doneDay));
  await page.click('#backBtn');
  ok('清單顯示「✓ 已完成」', (await page.getByText('✓ 已完成').count()) === 1);

  // 商品位置管理：上傳 SG 檔
  await page.click('#locMgr');
  await page.getByText('汐止倉商品位置表').waitFor();
  const sg = [['客戶', '庫存SKU', '品名', '倉庫', '貨架'], ['示範客戶', 'SKU-0', '海報', '汐止倉', 'A111'], ['示範客戶', 'SKU-1', 'T', '汐止倉', ''], ['新客戶', 'X1', 'x', '汐止倉', 'B222'], ['新客戶', 'X1', 'x', '汐止倉', 'B223'], ['東門客', 'Y1', 'y', '東門倉', 'C1'], ['某客', 'Z1', 'z', '台中倉', 'D1']];
  const wb2 = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb2, XLSX.utils.aoa_to_sheet(sg), 'S'); const p2 = path.join(require('os').tmpdir(), 'seed_sg.xlsx'); XLSX.writeFile(wb2, p2);
  let confirmMsg = '';
  page.removeAllListeners('dialog'); page.on('dialog', d => { confirmMsg += d.message() + '\n'; d.accept(); });
  await page.setInputFiles('#locFile', p2);
  await page.waitForTimeout(800);
  console.log('   上傳確認視窗：', confirmMsg.replace(/\n/g, ' / '));
  const tt = await toastText(page); console.log('   上傳後 toast：', tt, '／ locMsg：', JSON.stringify(await page.locator('#locMsg').textContent())); ok('上傳位置檔成功（toast）', tt.includes('位置表已更新')); ok('上傳結果訊息仍留在畫面上', (await page.locator('#locMsg').textContent()).includes('已上傳'));
  ok('位置表列出新客戶', (await page.locator('table.lt').first().getByText('新客戶').count()) === 1);
  ok('同 SKU 兩個貨架合併', await page.evaluate(() => S.loc.base.get('X1') === 'B222、B223'));
  ok('示範客戶整份換新（SKU-2 被移除）', await page.evaluate(() => !S.loc.base.has('SKU-2')));
  ok('現場修正清單 1 筆', (await page.locator('[data-fx]').count()) === 1);
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('#fxXls')]);
  ok('下載位置修正 Excel', !!dl2);   // 無頭瀏覽器的 suggestedFilename 對 blob 下載會是 download，不檢查檔名
  await page.locator('[data-fx]').first().click();
  await page.waitForTimeout(100);
  ok('勾選已在 SG 修正 → 結案', (await page.getByText('目前沒有待處理的修正').count()) === 1);
  ok('位置頁無橫向捲動', await noHScroll(page));
  await page.close();

  // ===== 2. 大型專案 =====
  page = await newPage(browser, '?demo=1&big=1');
  await page.locator('[data-wh="汐止倉"]').click();
  await page.locator('[data-lt="big"]').click();
  await page.getByText('好玩國際 12 月專案').click();
  await page.locator('#tq').waitFor();
  const nowTxt = await page.locator('.big-now').textContent();
  ok('大型專案：進行中第 6–7 波', nowTxt.includes('6–7'), nowTxt);
  ok('開始下一波：第 8 波', (await page.locator('#nextWave').textContent()).includes('第 8 波'));
  ok('進行中與接下來 = 5 波', (await page.locator('details.grp').first().locator('summary').textContent()).includes('5 波'));
  ok('已完成 5 波（折疊）', (await page.locator('details.grp').last().locator('summary').textContent()).includes('已完成（5 波）'));
  await page.fill('#tq', '12波');
  ok('搜尋「12波」', (await page.locator('#hits [data-r]').count()) === 1);
  await page.fill('#tq', '測試123');
  ok('搜尋收件人', (await page.locator('#hits [data-hr]').count()) >= 1);
  await page.locator('#hits [data-hr]').first().click();
  ok('點搜尋結果進入籃子', (await page.locator('.sticky .big').textContent()).includes('號籃'));
  await page.click('#backBtn'); await page.click('#backBtn');
  ok('返回後搜尋字保留', (await page.locator('#tq').inputValue()) === '測試123');
  await page.click('#nextWave');
  ok('開始下一波 → 第 8 波', (await page.locator('#title').textContent()) === '第 8 波');
  await page.close();

  // ===== 3. 臨時人員 =====
  page = await newPage(browser, '?demo=1&join=DEMO');
  await page.locator('#gName').waitFor();
  await page.fill('#gName', '阿明');
  await page.click('#gGo');
  await page.getByText('臨時人員：阿明').waitFor({timeout: 3000}).catch(() => {});
  ok('臨時人員報到後進入任務', (await page.getByText('臨時人員：阿明').count()) === 1);
  ok('臨時人員看不到 ⋯ 選單', (await page.locator('#taskMore').count()) === 0);
  ok('臨時人員看不到「異動」', await page.locator('#flagBtn').isHidden());
  ok('臨時人員任務頁沒有返回鈕', await page.locator('#backBtn').isHidden());
  await page.locator('[data-r="001"]').click();
  await page.locator('[data-pi]').first().click();
  await page.waitForTimeout(50);
  ok('臨時人員可以撿貨打勾', await page.evaluate(() => Object.values(window.__demo.rounds[0].picked).some(v => v.byName === '阿明（臨時）')));
  ok('臨時人員回任務頁', await page.click('#backBtn').then(() => page.locator('#backBtn').isHidden()));
  await page.close();

  // ===== 4. 停用碼 =====
  page = await newPage(browser, '?demo=1&join=NOPE');
  await page.fill('#gName', '小華'); await page.click('#gGo');
  await page.waitForTimeout(200);
  ok('無效邀請碼顯示「已經停用」', (await page.locator('#gMsg').textContent()).includes('停用'));
  await page.close();

  // ===== 5. 混物流的波（order-batcher 沒勾「依物流分段」）=====
  page = await newPage(browser, '?demo=1&mix=1');
  await page.locator('[data-wh="汐止倉"]').click();
  await page.getByText('測試任務 1125').click();
  ok('波次卡顯示「混物流（7-11、宅配）」', (await page.locator('[data-r="001"]').innerText()).includes('混物流（7-11、宅配）'));
  ok('單一物流的波照舊顯示「全家」', (await page.locator('[data-r="002"]').innerText()).includes('全家'));
  await page.locator('[data-r="001"]').click();
  await page.locator('[data-m="slot"]').click();
  ok('籃子圖每格標物流', (await page.locator('.cell .shp').count()) === 50);
  ok('1 號籃標 7-11、2 號籃標宅配', (await page.locator('.cell').nth(0).locator('.shp').textContent()) === '7-11' && (await page.locator('.cell').nth(1).locator('.shp').textContent()) === '宅配');
  await page.locator('.cell[data-slot="2"]').click();
  ok('播種籃子頁顯示該籃物流', (await page.locator('.sticky .shipbig').textContent()) === '宅配');
  await page.click('#backBtn');
  await page.locator('[data-m="check"]').click();
  ok('檢查籃子圖也標物流', (await page.locator('.cell .shp').count()) === 50);
  await page.locator('.cell[data-slot="4"]').click();
  ok('檢查頁顯示該籃物流（4 號籃＝7-11）', (await page.locator('.who .shipbig').textContent()) === '7-11');
  await page.close();
  page = await newPage(browser, '?demo=1');
  await page.locator('[data-wh="汐止倉"]').click();
  await page.getByText('測試任務 1125').click();
  await page.locator('[data-r="001"]').click();
  await page.locator('[data-m="slot"]').click();
  ok('單一物流的波不標每格物流', (await page.locator('.cell .shp').count()) === 0);
  await page.close();

  await browser.close();
  console.log('\n頁面錯誤：', errs.length ? '\n' + errs.join('\n') : '無');
  console.log(`\n${pass} 通過，${fail} 失敗`);
  process.exit(fail || errs.length ? 1 : 0);
})().catch(e => { console.error('腳本中斷：', e.message); console.log(`\n${pass} 通過，${fail} 失敗`); console.log(errs.join('\n')); process.exit(2); });
