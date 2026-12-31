// 裝箱 E2E（v2026-12-31-2）：設定核對、批次指示、換箱分隔線、到齊才能封、數包數、封箱後取消、兩人同時封、任務不提早結束、臨時人員、Excel
// 執行：cd tests && node box.e2e.cjs（同 split.e2e.cjs）
const {chromium} = require('playwright'), fs = require('fs'), path = require('path'), os = require('os');
const NM = process.env.LIBS || path.join(__dirname, 'node_modules'), ROOT = path.join(__dirname, '..'), XLSX = require(path.join(NM, 'xlsx'));
const MAP = {'qrcodejs/1.0.0/qrcode.min.js': 'qrcodejs/qrcode.min.js', 'xlsx/0.18.5/xlsx.full.min.js': 'xlsx/dist/xlsx.full.min.js', 'firebase-app-compat.js': 'firebase/firebase-app-compat.js', 'firebase-auth-compat.js': 'firebase/firebase-auth-compat.js', 'firebase-firestore-compat.js': 'firebase/firebase-firestore-compat.js'};
let pass = 0, fail = 0; const errs = [], SHOT = process.env.SHOT;
const ok = (n, c, x = '') => { if(c){ pass++; console.log('✓', n); } else { fail++; console.log('✗', n, x); } };
(async () => {
  const browser = await chromium.launch(process.env.PW_CHROME ? {executablePath: process.env.PW_CHROME} : {}), ctx = await browser.newContext({viewport: {width: 390, height: 844}, acceptDownloads: true, timezoneId: 'Asia/Taipei'}), p = await ctx.newPage(); p.setDefaultTimeout(8000);
  await p.route(/^https:\/\/(cdnjs|cdn\.jsdelivr|www\.gstatic)/, r => { const u = r.request().url(), k = Object.keys(MAP).find(k => u.endsWith(k)); if(!k) return r.fulfill({status: 404, body: ''}); r.fulfill({contentType: 'application/javascript', body: fs.readFileSync(path.join(NM, MAP[k]))}); });
  await p.route('http://t.local/**', r => r.fulfill({contentType: 'text/html; charset=utf-8', body: fs.readFileSync(path.join(ROOT, new URL(r.request().url()).pathname))}));
  p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  const tx = s => p.locator(s).first().innerText(), n = s => p.locator(s).count(), W = () => p.waitForTimeout(150), shot = x => SHOT ? p.screenshot({path: path.join(SHOT, x + '.png'), fullPage: true}) : null;
  const ev = f => p.evaluate(f).then(W);
  try{
    await p.goto('http://t.local/seeding.html?demo=1'); await p.locator('[data-wh="汐止倉"]').click(); await p.getByText('測試任務 1125').click(); await p.locator('[data-tt="batch"]').click();
    ok('沒開設定：完全沒有裝箱的東西', !(await n('[data-tt="box"]')) && !/箱/.test(await tx('[data-b="b001"]')));
    await p.click('[data-b="b001"]'); ok('批次頁也沒有', !(await n('#boxGuide')) && !(await n('.bxd'))); await p.click('#backBtn');
    // 設定
    await p.click('#taskMore'); await p.click('#boxSet'); ok('預設 25、起始單序 1', await p.inputValue('#bxSize') === '25' && await p.inputValue('#bxBase') === '1');
    ok('列出要對的標籤', /單序 1 → 應該印「第 1 箱」[\s\S]*單序 103 → 應該印「第 5 箱」/.test(await tx('#bxChk')), await tx('#bxChk')); ok('沒打勾不能開', await p.locator('#bxSave').isDisabled());
    await p.fill('#bxBase', '5'); await p.check('#bxOk'); ok('起始單序比最小單序大：擋下', await p.locator('#bxSave').isDisabled() && /最小的單序是 1/.test(await tx('#bxChk')));
    await p.fill('#bxBase', '1'); ok('改數字後要重新打勾', !(await p.isChecked('#bxOk'))); await p.check('#bxOk'); await shot('set'); await p.click('#bxSave'); await W();
    ok('開啟後切到裝箱分頁、5 箱', /裝箱（5 箱）/.test(await tx('[data-tt="box"]')) && /已封箱 0 \/ 5 箱/.test(await tx('#app')), await tx('#app')); await shot('tab');
    ok('第 1 箱混三批、只有 A1 包好', /✓ 批次 A1 12 包/.test(await tx('[data-bx="1"]')) && /⏳ 批次 A2 0\/8 包/.test(await tx('[data-bx="1"]')) && /批次 B1 0\/5/.test(await tx('[data-bx="1"]')), await tx('[data-bx="1"]'));
    await p.fill('#bxq', '27'); ok('用單序查箱號', /單序 27 在第 2 箱/.test(await tx('#bxList'))); await ev(() => __demo.emit()); ok('別人更新畫面，搜尋字和游標還在', await p.inputValue('#bxq') === '27' && await p.evaluate(() => document.activeElement.id === 'bxq')); await p.fill('#bxq', '');
    await p.click('[data-bx="1"]'); ok('還沒到齊不能封、列出缺哪些', !(await n('#bxSeal')) && /還沒包好：單序 13–25/.test(await tx('#sheet')), await tx('#sheet')); await p.click('#mClose');
    // 批次頁
    await p.click('[data-tt="batch"]'); ok('批次卡寫第幾箱', /第 1–2 箱/.test(await tx('[data-b="b003"]'))); await p.click('[data-b="b003"]');
    const g = await tx('#boxGuide'); ok('B1：拆成兩箱、都先放待合箱區、寫還有誰', /第 1 箱[\s\S]*單序 21–25・5 包[\s\S]*待合箱區[\s\S]*A1 12 包（包好了）、批次 A2 8 包[\s\S]*第 2 箱[\s\S]*單序 26–30・5 包[\s\S]*散單第 1 波 20 包/.test(g), g);
    ok('清單有兩條換箱線，第 2 條在 26 前面', await n('.bxd') === 2 && await p.evaluate(() => document.querySelectorAll('.bxd')[1].nextElementSibling.dataset.bs === '26')); await shot('batch');
    await p.locator('.bxd').first().click(); ok('點分隔線沒有反應', await p.locator('#modal').isHidden()); await p.click('#backBtn');
    // 斷點就算包好、取消不算、問題擋住
    await ev(() => { const R = __demo.rounds, f = id => R.find(r => r.id === id), v = {by: 'x@t', byName: '小美', at: Date.now()}; f('b002').picked = {done: v, start: v}; f('b002').checked = {done: v}; f('b003').picked = {done: v, start: v}; f('b003').placed = {start: v, cp_1_a: {from: 21, to: 25, n: 5, ...v}}; f('b002').issues = {15: {type: 'short', note: '', ...v}}; __demo.emit(); });
    await p.click('[data-tt="box"]'); ok('有問題沒處理：不能封', /包好 24\/25/.test(await tx('[data-bx="1"]')), await tx('[data-bx="1"]'));
    await ev(() => { const b = __demo.rounds.find(r => r.id === 'b002'); b.issues = {15: {type: 'cancel', by: 'x@t', at: 1}}; __demo.emit(); });
    ok('取消 1 單：應有 24 包、可以封；斷點也算包好', /第 1 箱・24 包/.test(await tx('[data-bx="1"]')) && /可以封箱/.test(await tx('[data-bx="1"]')) && /不要放：單序 15/.test(await tx('[data-bx="1"]')), await tx('[data-bx="1"]')); await shot('ready');
    // 封箱
    await p.click('[data-bx="1"]'); await p.fill('#bxN', '23'); ok('數到 23：不能封、說少 1 包', await p.locator('#bxSeal').isDisabled() && /少 1 包/.test(await tx('#bxMsg'))); await p.fill('#bxN', '25'); ok('數到 25：不能封、說多 1 包', await p.locator('#bxSeal').isDisabled() && /多 1 包/.test(await tx('#bxMsg'))); await shot('seal');
    await p.fill('#bxN', '24'); await ev(() => { __demo.rounds.find(r => r.id === 'b002').issues[16] = {type: 'cancel', by: 'x@t', at: 2}; __demo.emit(); }); await p.click('#bxSeal'); await W();
    ok('數的時候又有人取消：不封，重新顯示 23 包', /要裝 23 包/.test(await tx('#sheet')) && !(await p.evaluate(() => (__demo.task.boxSeal || {})[1])), await tx('#sheet'));
    await p.fill('#bxN', '23'); await p.click('#bxSeal'); await W(); ok('封箱紀錄', await p.evaluate(() => { const s = __demo.task.boxSeal[1]; return s.n === 23 && s.byName === '測試員' && String(s.skip) === '15,16'; })); ok('已封 1 箱', /已封箱 1 \/ 5 箱/.test(await tx('#app')));
    // 封箱後取消／恢復
    await ev(() => { const b = __demo.rounds.find(r => r.id === 'b002'); b.issues[17] = {type: 'cancel', by: 'x@t', at: 3}; delete b.issues[15]; __demo.emit(); });
    ok('封箱後變動：說拿出哪單、補哪單', /要拿出來：單序 17；要補進去：單序 15/.test(await tx('[data-bx="1"]')) && /⚠️/.test(await tx('[data-tt="box"]')), await tx('[data-bx="1"]')); await shot('alert');
    await p.click('[data-bx="1"]'); await p.click('#bxOpen'); await W(); ok('拆箱後可以重封', /可以封箱/.test(await tx('[data-bx="1"]')));
    await p.click('[data-bx="1"]'); await p.fill('#bxN', '23'); await ev(() => { __demo.task.boxSeal = {1: {by: 'z@t', byName: '小張', at: 99, n: 23, skip: [16, 17], size: 25, base: 1}}; }); await p.evaluate(() => document.querySelector('#bxSeal').click()); await W();
    ok('兩人同時封：保留先封的人', await p.evaluate(() => __demo.task.boxSeal[1].byName === '小張') && /小張 已經先封/.test(await p.locator('#toast').innerText())); await ev(() => __demo.emit());
    await p.click('#taskMore'); await p.click('#boxSet'); ok('有封好的箱子：設定鎖住', await p.locator('#bxSize').isDisabled() && !(await n('#bxSave'))); await p.click('#mClose');
    // 散單
    await p.click('[data-tt="loose"]'); ok('波次卡寫第幾箱', /第 2–4 箱/.test(await tx('[data-r="001"]'))); 
    await p.locator('[data-r="001"]').first().click(); await p.click('[data-m="check"]'); await p.locator('.cell[data-slot]').nth(20).click(); const sb = await tx('#slotBox'), slot = await tx('.big'); ok('檢查籃子寫放第幾箱', parseInt(slot) + 30 <= 50 ? /第 2 箱/.test(sb) : /第 3 箱/.test(sb), slot + sb); await shot('slot');
    await p.click('#backBtn'); await p.click('#backBtn');
    // 全部包好、最後一箱、任務不提早結束
    await ev(() => { const v = {by: 'x@t', byName: '小美', at: Date.now()}; __demo.rounds.forEach(r => { r.checked = r.checked || {}; if(r.kind === 'batch') r.checked.done = v; else r.orders.forEach(o => o.items.forEach(it => { r.checked[o.slot + '_' + it.k] = v; r.placed[o.slot + '_' + it.k] = v; })); }); __demo.emit(); });
    ok('都包好但沒封完：提醒、不算完成', /還有 3 箱沒封/.test(await tx('#boxRemind')) && !(await p.evaluate(() => __demo.task.doneDay)));
    await p.click('[data-tt="box"]'); ok('最後一箱：先確認再封、列出不在任務的單序', /先確認再封/.test(await tx('[data-bx="5"]')) && /104–125 不在這個任務/.test(await tx('[data-bx="5"]')), await tx('[data-bx="5"]'));
    await p.click('[data-bx="5"]'); await p.fill('#bxN', '4'); ok('多 1 包：說明要是哪些單序的', /多 1 包，要是單序 104–125/.test(await tx('#bxMsg'))); await p.click('#mClose');
    for(const b of [2, 3, 4]){ await p.click(`[data-bx="${b}"]`); await p.fill('#bxN', '25'); await p.click('#bxSeal'); await W(); }
    ok('封完：任務記完成', !!(await p.evaluate(() => __demo.task.doneDay)) && !(await n('#boxRemind')));
    await p.click('#taskMore'); const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#staffXls')]), f = path.join(os.tmpdir(), `box_${process.pid}.xlsx`); await dl.saveAs(f); const X = XLSX.utils.sheet_to_json(XLSX.readFile(f).Sheets['裝箱'], {header: 1});
    ok('Excel 裝箱分頁', X.length === 6 && X[1][6] === '小張' && X[2][4] === 25 && X[2][8] === '批次 B1 5 包、散單第 1 波 20 包', JSON.stringify(X.slice(0, 3))); await p.click('#mClose');
    // 帶路、臨時人員
    ok('帶路多一項裝箱', await p.evaluate(() => GUIDES.filter(gdFor).some(g => g.id === 'box')));
    await ev(() => { me = {...me, guest: true, admin: false, email: 'guest:g1', name: 'PT', guestTask: 'demo'}; __demo.emit(); }); await p.click('[data-bx="5"]'); ok('臨時人員看得到、不能封', /請同仁來封箱/.test(await tx('#sheet')) && !(await n('#bxSeal'))); await p.click('#mClose');
    // 分輪：起始單序不預填
    await ev(() => { me = {...me, guest: false, admin: true, email: 'me@test'}; __demo.task.boxing = null; __demo.task.boxSeal = null; __demo.task.round = 2; __demo.emit(); }); ok('關閉後回到原本畫面', !(await n('[data-tt="box"]')) && await n('[data-r]') > 0);
    await p.click('#taskMore'); await p.click('#boxSet'); ok('第 2 輪：起始單序要自己填', await p.inputValue('#bxBase') === '' && /請填第 1 箱/.test(await tx('#bxChk')));
  }catch(e){ ok('執行到底', false, e.message.slice(0, 700)); await shot('error'); }
  ok('沒有程式錯誤', !errs.length, errs.join()); console.log(pass + ' 通過，' + fail + ' 失敗'); await browser.close(); process.exit(fail ? 1 : 0);
})();
