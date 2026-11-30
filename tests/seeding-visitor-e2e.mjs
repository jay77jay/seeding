// 播種頁訪客唯讀模式（v2026-11-30-11）：真的開瀏覽器連本機 Auth＋Firestore 模擬器，現行規則與下一版規則各跑一次。
// 用法：在有 firebase.json（firestore 8181、auth 9199）、current.rules、next.rules、@firebase/rules-unit-testing 的資料夾執行
//   firebase emulators:exec --only firestore,auth --project demo-seed-cur "node seeding-visitor-e2e.mjs <seeding.html 路徑> <playwright-core 路徑>"
import {initializeTestEnvironment} from '@firebase/rules-unit-testing';
import {doc, getDoc, setDoc} from 'firebase/firestore';
import {readFileSync} from 'fs';
import http from 'http';
import {createRequire} from 'module';
const require = createRequire(import.meta.url);
const [, , PAGE, PW] = process.argv;
const {chromium} = require(PW);

function testCopy(projectId) {
  let h = readFileSync(PAGE, 'utf8').replace(/projectId: "ezfun-warehouse-billing"/, `projectId: "${projectId}"`);
  const a = 'const auth = firebase.auth(), db = firebase.firestore(), FV = firebase.firestore.FieldValue;';
  if (!h.includes(a)) throw new Error('找不到 firebase 初始化');
  h = h.replace(a, a + `
  auth.useEmulator('http://127.0.0.1:9199', {disableWarnings: true}); db.useEmulator('127.0.0.1', 8181);
  window.__signIn = (email) => auth.signInWithCredential(firebase.auth.GoogleAuthProvider.credential(JSON.stringify({sub: email.replace(/\\W/g, '_'), email, email_verified: true, name: email.split('@')[0] + ' 測試'})));`);
  h = h.replace('db.enablePersistence({synchronizeTabs:true}).catch(() => {});', '');
  return h;
}
const pages = {'/cur.html': testCopy('demo-seed-cur'), '/new.html': testCopy('demo-seed-new')};
const server = http.createServer((req, res) => { const b = pages[req.url.split('?')[0]]; res.writeHead(b ? 200 : 404, {'Content-Type': 'text/html; charset=utf-8'}); res.end(b || 'nf'); });
await new Promise(r => server.listen(5181, '127.0.0.1', r));

