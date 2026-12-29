// 今日回報「一鍵送出」寫進資料庫那一步，用本機模擬器（套 firestore.rules），不碰正式資料。在 seeding 資料夾執行：
//   firebase emulators:exec --only firestore --project demo-seeding "node tests/report-send.db.cjs"
const {chromium} = require('playwright');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), PORT = +(process.env.FIRESTORE_EMULATOR_HOST || ':8085').split(':').pop();
const NM = [path.join(__dirname, 'node_modules'), ...(process.env.NODE_PATH || '').split(path.delimiter)].find(d => d && fs.existsSync(path.join(d, 'firebase')));
let pass = 0, fail = 0;
const same = (name, got, want) => { const s = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x);
  if(s(got) === s(want)){ pass++; console.log('✓', name); } else { fail++; console.log('✗', name, `\n   得到 ${s(got)}\n   應該 ${s(want)}`); } };
const D = '2026-12-29';
// 送出一家的內容（3 單 7-11）
const SEND = {wh: '汐止倉', date: D, vendor: '甲店', cid: 'a', cname: '甲店公司', ship: {'7-11': 3}, items: [{name: '訂單處理費', price: 15, qty: 3, sub: 45, remark: '', isOpen: false}], total: 45, createdAt: '2026-12-29T09:00:00.000Z', createdBy: 'reg@x.com'};

