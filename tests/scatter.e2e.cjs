// 剩餘批次改散單播種 E2E（v2026-12-31-3）：可選範圍、同時有人開始就不轉、一單不少、籃號＝箱內順序、贈品／取消／問題帶過去、復原、整面封箱
// 執行：cd tests && node scatter.e2e.cjs（同 split.e2e.cjs）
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
  const all = () => p.evaluate(() => JSON.parse(JSON.stringify(__demo.rounds))), snap = async () => JSON.stringify((await all()).map(({_l, ...r}) => r));
  try{
    await p.goto('http://t.local/seeding.html?demo=1&bonly=1'); await p.locator('[data-wh="汐止倉"]').click(); await p.getByText('測試任務 1125').click(); await p.locator('[data-b="b003"]').waitFor();
    // B1＝單序 21–60 還沒撿；C1＝61–70 撿好了；A1 做完、A2 有人在撿
    await ev(() => { const T = __demo.task, R = __demo.rounds, L = (a, n) => Array.from({length: n}, (_, i) => ({seq: a + i, id: 'T' + (a + i), name: '客' + (a + i), p3: '123'})), v = {by: 'p@t', byName: '小P', at: Date.now()};
      Object.assign(T, {rounds: 0, orders: 0, batches: 4, batchOrders: 70, boxing: {size: 25, base: 1, by: 'me@test', at: 1}});
      const b = R.find(r => r.id === 'b003'), l = L(21, 40); l[0].gift = '提袋×1、貼紙、大×2'; l[1].gift = '沒看過的東西'; l[2].note = '小心'; l[3].prob = '缺電話'; l[4].prob = '缺電話';
      Object.assign(b, {n: 40, seqTo: 60, list: JSON.stringify(l), items: [{name: '貼紙組', sku: 'SKU-6', qty: 1}, {name: '毛巾', sku: 'SKU-5', qty: 2}], pick: [{name: '貼紙組', sku: 'SKU-6', qty: 40}, {name: '毛巾', sku: 'SKU-5', qty: 80}, {name: '提袋（贈品）', sku: 'G1', qty: 1}, {name: '貼紙、大（贈品）', sku: '', qty: 2}], probOk: {25: v},
        issues: {30: {type: 'cancel', src: 'order-batcher', by: 'o@t', at: 5}, 31: {type: 'short', note: '少毛巾', by: 'o@t', byName: '小O', at: 6}}}); delete b._l;
      R.push({...JSON.parse(JSON.stringify(b)), id: 'b004', no: 4, code: 'C1', group: 'C', seqFrom: 61, seqTo: 70, n: 10, list: JSON.stringify(L(61, 10)), items: [{name: '帽子', sku: 'SKU-7', qty: 1}], pick: [{name: '帽子', sku: 'SKU-7', qty: 10}], issues: {}, probOk: {}, picked: {start: v, done: v, place: {text: '3 號棧板', ...v}}}); __demo.emit(); });
    const before = await snap();
    await p.click('[data-tt="batch"]'); await p.click('#scBtn'); await shot('sc1');
    let sh = await tx('#sheet'); ok('只能選還沒做的；做到一半的寫原因', await n('[data-sc]') === 2 && /A2（有人正在撿）/.test(sh) && !/A1（/.test(sh), sh);
    ok('還沒撿的預先勾、撿好的不勾', await p.isChecked('[data-sc="b003"]') && !(await p.isChecked('[data-sc="b004"]')));
    ok('預覽單數、波數、箱號', /1 批、40 單 → 2 波，第 1–3 箱（3 箱）/.test(await tx('#scSum')), await tx('#scSum')); await p.check('[data-sc="b004"]'); ok('加選後重算', /2 批、50 單 → 2 波/.test(await tx('#scSum')));
    // 按下去的瞬間有人開始撿 → 整個不轉
    await p.evaluate(() => { __demo.rounds.find(r => r.id === 'b003').picked = {start: {by: 'z@t', byName: 'Z', at: 1}}; }); await p.click('#scGo'); await W();
    ok('剛好有人開始撿：整個不改、說是哪一批', /批次 B1 有人正在撿，這次沒有改/.test(await p.locator('#toast').innerText()) && (await all()).length === 4, await p.locator('#toast').innerText());
    await ev(() => { delete __demo.rounds.find(r => r.id === 'b003').picked; __demo.emit(); }); ok('資料完全沒變', await snap() === before);
    await p.click('#scBtn'); await p.check('[data-sc="b004"]'); await p.click('#scGo'); await W();
    let R = await all(), w1 = R.find(r => r.id === '001'), w2 = R.find(r => r.id === '002'), at = (r, s) => r.orders.find(o => o.slot === s);
    const seqs = R.filter(r => r.kind !== 'batch').flatMap(r => r.orders.map(o => o.seq)).sort((a, b) => a - b); ok('50 單一單不少、不重複', seqs.length === 50 && new Set(seqs).size === 50 && seqs[0] === 21 && seqs[49] === 70);
    ok('籃號＝在箱子裡的順序：單序 21→21 號、26→26 號、51→第 2 波 1 號', at(w1, 21).seq === 21 && at(w1, 26).seq === 26 && at(w1, 50).seq === 50 && at(w2, 1).seq === 51 && at(w2, 20).seq === 70 && !at(w1, 1));
    ok('商品、贈品（名稱有頓號也對）', JSON.stringify(at(w1, 21).items.map(i => [i.k, i.name, i.qty])) === '[[0,"貼紙組",1],[1,"毛巾",2],[2,"貼紙、大（贈品）",2],[3,"提袋（贈品）",1]]', JSON.stringify(at(w1, 21)));
    ok('認不出來的贈品寫在備註、原備註還在', at(w1, 22).note === '贈品：沒看過的東西' && at(w1, 23).note === '小心');
    ok('取消、問題、資料不齊都帶過來', w1.flags[30].type === 'cancel' && w1.issues[31].note === '少毛巾' && at(w1, 24).prob && w1.probOk[25]);
    ok('原批次清空、任務數字對', R.find(r => r.id === 'b003').n === 0 && await p.evaluate(() => [__demo.task.rounds, __demo.task.orders, __demo.task.batches, __demo.task.batchOrders].join()) === '2,50,2,20');
    ok('畫面：批次剩 2 批、散單 2 波', /散單（2 波）/.test(await tx('[data-tt="loose"]')) && /批次（2 批）/.test(await tx('[data-tt="batch"]')) && /一面一箱/.test(await tx('[data-r="001"]'))); await shot('sc2');
    // 撿貨、籃子圖
    await p.click('[data-r="002"]'); ok('撿好的貨寫放哪裡、不用重撿', /批次 C1（10 單，放在 3 號棧板）/.test(await tx('#scReady')));
    await p.click('#backBtn'); await p.click('[data-r="001"]'); await p.click('[data-m="check"]'); const g = await tx('#app');
    ok('A 面第 1 箱、B 面第 2 箱', /A 面[^\n]*第 1 箱/.test(g) && /B 面[^\n]*第 2 箱/.test(g), g.slice(0, 800)); ok('A 面寫還要加上 A1、A2', /批次 A1 12 包（包好了，到待合箱區拿）、批次 A2 8 包（還沒包好）/.test(g)); await shot('sc3');
    await p.click('#backBtn'); await p.click('[data-tt="loose"]');
    // 做一格就不能復原；沒動過可以
    await ev(() => { __demo.rounds.find(r => r.id === '001').placed['26_0'] = {by: 'p@t', byName: '小P', at: 1}; __demo.emit(); }); await p.click('#taskMore'); await p.click('#scOpen'); ok('有人動過：不能改回批次', !(await n('[data-scun]')) && /第 1 波已經有人動過/.test(await tx('#sheet')), await tx('#sheet')); await shot('sc4'); await p.click('#mClose');
    await ev(() => { delete __demo.rounds.find(r => r.id === '001').placed['26_0']; __demo.emit(); }); await p.click('#taskMore'); await p.click('#scOpen'); await p.click('[data-scun]'); await W();
    const norm = s => JSON.stringify(JSON.parse(s).map(r => Object.fromEntries(Object.entries(r).sort()))); ok('改回批次：跟原來一模一樣', norm(await snap()) === norm(before)); ok('任務數字也回來', await p.evaluate(() => [__demo.task.rounds, __demo.task.orders, __demo.task.batches, __demo.task.batchOrders].join()) === '0,0,4,70');
    // 再轉一次，做完 B 面 → 直接封第 2 箱
    await p.click('#scBtn'); await p.click('#scGo'); await W(); await ev(() => { const r = __demo.rounds.find(x => x.id === '001'), v = {by: 'p@t', byName: '小P', at: Date.now()}; delete r.issues[31]; r.orders.filter(o => o.slot > 25).forEach(o => o.items.forEach(i => { r.placed[o.slot + '_' + i.k] = r.checked[o.slot + '_' + i.k] = v; })); __demo.emit(); });
    await p.click('[data-r="001"]'); await p.click('[data-m="check"]'); const bf = p.locator('.banner[data-bx="2"]'); ok('B 面做完：24 籃（取消 1）全部放進第 2 箱', /這一面 24 籃都好了，全部放進第 2 箱/.test(await bf.innerText()), await bf.innerText()); await shot('sc5');
    await bf.click(); await p.fill('#bxN', '24'); await p.click('#bxSeal'); await W(); ok('從籃子圖直接封箱', /已封箱/.test(await bf.innerText()) && await p.evaluate(() => __demo.task.boxSeal[2].n === 24));
    await p.click('#backBtn'); await p.click('#taskMore'); const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#staffXls')]); const f = path.join(os.tmpdir(), `sc_${process.pid}.xlsx`); await dl.saveAs(f); const X = XLSX.utils.sheet_to_json(XLSX.readFile(f).Sheets['批次'], {header: 1}).slice(1).map(r => r[0]).join(); ok('Excel 批次沒有空殼', X === 'A1,A2,C1', X); await p.click('#mClose');
    // 還沒開裝箱設定、不是發布者
    await ev(() => { __demo.task.boxing = null; __demo.emit(); }); ok('沒開裝箱設定：批次頁沒有按鈕', !(await n('#scBtn'))); await p.click('#taskMore'); await p.click('#scOpen'); ok('先帶去裝箱設定', await n('#bxBase') === 1); await p.click('#mClose');
    await ev(() => { me = {...me, admin: false, email: 'other@t'}; __demo.task.boxing = {size: 25, base: 1}; __demo.emit(); }); await p.click('#taskMore'); ok('一般同仁看不到', !(await n('#scOpen')) && !(await n('#scBtn')));
    // 受取實況（v2026-12-31-4）：原本的散單從箱子中間開始排（混箱），跟一面一箱的分兩區，下一波先給一面一箱的
    await ev(() => { const mk = (no, a, sc) => ({id: String(no).padStart(3, '0'), no, ship: '自取', ships: ['自取'], seqFrom: a, seqTo: a + 49, picked: {}, placed: {}, checked: {}, owners: {}, flags: {}, issues: {}, orders: Array.from({length: 50}, (_, i) => ({slot: i + 1, seq: a + i, id: 'X' + (a + i), name: '客', p3: '111', note: '', items: [{k: 0, name: '毛巾', sku: 'S', qty: 1}]})), ...(sc ? {scatter: {at: 1, from: [], sig: ''}} : {})});
      __demo.rounds.splice(0, 99, mk(1, 3239), mk(2, 3289), mk(16, 3126, 1), mk(17, 3176, 1)); __demo.task.big = true; __demo.task.boxSeal = null; __demo.emit(); }); await p.click('#mClose');
    ok('下一波是第 16 波，不是第 1 波', /第 16 波/.test(await tx('#nextWave')), await tx('#app')); ok('分兩區：先做 16–17、後面 1–2', /第 16–17 波/.test(await tx('#boxFirst')) && /第 1–2 波/.test(await tx('#boxLater'))); await p.click('summary:has-text("一面分好幾箱")'); await shot('mx1');
    ok('混箱的卡片有標、另一種沒有', /一面分好幾箱/.test(await tx('.list [data-r="001"]')) && /一面一箱/.test(await tx('.list [data-r="016"]')));
    await p.click('.list [data-r="001"]'); await p.click('[data-m="check"]'); const mf = await p.locator('.splitface').allInnerTexts(); ok('A 面 1–12→130、13–25→131；B 面 26–37→131、38–50→132', /130箱\s*1–12[\s\S]*131箱\s*13–25/.test(mf[0]) && /131箱\s*26–37[\s\S]*132箱\s*38–50/.test(mf[1]), mf.join('|')); ok('每一格標箱號', /130箱/.test(await tx('.cell[data-slot="12"]')) && /131箱/.test(await tx('.cell[data-slot="13"]'))); await shot('mx2');
    await p.click('#backBtn'); await p.click('.list [data-r="016"]'); await p.click('[data-m="check"]'); ok('一面一箱的沒有混箱標示', !(await n('.splitface')) && !(await n('.bxn')) && /一面＝一箱/.test(await tx('#rBox')));
    // 重排（v2026-12-31-5）：第 1、2 波（3239–3338）＋第 42 波（3201–3238，B 面第 130 箱只有前 13 單）
    await ev(() => { me = {...me, admin: true, email: 'me@test'}; const R = __demo.rounds, r1 = R[0]; r1.flags = {1: {type: 'cancel', by: 'o', at: 1}, 13: {type: 'priority', by: 'o', at: 1}}; r1.issues = {50: {type: 'short', note: '少', by: 'o', at: 1}}; r1.orders[1].note = '小心';
      const h = R[3]; h.id = '042'; h.no = 42; h.orders = Array.from({length: 38}, (_, i) => ({slot: i + 1, seq: 3201 + i, id: 'X' + (3201 + i), name: '客', p3: '1', note: '', items: [{k: 0, name: '毛巾', sku: 'S', qty: 1}]})); h.seqFrom = 3201; h.seqTo = 3238; R.splice(2, 1); __demo.task.rounds = 3; __demo.emit(); });
    const seqAll = async () => (await all()).flatMap(r => r.orders.map(o => o.seq)).sort((a, b) => a - b).join(), s0 = await seqAll();
    await p.evaluate(() => { __demo.rounds.find(r => r.id === '002').picked = {x: {by: 'z', at: 1}}; }); await p.click('#raBtn'); await W(); ok('剛好有人開始：不改', /第 2 波剛剛有人開始做了/.test(await p.locator('#toast').innerText()), await p.locator('#toast').innerText());
    await ev(() => { __demo.rounds.find(r => r.id === '002').picked = {}; __demo.emit(); }); await p.click('#raBtn'); await W(); R = await all(); const g2 = id => R.find(r => r.id === id), q2 = (id, s) => (g2(id).orders.find(o => o.slot === s) || {}).seq;
    ok('重排後一單不少', await seqAll() === s0 && R.length === 3, R.map(r => r.id + ':' + r.orders.length).join()); ok('第 130 箱後半併進第 42 波 B 面', q2('042', 26) === 3226 && q2('042', 38) === 3238 && q2('042', 39) === 3239 && q2('042', 50) === 3250);
    ok('第 1 波＝第 131、132 箱', q2('001', 1) === 3251 && q2('001', 26) === 3276 && q2('001', 50) === 3300); ok('沿用原本的波號、任務數字對', q2('002', 1) === 3301 && await p.evaluate(() => __demo.task.rounds) === 3, R.map(r => r.id + ':' + r.seqFrom + '-' + r.seqTo).join());
    ok('取消、優先、問題、備註跟著單走', g2('042').flags[39].type === 'cancel' && g2('001').flags[1].type === 'priority' && g2('001').issues[38].note === '少' && g2('042').orders.find(o => o.seq === 3240).note === '小心', JSON.stringify([g2('042').flags, g2('001').flags, g2('001').issues]));
    ok('沒有混箱了、有備份', !(await n('#boxLater')) && !(await n('.mixbox')) && await p.evaluate(() => __demoBackup.length === 3)); ok('重排後下一波還是先給批次改過來的（第 42 波），清單也排前面', /第 42 波/.test(await tx('#nextWave')) && /第 42 波/.test(await p.locator('details.grp .item[data-r]').first().innerText()), await tx('#nextWave')); await p.locator('[data-r="001"]').first().click();
    await ev(() => { __demo.task.boxing = null; __demo.emit(); }); ok('沒開裝箱設定的任務完全不變', !(await n('#rBox'))); await p.click('#backBtn'); ok('照原本順序從第 1 波開始', /第 1 波/.test(await tx('#nextWave')) && !(await n('#boxFirst')));
  }catch(e){ ok('執行到底', false, e.message.slice(0, 700)); await shot('error'); }
  ok('沒有程式錯誤', !errs.length, errs.join()); console.log(pass + ' 通過，' + fail + ' 失敗'); await browser.close(); process.exit(fail ? 1 : 0);
})();