let pass = 0, fail = 0;
const check = (name, actual, expected) => {
  const ok = typeof expected === 'function' ? expected(actual) : actual === expected;
  ok ? pass++ : fail++;
  console.log(`${ok ? '✓' : '✗'} ${name}\n    → ${typeof actual === 'object' ? JSON.stringify(actual) : actual}`);
};
const browser = await chromium.launch({executablePath: 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', headless: true});
const errors = [];
async function open(file, email, qs = '') {
  const ctx = await browser.newContext({viewport: {width: 390, height: 844}});
  await ctx.addInitScript(() => { try { localStorage.setItem('seedWh', '汐止倉'); } catch (e) {} });
  const page = await ctx.newPage();
  page.on('dialog', d => d.accept());
  page.on('pageerror', e => errors.push(`${file} ${email}: ${e.message}`));
  await page.goto('http://127.0.0.1:5181' + file + qs);
  await page.waitForFunction(() => window.__signIn && document.getElementById('loginBtn'));
  await page.evaluate(em => window.__signIn(em), email);
  await page.waitForFunction(() => (typeof S !== 'undefined' && S.view !== 'login') || /沒有使用權限|讀取權限失敗/.test(document.getElementById('loginMsg')?.innerText || ''), null, {timeout: 15000});
  await page.waitForTimeout(800);
  return page;
}
const ROUND = {no: 1, ship: '7-11', seqFrom: 1, seqTo: 1, picked: {}, placed: {}, flags: {}, checked: {}, owners: {}, issues: {},
  orders: [{slot: 1, seq: 1, id: 'A0001', name: '客一', p3: '123', note: '', items: [{k: 0, name: '海報', sku: 'S1', qty: 1}]}]};

for (const [label, file, projectId, rules] of [['現行規則', '/cur.html', 'demo-seed-cur', 'current.rules'], ['下一版規則', '/new.html', 'demo-seed-new', 'next.rules']]) {
  console.log(`\n===== 播種頁＋${label} =====`);
  const e = await initializeTestEnvironment({projectId, firestore: {rules: readFileSync(rules, 'utf8'), host: '127.0.0.1', port: 8181}});
  await e.clearFirestore();
  await e.withSecurityRulesDisabled(async c => {
    const db = c.firestore();
    await setDoc(doc(db, 'hub_settings/users'), {'staff@x.com': {name: '同事', warehouses: ['汐止倉']}});
    await setDoc(doc(db, 'hub_settings/global'), {admins: ['jay@x.com']});
    await setDoc(doc(db, 'seeding_tasks/t1'), {name: 'T1 測試', wh: '汐止倉', status: 'open', createdBy: 'boss@x.com', members: [], createdAt: Date.now(), rounds: 1, orders: 1});
    await setDoc(doc(db, 'seeding_tasks/t1/rounds/001'), ROUND);
    await setDoc(doc(db, 'hub_access_requests/v@x.com'), {email: 'v@x.com', name: '陳訪客', status: 'guest', systems: ['seeding'], at: 1});
    await setDoc(doc(db, 'hub_access_requests/v2@x.com'), {email: 'v2@x.com', name: 'V2', status: 'guest', systems: [], at: 1});
    await setDoc(doc(db, 'hub_access_requests/p@x.com'), {email: 'p@x.com', name: 'P', status: 'pending', at: 1});
  });
  const get = async (path) => { let d; await e.withSecurityRulesDisabled(async c => { const s = await getDoc(doc(c.firestore(), path)); d = s.exists() ? s.data() : null; }); return d; };

  // 訪客（勾了播種）
  let p = await open(file, 'v@x.com');
  let s = await p.evaluate(() => ({view: S.view, viewer: me.viewer, wh: me.wh, whs: me.warehouses.length, banner: !!document.getElementById('viewerBanner'), tasks: document.getElementById('app').innerText.includes('T1 測試')}));
  check(`${label} 訪客：進得去、看到唯讀標示、可選 7 個倉、看到汐止倉任務`, s, v => v.view === 'tasks' && v.viewer && v.wh === '汐止倉' && v.whs === 7 && v.banner && v.tasks);
  await p.evaluate(() => openTask('t1'));
  await p.waitForFunction(() => document.getElementById('viewerTag'), null, {timeout: 10000});
  await p.click('#taskMore');
  check(`${label} 訪客打開任務：沒有異動按鈕；「⋯」只有分享／下載，沒有 QR、結束、刪除`, await p.evaluate(() => ({flag: !document.getElementById('flagBtn').hidden, share: !!document.getElementById('share'), edit: ['guestQr', 'closeTask', 'delTask'].filter(id => document.getElementById(id))})), v => !v.flag && v.share && v.edit.length === 0);
  await p.click('#mClose');
  await p.waitForTimeout(500);
  check(`${label} 訪客打開任務：沒有被加進成員`, (await get('seeding_tasks/t1')).members, v => v.length === 0);
  await p.evaluate(() => { S.rid = '001'; S.slot = 1; S.view = 'slot'; render(); });
  await p.waitForSelector('.lines li');
  await p.click('.lines li'); await p.waitForTimeout(600);
  check(`${label} 訪客點播種 → 擋下、提示、資料沒變`, {toast: await p.locator('#toast').textContent(), placed: (await get('seeding_tasks/t1/rounds/001')).placed}, v => /訪客只能看/.test(v.toast) && Object.keys(v.placed).length === 0);
  await p.evaluate(() => { S.view = 'check'; render(); });
  await p.waitForSelector('.lines li');
  await p.click('.lines li'); await p.waitForTimeout(600);
  check(`${label} 訪客點檢查 → 資料沒變`, (await get('seeding_tasks/t1/rounds/001')).checked, v => Object.keys(v).length === 0);
  const direct = await p.evaluate(() => api.updateRound('t1', '001', {'placed.1_0': {by: 'v'}}).then(() => 'ok', e => e.message));
  check(`${label} 訪客直接呼叫寫入 → 被擋`, direct, v => /訪客只能看/.test(v));
  check(`${label} 訪客：沒有寫 hub_user_prefs`, await get('hub_user_prefs/v@x.com'), null);
  await p.context().close();

  // 訪客沒勾播種、待審核、陌生人 → 沒有權限
  for (const em of ['v2@x.com', 'p@x.com', 'nobody@x.com']) {
    p = await open(file, em);
    check(`${label} ${em}：顯示沒有使用權限`, await p.evaluate(() => ({view: S.view, msg: document.getElementById('loginMsg')?.innerText || ''})), v => v.view === 'login' && /沒有使用權限/.test(v.msg));
    await p.context().close();
  }

  // 員工照常（擋寫入的機制不影響員工）
  p = await open(file, 'staff@x.com');
  check(`${label} 員工：進得去、不是訪客`, await p.evaluate(() => ({view: S.view, viewer: me.viewer, banner: !!document.getElementById('viewerBanner')})), v => v.view === 'tasks' && !v.viewer && !v.banner);
  await p.evaluate(() => openTask('t1'));
  await p.waitForFunction(() => document.getElementById('taskMore'), null, {timeout: 10000});
  await p.evaluate(() => { S.rid = '001'; S.slot = 1; S.view = 'slot'; render(); });
  await p.waitForSelector('.lines li');
  await p.click('.lines li'); await p.waitForTimeout(800);
  const r = await get('seeding_tasks/t1/rounds/001'), t = await get('seeding_tasks/t1');
  check(`${label} 員工點播種 → 有寫入、自動加入成員`, {placed: Object.keys(r.placed), members: t.members}, v => v.placed.length === 1 && v.members.includes('staff@x.com'));
  await p.context().close();
  await e.cleanup();
}
check('整個過程沒有 JS 錯誤', errors, v => v.length === 0);
console.log(`\n通過 ${pass}、不符預期 ${fail}`);
await browser.close(); server.close();
process.exit(fail ? 1 : 0);
