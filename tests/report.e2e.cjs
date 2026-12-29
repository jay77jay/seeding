// v2026-12-28-3 今日回報（試算）。執行：cd tests && node report.e2e.cjs（沒裝 Playwright 瀏覽器時加 PW_CHANNEL=chrome 用電腦裡的 Chrome）
const {chromium} = require('playwright');
const fs = require('fs'), path = require('path');
const NM = process.env.LIBS || path.join(__dirname, 'node_modules'), ROOT = path.join(__dirname, '..');
const MAP = {'firebase-app-compat.js': 'firebase/firebase-app-compat.js', 'firebase-auth-compat.js': 'firebase/firebase-auth-compat.js', 'firebase-firestore-compat.js': 'firebase/firebase-firestore-compat.js'};
let pass = 0, fail = 0; const errs = [];
const ok = (name, cond, extra = '') => { if(cond){ pass++; console.log('✓', name); } else { fail++; console.log('✗', name, extra); } };
(async () => {
  const browser = await chromium.launch(process.env.PW_CHANNEL ? {channel: process.env.PW_CHANNEL} : {}), page = await (await browser.newContext({viewport: {width: 390, height: 844}})).newPage();
  await page.route(/^https:\/\/(cdnjs|cdn\.jsdelivr|www\.gstatic)/, r => { const u = r.request().url(), k = Object.keys(MAP).find(k => u.endsWith(k));
    if(!k) return r.fulfill({status: 404, body: ''}); r.fulfill({contentType: 'application/javascript', body: fs.readFileSync(path.join(NM, MAP[k]))}); });
  await page.route('http://t.local/**', r => r.fulfill({contentType: 'text/html; charset=utf-8', body: fs.readFileSync(path.join(ROOT, new URL(r.request().url()).pathname))}));
  page.on('pageerror', e => errs.push(e.message));
  await page.goto('http://t.local/seeding.html?demo=1'); await page.locator('[data-wh="汐止倉"]').click(); await page.getByText('測試任務 1125').waitFor();
  // ===== 計算規則（甲乙丙…是假客戶）=====
  const R = await page.evaluate(() => {
    const D = '2026-12-28', ms = d => Date.parse(d + 'T17:00:00+08:00'), T = (name, ships, o = {}) => { const orders = ships.map(s => Array.isArray(s) ? {ship: s[0], qty: s[1]} : {ship: s, qty: [1]}); return {id: name, name, project: '', client: '', recv: D, done: D, orders, n: orders.length, cancel: 0, ...o}; };
    const FEE = '訂單處理費', HD = '非俬儲簽約宅配處理費';
    const run = (tasks, {data = {}, items = [], names = [FEE], set = {}, channels = []} = {}) => repBuild({date: D, ship: {vendors: ['甲店'], channels, data: {甲店: data}}, custs: [{id: 'a', name: '甲店'}], procs: {a: names}, tasks, sets: {a: set},
      recs: items.length ? [{cid: 'a', cname: '甲店', items: items.map(([name, qty]) => ({name, qty}))}] : []})[0];
    const row = (g, l) => { const r = g.rows.find(r => r.label === l); return r ? [r.exp, r.act].join('/') : '無'; }, pk = items => ({entries: {e: {ship: '超商', items, at: 1}}});
    const own = {boxM: 1}, z = {};
    z.recv = [repRecv('甲店1228-1 64單', ms('2026-12-24')), repRecv('甲店 64單', ms('2026-12-24')), repRecv('訂單報表_20261214_S_1214', ms('2026-12-14')), repRecv('甲店0102-1', ms('2026-12-30')), repRecv('待貨 1103_第3輪_1210', ms('2026-12-10'))].join();
    let g = run([T('甲店1228-1', ['7-11', '7-11', '蝦皮店到家', '蝦皮店到店', '新竹'], {pack: pk(own)})], {data: {'7-11': 2, 蝦皮: 2, 新竹: 1}, items: [[FEE, 5], ['俬儲紙箱[M](46-60)', 1], ['寄件處理[超商](小)(<60)', 1]], names: [FEE, '俬儲紙箱[M](46-60)', '寄件處理[超商](小)(<60)']});
    z.ok = g.st + '|' + g.unsure.map(u => u.label).join(); z.shop = row(g, '蝦皮');
    g = run([T('甲店1228-1', ['宅配', ''], {pack: pk({own: 1})})], {data: {新竹: 2}, items: [[FEE, 2]]}); z.unk = row(g, '宅配') + g.st; g = run([T('甲店1228-1', ['宅配', ''], {pack: pk({own: 1})})], {data: {新竹: 2}, items: [[FEE, 2]], set: {carrier: '新竹'}}); z.carrier = row(g, '新竹') + g.st;
    const m = (n, o) => T(n, o, {pack: pk({own: 1})}), fee = (t, x) => row(run(t, {items: [[FEE, 1]], ...x}), FEE).split('/')[0];
    z.mart = [fee([m('甲店1228 屈臣氏', [['新竹', [30]]])]), fee([m('甲店1228 屈臣氏', [['新竹', [31]]])]), fee([m('甲店1228 屈臣氏', [['新竹', [61, 5]]])]), fee([m('甲店1228 寶雅', [['新竹', [99, 1, 1]]])]), fee([m('甲店1228 退回公司-寶雅退回', [['新竹', [9, 9, 9, 9]]])])].join();
    const sn = ['訂單處理費(單瓶)', '訂單處理費(2件以上)']; g = run([m('甲店1228', [['新竹', [1]], ['新竹', [2]], ['新竹', [1, 1]]])], {names: sn, items: [[sn[0], 1], [sn[1], 2]]}); z.split = row(g, sn[0]) + ',' + row(g, sn[1]);
    z.none = run([m('甲店1228', ['新竹'])], {names: ['紙板']}).feeMode;
    const hd = set => { const g = run([m('甲店1228', ['新竹', '新竹', '7-11', '客人自取'])], {names: [FEE, HD], items: [[HD, 2]], set}); return row(g, HD) + (g.asks.some(a => /誰產生/.test(a)) ? '問' : ''); };
    z.hd = [hd({}), hd({label: 'cust'}), hd({label: 'own'}), hd({label: 'own', src: {甲店1228: 'cust'}})].join();
    g = run([T('甲店1228-1', ['7-11'], {recv: '2026-12-24', pack: pk({own: 1})})], {data: {'7-11': 1}}); z.old = row(g, FEE) + row(g, '7-11') + g.notes.some(n => /12\/24 收的/.test(n));
    g = run([T('甲店1228-1', ['7-11', '7-11'], {done: ''})], {items: [[FEE, 2]]}); z.open = g.st + row(g, FEE);
    g = run([T('甲店1228-1', ['x'], {orders: null, n: 39, exp: {超商: 39, 蝦皮: 0, 宅配: 0}, src: 'huimali-out', pack: pk({own_s: 39})})], {data: {'7-11': 39, 併單: 1}, items: [[FEE, 40], ['寄件處理[超商](小)(<60)', 39]], names: [FEE, '寄件處理[超商](小)(<60)']}); z.merge = [g.st, row(g, FEE), row(g, '超商'), row(g, '寄件處理[超商](小)(<60)')].join();
    g = run([T('甲店1228-1', ['7-11'], {pack: pk({boxM: 5})})], {data: {'7-11': 1}, items: [[FEE, 1], ['俬儲紙箱[M](46-60)', 2], ['紙箱袋(加購)', 1]], names: [FEE, '俬儲紙箱[M](46-60)', '寄件處理[超商](小)(<60)']}); z.less = [g.st, row(g, '俬儲紙箱[M](46-60)'), row(g, '寄件處理[超商](小)(<60)'), row(g, '紙箱袋(加購)')].join();
    g = run([T('甲店1228-1', ['7-11'], {pack: pk({boxM: 1})})], {data: {'7-11': 1}, items: [[FEE, 1]], names: [FEE, '俬儲紙箱(小)', '俬儲紙箱(中)']}); z.ask = g.st + g.unsure.map(u => u.label + '=' + u.name).join();
    g = run([T('甲店1228-1', ['7-11'], {pack: pk({boxM: 1, boxL: 1})})], {data: {'7-11': 1}, items: [[FEE, 1], ['俬儲紙箱(中)', 2]], names: [FEE, '俬儲紙箱(小)', '俬儲紙箱(中)'], set: {map: {'紙箱 M': '俬儲紙箱(中)', '紙箱 L': '俬儲紙箱(中)'}}}); z.map = row(g, '俬儲紙箱(中)');
    z.nop = [run([T('甲店1228-1', ['7-11'])], {data: {'7-11': 1}, items: [[FEE, 1]]}).st, run([T('甲店1228-1', ['7-11'])], {data: {'7-11': 1}, items: [[FEE, 1]], set: {noPack: true}}).st].join();
    z.big = run([T('甲店1228-1', ['7-11'], {big: true})], {}).st; z.manual = run([], {data: {'7-11': 3}}).st;
    // 28 日收 3 單、29 日才出：回頭看 28 日，通路應該是「未處理 3」
    const late = data => { const g = run([T('甲店1228-1', ['7-11', '7-11', '7-11'], {done: '2026-12-29', pack: pk({own: 3})})], {data, items: [[FEE, 3]]}); return g.st + ' ' + row(g, '未處理'); };
    z.late = [late({未處理: 3}), late({}), late({'7-11': 3})].join();
    // 送出後取消（24 日收、28 日取消）
    const cs = (id, qty = [1]) => ({id, day: D, at: 1, ship: '7-11', qty}), old24 = o => T('甲店1224-1', ['7-11'], {recv: '2026-12-24', done: '', ...o}), DEF = {a: [{name: FEE, price: 15}, {name: sn[0], price: 10}, {name: sn[1], price: 20}]};
    const cxl = (tasks, names, extra = {}) => { const g = repBuild({date: D, ship: {vendors: ['甲店'], channels: ['7-11', '取消'], data: {}}, custs: [{id: 'a', name: '甲店'}], procs: {a: names}, defs: DEF, tasks, sets: {}, recs: [], send: true, logs: {'2026-12-24': {a: {at: 0}}}, ...extra})[0]; return g.send ? g.st + ' ' + JSON.stringify(g.send.ship) + g.send.items.map(i => i.name.replace('訂單處理費', '費') + i.qty + i.remark).join('|') + '=' + g.send.total : g.st; };
    z.cx1 = cxl([T('甲店1228-1', ['7-11', '7-11'], {pack: pk({own: 2})}), old24({cancels: [cs('A2'), cs('A5')]})], [FEE]);
    z.cx2 = cxl([old24({cancels: [cs('B1', [1]), cs('B2', [1, 1])]})], sn);
    z.cx3 = cxl([old24({cancels: [cs('C1')]})], ['紙板']);
    // 平台單 3 單新竹（客戶提供託運單）＋線下 1 單新竹（公司客代）
    const off = set => row(run([m('甲店1228-1 3單', ['新竹', '新竹', '新竹']), m('甲店1228-2 (線下出貨1單)', ['新竹'])], {names: [FEE, HD], items: [[HD, 3]], set: {label: 'cust', ...set}}), HD);
    z.off = [off({}), off({off: 'own'}), off({off: 'own', src: {'甲店1228-2 (線下出貨1單)': 'cust'}})].join();
    // 任務已刪、只剩包材紀錄：名稱帶日期單數，ERP 名稱比通路名稱長
    const old = (o, ex) => repBuild({date: D, ship: {vendors: ['甲店'], channels: [], data: {甲店: ex.data}}, custs: [{id: 'a', name: '大大甲店'}, {id: 'b', name: '乙店'}], procs: {a: [FEE, HD]}, sets: {a: {label: 'cust'}}, recs: [{cid: 'a', cname: '大大甲店', items: ex.items.map(([name, qty]) => ({name, qty}))}], tasks: [T('甲店1228-1 9單', [], {orders: null, n: 9, pack: pk({own: 9}), ...o})]});
    { const gs = old({exp: {超商: 0, 蝦皮: 0, 宅配: 9}}, {data: {新竹: 8, 自取: 1}, items: [[FEE, 9], [HD, 8]]}); z.longName = [gs.length, gs[0].cname].join(); z.pickup = row(gs[0], HD); }
    const cx = repOrders([{orders: [{slot: 1, items: [{k: 0, qty: 1}]}, {slot: 2, items: [{k: 0, qty: 1}]}], flags: {2: {type: 'cancel'}}, issues: {}, checked: {}, ship: '全家'}, {kind: 'batch', ship: '7-11', items: [{qty: 2}], list: JSON.stringify([{seq: 5}, {seq: 6}]), issues: {5: {type: 'cancel'}}}]);
    z.cancel = cx.orders.map(o => o.ship).join() + cx.cancel; return z;
  });
  const eq = (n, a, b) => ok(n, a === b, `得到 ${a}`);
  eq('收單日：任務名稱日期優先、跨年、不誤抓舊編號', R.recv, '2026-12-28,2026-12-24,2026-12-14,2027-01-02,2026-12-10');
  eq('全部一致＝綠色，猜出來的名稱列為要確認', R.ok, 'ok|紙箱 M'); eq('店到店、店到家都算蝦皮', R.shop, '2/2');
  eq('只寫宅配：沒設預設物流要問', R.unk, '2/2diff'); eq('設了預設物流就算進去', R.carrier, '2/2ok');
  eq('屈臣氏 30／31／61+5、寶雅品項、寶雅退回', R.mart, '1,2,4,3,1'); eq('單瓶／2 件以上', R.split, '1/1,2/2'); eq('ERP 沒有訂單處理費＝不收', R.none, 'none');
  eq('宅配處理費：沒設要問、客戶提供收、公司客代不收、單一任務可改', R.hd, '無問,2/2,0/2,2/2');
  eq('12/24 收、12/28 完成：訂單費不算今天、通路算今天', R.old, '無1/1true'); eq('沒檢查完＝未完成，訂單費照算', R.open, 'todo2/2');
  eq('繪馬梨併單：訂單費 40、寄件 39', R.merge, 'ok,40/40,39/39,39/39'); eq('包材少登、漏登寄件、多登都抓到', R.less, 'diff,5/2,5/0,0/1');
  eq('名稱對不到不猜', R.ask, 'diff紙箱 M=,寄件處理[超商](小)(<60)='); eq('記住的對應會加總', R.map, '2/2'); eq('包材沒填要提醒、可設定別的工具算', R.nop, 'diff,ok');
  eq('只剩包材紀錄：ERP 名稱比通路名稱長也對得到，不會拆成兩家', R.longName, '1,大大甲店'); eq('只剩包材紀錄：自取不收宅配處理費', R.pickup, '8/8');
  eq('線下單：沒設照平常、設公司客代就不收、單一任務改的優先', R.off, '4/3,3/3,4/3');
  eq('隔天才出的：收單日要填未處理，沒填或填成實際物流都要提醒', R.late, 'ok 3/3,diff 3/0,diff 3/0');
  eq('同一天有新單也有取消：分兩列，不會互相抵掉', R.cx1, 'ready {"7-11":2,"取消":2}費2|費-2取消：A2（12/24 收）、A5（12/24 收）=0');
  eq('分單瓶／2 件以上的，照那張單的件數扣', R.cx2, 'ready {"取消":2}費(單瓶)-1取消：B1（12/24 收）|費(2件以上)-1取消：B2（12/24 收）=-30');
  eq('不收訂單處理費的，只填通路取消', R.cx3, 'ready {"取消":1}=0');
  eq('大型專案', R.big, 'manual'); eq('沒有播種任務', R.manual, 'manual'); eq('取消的不算', R.cancel, '全家,7-112');
  // ===== 畫面 =====
  await page.evaluate(() => { __demo.task.name = '家物市' + repRecvMMDD(); __demo.task.project = '家物市'; __demo.emit(); function repRecvMMDD(){ return twDay(Date.now()).slice(5).replace('-', ''); } });
  await page.evaluate(() => { const f = api.erpProcs; api.erpProcs = async c => [...await f(c), {id: 'hd', name: '非俬儲簽約宅配處理費', price: 10}]; });
  await page.click('#repBtn'); await page.locator('#rpSum').waitFor();
  ok('清單有家物市、未完成', /未完成/.test(await page.locator('[data-g="c:c3"]').innerText()));
  await page.locator('[data-g="c:c3"] [data-tog]').click(); const t = await page.locator('[data-g="c:c3"]').innerText();
  ok('訂單處理費 103 對 2 顯示差異', /103/.test(t) && /差 -101/.test(t), t.slice(0, 300));
  await page.locator('[data-g="c:c3"] details>summary').click();
  await page.selectOption('[data-g="c:c3"] [data-set$="|carrier"]', '新竹'); await page.waitForTimeout(150);
  ok('設定存起來', await page.evaluate(() => __demoRep.sets.c3.carrier === '新竹' && __demoRep.sets.c3.wh === '汐止倉'));
  ok('改完設定，設定區不會收起來', await page.locator('[data-g="c:c3"] [data-set$="|carrier"]').isVisible());
  await page.selectOption('[data-g="c:c3"] [data-set$="|off"]', 'own'); await page.waitForTimeout(150);
  ok('線下單設定存起來', await page.evaluate(() => __demoRep.sets.c3.off === 'own'));
  ok('手機寬度不會左右捲', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({path: path.join(process.env.SHOT || require('os').tmpdir(), 'report.png'), fullPage: true});
  await page.click('#rpPrev'); await page.waitForTimeout(200); ok('切前一天', await page.inputValue('#rpDate') === await page.evaluate(() => dayShift(twDay(Date.now()), -1)));
  await page.click('#backBtn'); ok('返回任務清單', await page.locator('#repBtn').isVisible());
  ok('沒有程式錯誤', !errs.length, errs.join(' / '));
  await browser.close(); console.log(`\n${pass} 通過、${fail} 失敗`); process.exit(fail ? 1 : 0);
})();
