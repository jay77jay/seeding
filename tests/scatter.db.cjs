// 剩餘批次改散單／改回／封箱：真的 Firestore transaction，用本機模擬器（套 firestore.rules），不碰正式資料。在 seeding 資料夾執行：
//   firebase emulators:exec --only firestore --project demo-seeding "node tests/scatter.db.cjs"
const {chromium} = require('playwright'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), PORT = +(process.env.FIRESTORE_EMULATOR_HOST || ':8085').split(':').pop(), NM = path.join(__dirname, 'node_modules');
let pass = 0, fail = 0; const ok = (n, c, x = '') => { if(c){ pass++; console.log('✓', n); } else { fail++; console.log('✗', n, x); } };
(async () => {
  const browser = await chromium.launch({...(process.env.PW_CHROME ? {executablePath: process.env.PW_CHROME} : {}), args: ['--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests']}), page = await browser.newPage(); page.setDefaultTimeout(15000);
  await page.route(/^https:\/\//, r => { const m = /firebase-(app|auth|firestore)-compat\.js$/.exec(r.request().url()); return m ? r.fulfill({contentType: 'application/javascript', body: fs.readFileSync(path.join(NM, 'firebase', m[0]))}) : r.fulfill({status: 404, body: ''}); });
  // 讓正式的 API 連到模擬器：在 firestore() 後面接 useEmulator
  const html = fs.readFileSync(path.join(ROOT, 'seeding.html'), 'utf8'), line = 'db = firebase.firestore(), FV'; if(html.split(line).length !== 2) throw new Error('找不到連線那一行');
  const page2 = html.replaceAll('projectId: "ezfun-warehouse-billing"', 'projectId: "demo-seeding"').replace(line, `db = (f => { f.useEmulator('localhost', ${PORT}, {mockUserToken: window.TOK || {sub: 'a', email: 'a@x.com', email_verified: true, firebase: {sign_in_provider: 'google.com'}}}); return f; })(firebase.firestore()), FV`);
  await page.route('http://localhost/**', r => r.fulfill({contentType: 'text/html; charset=utf-8', body: page2}));
  await page.goto('http://localhost/seeding.html?demo=1');
  const r = await page.evaluate(async port => {
    const own = firebase.initializeApp({projectId: 'demo-seeding', apiKey: 'x'}, 'own').firestore(); own.useEmulator('localhost', port, {mockUserToken: 'owner'});
    const real = fireApi(); if(!real) throw new Error('fireApi 沒有回傳：' + fireApi.toString().slice(0, 900)); const T = own.collection('seeding_tasks').doc('t1'), RR = T.collection('rounds'), out = {}; me = {email: 'a@x.com', name: 'A'};
    await own.doc('hub_settings/users').set({'a@x.com': {name: 'A', warehouses: ['汐止倉']}}); await own.doc('hub_settings/global').set({admins: []});
    for(const d of (await RR.get()).docs) await d.ref.delete();
    const N = 60, mk = (i, from, n) => ({kind: 'batch', no: i, code: 'B' + i, group: 'B', seqFrom: from, seqTo: from + n - 1, n, ship: '自取', ships: ['自取'], items: [{name: 'T', sku: 'S' + i, qty: 1}], pick: [{name: 'T', sku: 'S' + i, qty: n}], placed: {}, checked: {}, issues: i === 2 ? {[from]: {type: 'cancel', by: 'o', at: 1}} : {}, list: JSON.stringify(Array.from({length: n}, (_, k) => ({seq: from + k, id: '9' + (from + k), name: '王', p3: '123'})))});
    // 60 批、每批 33 單＝1,980 單（接近真實量），另外有 1 波散單
    await T.set({name: 'x', rounds: 1, orders: 5, batches: N, batchOrders: N * 33, boxing: {size: 25, base: 1}, createdBy: 'a@x.com'}); await RR.doc('001').set({no: 1, orders: [], placed: {}, flags: {}});
    const bs = Array.from({length: N}, (_, i) => mk(i + 1, 1 + i * 33, 33)); for(const b of bs) await RR.doc('b' + String(b.no).padStart(3, '0')).set(b);
    const all = async () => Object.fromEntries((await RR.get()).docs.map(d => [d.id, d.data()])), S = o => JSON.stringify(o, (k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x), cnt = async () => { const t = (await T.get()).data(); return [t.rounds, t.orders, t.batches, t.batchOrders].join(); };
    const want = bs.map(b => ({id: 'b' + String(b.no).padStart(3, '0'), code: b.code, list: b.list, stage: 'pick'})), c = {size: 25, base: 1}, before = S(await all());
    const st = at => ({by: 'a@x.com', byName: 'A', at});
    await RR.doc('b010').update({'picked.start': st(1)}); out.busy = await real.scatter('t1', want, c, st(5)).then(() => 'x', e => e.message); await RR.doc('b010').update({picked: firebase.firestore.FieldValue.delete()}); out.same = S(await all()) === before;
    const t0 = performance.now(), two = await Promise.allSettled([real.scatter('t1', want, c, st(10)), real.scatter('t1', want, c, st(11))]); out.ms = Math.round(performance.now() - t0); out.two = two.map(x => x.status + (x.reason ? '：' + x.reason.message : ''));
    const A = await all(), L = Object.values(A).filter(x => x.kind !== 'batch'), q = L.flatMap(x => x.orders.map(o => o.seq)); out.n = [L.length, q.length, new Set(q).size, L.reduce((a, x) => a + Object.keys(x.flags).length, 0)].join(); out.cnt = await cnt(); out.empty = Object.values(A).filter(x => x.kind === 'batch').every(x => x.n === 0 && x.moved);
    if(!L.some(x => x.scatter)) throw new Error('兩次都沒成功：' + out.two.join(' | '));
    const at = L.find(x => x.scatter).scatter.at;
    const one = L.find(x => x.no === 2), id = '002', key = one.orders[0].slot + '_0'; await real.mark('t1', id, [{f: 'placed', k: key, val: st(20)}]); out.touched = await real.unscatter('t1', at).then(() => 'x', e => e.message);
    await real.mark('t1', id, [{f: 'placed', k: key, val: null}]); out.un = await real.unscatter('t1', at).then(() => 'ok', e => e.message); out.back = S(await all()) === before; out.cnt2 = await cnt();
    const v = {...st(30), n: 25, skip: [], size: 25, base: 1}, s2 = await Promise.all([real.sealBox('t1', 3, v, 0), real.sealBox('t1', 3, {...v, by: 'b'}, 0)]); out.seal = s2.filter(Boolean).length; out.open = await real.sealBox('t1', 3, null, 30); out.sealed = (await T.get()).data().boxSeal[3];
    return out;
  }, PORT);
  ok('有一批剛好開始撿：全部不寫', /B10 有人正在撿/.test(r.busy) && r.same, r.busy); ok('兩個人同時按：只成功一次', r.two.filter(x => x === 'fulfilled').length === 1, r.two.join(' | ')); console.log('  1,980 單耗時', r.ms, 'ms');
  ok('1,980 單一單不少、不重複，取消帶過去（1 波原有＋40 波）', r.n === '41,1980,1980,1', r.n); ok('任務數字', r.cnt === '41,1985,0,0', r.cnt); ok('原批次清空', r.empty);
  ok('有人動過不能改回', /已經有人開始做了/.test(r.touched), r.touched); ok('取消打勾後可以改回，內容跟原來一樣', r.un === 'ok' && r.back && r.cnt2 === '1,5,60,1980', r.un + r.cnt2); ok('兩人同時封箱：只算先封的；可以拆箱', r.seal === 1 && r.open === null && r.sealed === null, JSON.stringify(r));
  console.log(pass + ' 通過，' + fail + ' 失敗'); await browser.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