(async () => {
  const browser = await chromium.launch({...(process.env.PW_CHANNEL ? {channel: process.env.PW_CHANNEL} : {}), args: ['--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests']}), page = await browser.newPage(); page.setDefaultTimeout(15000);
  await page.route(/^https:\/\//, r => { const m = /firebase-(app|firestore)-compat\.js$/.exec(r.request().url()); return m ? r.fulfill({contentType: 'application/javascript', body: fs.readFileSync(path.join(NM, 'firebase', m[0]))}) : r.fulfill({status: 404, body: ''}); });
  await page.route('http://localhost/**', r => r.fulfill({contentType: 'text/html; charset=utf-8', body: fs.readFileSync(path.join(ROOT, 'seeding.html'))}));
  await page.goto('http://localhost/seeding.html?demo=1');
  // 每個人一個連線：owner＝準備資料用（不受規則限制），reg＝登記人
  await page.evaluate(port => {
    window.DB = {}; window.conn = (k, tok) => { const f = firebase.initializeApp({projectId: 'demo-seeding', apiKey: 'x'}, k).firestore(); f.useEmulator('localhost', port, {mockUserToken: tok}); return DB[k] = f; };
    conn('owner', 'owner'); conn('reg', {sub: 'reg', email: 'reg@x.com', email_verified: true, firebase: {sign_in_provider: 'google.com'}}); conn('reg2', {sub: 'reg2', email: 'reg2@x.com', email_verified: true, firebase: {sign_in_provider: 'google.com'}});
  }, PORT);
  // 清空再放基本資料
  const reset = (docs = {}) => page.evaluate(async docs => {
    for(const c of ['records', 'warehouses/汐止倉/data', 'warehouses/汐止倉/notes']) for(const d of (await DB.owner.collection(c).get()).docs) await d.ref.delete();
    for(const [p, v] of Object.entries(docs)) await DB.owner.doc(p).set(v);
  }, {'hub_settings/users': {'reg@x.com': {name: '登記人', warehouses: ['汐止倉']}, 'reg2@x.com': {name: '登記人二', warehouses: ['汐止倉']}}, 'hub_settings/global': {admins: []}, 'warehouses/w5': {name: '汐止倉'}, ...docs});
  const send = (who, x) => page.evaluate(([who, x]) => reportApi(DB[who]).repSend(x).then(() => '已送出', e => e.message), [who, x]);
  const ship = () => page.evaluate(async d => (await DB.owner.doc('warehouses/汐止倉/data/' + d).get()).data(), D);
  const recs = () => page.evaluate(async () => (await DB.owner.collection('records').get()).docs.map(d => d.data()));

  // ===== 1. 送出後通路和工序各一筆 =====
  await reset(); await send('reg', SEND);
  same('通路寫進當天、那一家', await ship(), {甲店: {'7-11': 3}});
  same('工序一筆，倉庫存文件 ID，欄位跟工序計費頁存的一樣', await recs(), [{wh: 'w5', cid: 'a', cname: '甲店公司', date: D, items: SEND.items, total: 45, createdAt: SEND.createdAt, createdBy: 'reg@x.com'}]);

  // ===== 2. 已經有人手填的不蓋掉（畫面打開之後別人才填的也一樣）=====
  const hand = {wh: 'w5', cid: 'a', cname: '甲店公司', date: D, items: [{name: '訂單處理費', price: 15, qty: 2, sub: 30, remark: '手填', isOpen: false}], total: 30, createdAt: '2026-12-29T08:00:00.000Z', createdBy: 'other@x.com'};
  await reset({['warehouses/汐止倉/data/' + D]: {甲店: {全家: 5}}});
  same('通路已經有人填 → 不送，說明原因', await send('reg', SEND), '通路已經有人填了，沒有送出');
  same('通路維持手填的數字、工序也沒寫', [await ship(), await recs()], [{甲店: {全家: 5}}, []]);
  await reset({'records/h1': hand});
  same('工序已經有人登記 → 不送，說明原因', await send('reg', SEND), '工序已經有人登記了，沒有送出');
  same('工序維持手填那筆、通路也沒寫', [await ship() || null, await recs()], [null, [hand]]);
  await reset({['warehouses/汐止倉/data/' + D]: {甲店: {全家: 0, '7-11': ''}}});
  same('通路只有 0 或空白，算還沒填', await send('reg', SEND), '已送出');

  // ===== 3. 連按兩次、兩個人同時按，只會有一筆 =====
  const both = (x, y = x) => page.evaluate(async ([x, y]) => (await Promise.all([reportApi(DB.reg).repSend(x), reportApi(DB.reg2).repSend(y)].map(p => p.then(() => '已送出', e => e.message)))).sort(), [x, y]);
  await reset();
  same('兩人同時送：一個成功、一個被擋', (await both(SEND)).filter(t => t === '已送出').length, 1);
  same('工序只有一筆', (await recs()).length, 1);
  await reset(); const feeOnly = {...SEND, ship: {}};
  same('只有工序要寫時也一樣：一個成功', (await both(feeOnly)).filter(t => t === '已送出').length, 1);
  same('只有工序要寫時：工序只有一筆', (await recs()).length, 1);
  same('之後再按一次也不會多一筆', [await send('reg', feeOnly), (await recs()).length], ['工序已經有人登記了，沒有送出', 1]);

  // ===== 4. 同時有人改別家的通路，對方的數字還在 =====
  await reset({['warehouses/汐止倉/data/' + D]: {乙店: {新竹: 7}}});
  same('兩家同時送都成功', await both(SEND, {...SEND, vendor: '丙店', cid: 'c', cname: '丙店', ship: {黑貓: 4}}), ['已送出', '已送出']);
  same('三家的數字都在', await ship(), {乙店: {新竹: 7}, 甲店: {'7-11': 3}, 丙店: {黑貓: 4}});

  // ===== 5. 備註寫在通路頁的「今日處理總數備註」，別人寫的不蓋掉 =====
  const note = () => page.evaluate(async d => (await DB.owner.doc('warehouses/汐止倉/notes/' + d).get()).data(), D), N = {...SEND, note: '含 12/28 收的 3 單'};
  await reset(); await send('reg', N);
  same('沒有備註時直接寫', await note(), {totalNotes: {甲店: '含 12/28 收的 3 單'}});
  await reset({['warehouses/汐止倉/notes/' + D]: {channelNotes: {甲店: {'7-11': '早上收'}}, totalNotes: {甲店: '司機晚到', 乙店: '乙的備註'}}}); await send('reg', N);
  same('原本有備註就接在後面，別家和通路備註都還在', await note(), {channelNotes: {甲店: {'7-11': '早上收'}}, totalNotes: {甲店: '司機晚到；含 12/28 收的 3 單', 乙店: '乙的備註'}});
  await reset({['warehouses/汐止倉/data/' + D]: {甲店: {全家: 5}}}); await send('reg', N);
  same('被擋下時備註也不寫', await note() || null, null);
  await reset(); await send('reg', {...N, items: [], total: 0});
  same('沒有工序要登記時，不寫空的工序', [await ship(), await recs()], [{甲店: {'7-11': 3}}, []]);

  await browser.close(); console.log(`\n${pass} 通過、${fail} 失敗`); process.exit(fail ? 1 : 0);
})().catch(e => { console.log('✗ 中斷', e.message); process.exit(1); });
