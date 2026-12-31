// v2026-12-31-7 畇成「物品基本資料」上傳成商品位置表。執行：cd tests && node loc-yc.e2e.cjs [真實檔案路徑]（示範模式、假資料）
const {chromium} = require('playwright');
const fs = require('fs'), path = require('path'), os = require('os');
const NM = process.env.LIBS || path.join(__dirname, 'node_modules'), ROOT = path.join(__dirname, '..'), XLSX = require(path.join(NM, 'xlsx'));
const MAP = {'qrcodejs/1.0.0/qrcode.min.js': 'qrcodejs/qrcode.min.js', 'xlsx/0.18.5/xlsx.full.min.js': 'xlsx/dist/xlsx.full.min.js',
  'firebase-app-compat.js': 'firebase/firebase-app-compat.js', 'firebase-auth-compat.js': 'firebase/firebase-auth-compat.js', 'firebase-firestore-compat.js': 'firebase/firebase-firestore-compat.js'};
let pass = 0, fail = 0; const errs = [];
const ok = (name, cond, extra = '') => { if(cond){ pass++; console.log('✓', name); } else { fail++; console.log('✗', name, extra); } };
const HD = ['編號', '商品名稱', '簡稱', '規格', '位置', '備註', '建立日期'];
const mk = (n, aoa, ext = 'xlsx') => { const wb = XLSX.utils.book_new(), p = path.join(os.tmpdir(), `seed_yc_${n}.${ext}`); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Sheet1'); XLSX.writeFile(wb, p); return p; };
(async () => {
  const browser = await chromium.launch(), ctx = await browser.newContext({viewport: {width: 390, height: 844}}), page = await ctx.newPage();
  await page.route(/^https:\/\/(cdnjs|cdn\.jsdelivr|www\.gstatic)/, r => { const u = r.request().url(), k = Object.keys(MAP).find(k => u.endsWith(k));
    if(!k) return r.fulfill({status: 404, body: ''}); r.fulfill({contentType: 'application/javascript', body: fs.readFileSync(path.join(NM, MAP[k]))}); });
  await page.route('http://t.local/**', r => r.fulfill({contentType: 'text/html; charset=utf-8', body: fs.readFileSync(path.join(ROOT, new URL(r.request().url()).pathname))}));
  let dlg = ''; page.on('pageerror', e => errs.push(e.message)); page.on('dialog', d => { dlg += d.message(); d.accept(); });
  await page.goto('http://t.local/seeding.html?demo=1'); await page.locator('[data-wh="汐止倉"]').click(); await page.click('#locMgr'); await page.getByText('汐止倉商品位置表').waitFor();
  const up = async f => { dlg = ''; await page.setInputFiles('#locFile', f); await page.locator('#lcSel').waitFor(); };
  const done = async () => { await page.waitForFunction(() => /已上傳|失敗/.test(S.locMsg)); return page.evaluate(() => S.locMsg); };
  const f1 = mk('a', [HD, ['T01', '書甲', '', '', '報123', '', ''], ['T01-1', '書甲贈品', '', '', '', '', ''], ['T02', '書乙', '', '', '報21', '', '']]);
  await up(f1);
  ok('編號都對不到 → 不預選客戶、不能按下一步', await page.evaluate(() => $('#lcSel').value === '' && $('#lcGo').disabled));
  ok('清單有 ERP 客戶', await page.locator('#lcSel option', {hasText: '辣太后'}).count() === 1);
  await page.click('#lcNo'); ok('取消 → 沒有寫入、訊息清掉', await page.evaluate(() => S.locMsg === '' && $('#modal').hidden && __demo.locDocs.size === 1));
  await up(f1); await page.selectOption('#lcSel', 'c:示範客戶');
  ok('選到編號完全對不到的舊客戶 → 紅字提醒', (await page.locator('#lcNote').innerText()).includes('可能選錯客戶'));
  await page.selectOption('#lcSel', '#other'); ok('自己輸入：沒填不能下一步', await page.locator('#lcGo').isDisabled());
  await page.fill('#lcTxt', '測試書店'); if(process.env.SHOT) await page.screenshot({path: process.env.SHOT}); await page.click('#lcGo'); let m = await done();
  ok('上傳成功、確認視窗有客戶名', m.includes('已上傳 1 個客戶') && dlg.includes('客戶：測試書店') && dlg.includes('2 個有位置'), m + dlg);
  const st = await page.evaluate(() => ({a: S.loc.byClient.get('測試書店').get('T01'), n: [...__demo.locDocs.values()].filter(d => d.client === '測試書店'), old: S.loc.base.get('SKU-0')}));
  ok('位置、品名、沒位置的商品都存對', st.a === '報123' && st.n.some(d => (d.names || []).includes('書乙')) && st.n.some(d => (d.noLoc || []).includes('T01-1')), JSON.stringify(st));
  ok('別家客戶不受影響', st.old === 'A142');
  await page.evaluate(() => api.addFix({wh: '汐止倉', sku: 'T02', name: '書乙', oldLoc: '報21', newLoc: '報22', status: 'open', at: 1, by: 'x'}));
  await up(mk('b', [HD, ['T02', '書乙', '', '', '報22', '', '']], 'xls'));
  ok('第二次：對到編號的客戶自動選好，並說明會移除幾個', await page.evaluate(() => $('#lcSel').value === 'c:測試書店' && $('#lcNote').textContent.includes('1 個不在檔案裡')));
  await page.click('#lcGo'); await page.waitForFunction(() => /自動結案/.test(S.locMsg)); m = await page.evaluate(() => S.locMsg);
  ok('.xls 也能傳；現場修正自動結案寫畇成', m.includes('1 筆現場修正畇成已改好'), m);
  ok('舊的整份換新', await page.evaluate(() => !S.loc.base.has('T01') && S.loc.base.get('T02') === '報22'));
  dlg = ''; await page.setInputFiles('#locFile', mk('c', [['訂單編號', '姓名'], ['1', 'x']])); await page.waitForFunction(() => /失敗/.test(S.locMsg));
  ok('不相干的檔案 → 說看不懂', (await page.evaluate(() => S.locMsg)).includes('看不懂這份檔案'));
  const srt = a => page.evaluate(a => sortByLoc(a.map((l, i) => { S.loc.base.set('z' + i, l); return {sku: 'z' + i, name: 'n' + (99 - i)}; })).map(p => p.loc), a);
  const o1 = await srt(['報4', '報212', '報21', '報3', '報123', '報22', '報111', '']);
  ok('報字頭照架→層→格排', o1.join() === '報111,報123,報21,報212,報22,報3,報4,', o1.join());
  const o2 = await srt(['甲店區', '報11', 'C435下', 'A1021', 'C435上', 'A142', '甲店C328', 'B2走道']);
  ok('原本的字母編號與區域排序不變', o2.join() === 'A142,A1021,B2走道,甲店C328,C435上,C435下,報11,甲店區', o2.join());
  if(process.argv[2]){
    await up(process.argv[2]); await page.selectOption('#lcSel', '#other'); await page.fill('#lcTxt', '真檔'); await page.click('#lcGo'); await page.waitForFunction(() => S.loc.byClient.has('真檔'));
    console.log('   真檔：', await page.evaluate(() => { const d = [...__demo.locDocs.values()].filter(x => x.client === '真檔'); return JSON.stringify(d.map(x => ({有位置: (x.skus || []).length, 沒位置: (x.noLoc || []).length}))); }), dlg.replace(/\n/g, ' / '));
  }
  ok('沒有程式錯誤', !errs.length, errs.join()); await browser.close(); console.log(`通過 ${pass}，失敗 ${fail}`); process.exit(fail ? 1 : 0);
})();
