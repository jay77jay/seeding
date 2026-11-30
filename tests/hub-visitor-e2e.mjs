// 真的開瀏覽器跑 Hub（開通申請＋訪客，hub-2026-11-30-2），連本機 Auth＋Firestore 模擬器，現行規則與下一版規則各跑一次。
// 用法：在有 firebase.json（firestore 8181、auth 9199）和 current.rules／next.rules 的資料夾執行
//   firebase emulators:exec --only firestore,auth --project demo-hub-cur "node hub-visitor-e2e.mjs <Hub index.html 路徑>"
// 2026-11-30 hub-2026-11-30-2：51 項全過。
import {initializeTestEnvironment} from '@firebase/rules-unit-testing';
import {doc, getDoc, setDoc} from 'firebase/firestore';
import {readFileSync} from 'fs';
import http from 'http';
import {createRequire} from 'module';
const require = createRequire(import.meta.url);
const {chromium} = require('D:/AI Design Project/心茶自動化/B2B/node_modules/playwright-core');

const HUB = process.argv[2];
const JAY = 'jay@x.com', OLD = 'staff@x.com';

function testCopy(projectId) {
  let h = readFileSync(HUB, 'utf8');
  h = h.replace(/projectId: "ezfun-warehouse-billing"/, `projectId: "${projectId}"`)
       .replace(/authDomain: "[^"]+"/, `authDomain: "${projectId}.firebaseapp.com"`);
  const inject = `
import { connectAuthEmulator, signInWithCredential } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { connectFirestoreEmulator } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
connectAuthEmulator(auth, 'http://127.0.0.1:9199', { disableWarnings: true });
connectFirestoreEmulator(db, '127.0.0.1', 8181);
window.__signIn = (email) => signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: email.replace(/\\W/g, '_'), email, email_verified: true, name: email.split('@')[0] + ' 測試' })));
`;
  h = h.replace('<script type="module">', '<script type="module">' + inject.split('\n').filter(l => l.startsWith('import')).join('\n'));
  h = h.replace('const db = getFirestore(app);', 'const db = getFirestore(app);\n' + inject.split('\n').filter(l => l && !l.startsWith('import')).join('\n'));
  return h;
}
const pages = {'/cur.html': testCopy('demo-hub-cur'), '/new.html': testCopy('demo-hub-new')};
const server = http.createServer((req, res) => { const b = pages[req.url.split('?')[0]]; res.writeHead(b ? 200 : 404, {'Content-Type': 'text/html; charset=utf-8'}); res.end(b || 'nf'); });
await new Promise(r => server.listen(5179, '127.0.0.1', r));

let pass = 0, fail = 0;
const check = (name, actual, expected) => {
  const ok = typeof expected === 'function' ? expected(actual) : actual === expected;
  ok ? pass++ : fail++;
  console.log(`${ok ? '✓' : '✗'} ${name}\n    → ${typeof actual === 'object' ? JSON.stringify(actual) : actual}`);
};

const browser = await chromium.launch({executablePath: 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', headless: true});
const errors = [];
async function open(file, email) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  page.dialogs = [];
  page.on('dialog', d => { page.dialogs.push(d.message()); d.accept(); });
  page.on('pageerror', e => errors.push(`${file} ${email}: ${e.message}`));
  await page.goto('http://127.0.0.1:5179' + file);
  await page.waitForFunction(() => window.__signIn && document.getElementById('loading').style.display === 'none');
  await page.evaluate(em => window.__signIn(em), email);
  await page.waitForFunction(() => document.querySelector('#sys-grid').children.length > 0 || document.getElementById('not-activated'), null, {timeout: 15000});
  await page.waitForTimeout(300);
  return page;
}
const state = page => page.evaluate(() => {
  const na = document.getElementById('not-activated');
  const vis = el => el && getComputedStyle(el).display !== 'none';
  return {
    notActivated: na ? (na.dataset.status || 'none') : null,
    text: na ? na.innerText.replace(/\s+/g, ' ') : '',
    appVisible: vis(document.getElementById('app')),
    systems: [...document.querySelectorAll('#sys-grid .sys-name')].map(e => e.innerText),
    visitorTag: vis(document.getElementById('visitor-tag')),
    visitorEmpty: !!document.getElementById('visitor-empty'),
    adminBtn: vis(document.getElementById('admin-btn')),
    bell: vis(document.getElementById('req-bell')) ? document.getElementById('req-bell-n').innerText : null,
  };
});
const login = async (file, email) => { const p = await open(file, email); const s = await state(p); await p.context().close(); return s; };

for (const [label, file, projectId, rules] of [['現行規則', '/cur.html', 'demo-hub-cur', 'current.rules'], ['下一版規則', '/new.html', 'demo-hub-new', 'next.rules']]) {
  console.log(`\n===== Hub＋${label} =====`);
  const e = await initializeTestEnvironment({projectId, firestore: {rules: readFileSync(rules, 'utf8'), host: '127.0.0.1', port: 8181}});
  await e.clearFirestore();
  await e.withSecurityRulesDisabled(async c => {
    const db = c.firestore();
    await setDoc(doc(db, 'hub_settings/users'), {[JAY]: {name: 'Jay', warehouses: ['汐止倉'], blockedSystems: []}, [OLD]: {name: '老同事', warehouses: ['汐止倉'], blockedSystems: []}});
    await setDoc(doc(db, 'hub_settings/global'), {admins: [JAY]});
    await setDoc(doc(db, 'hub_notices/n1'), {title: '公告一', content: 'x', type: 'blue', createdAt: '2026-11-30'});
  });
  const get = async (path) => { let d; await e.withSecurityRulesDisabled(async c => { const s = await getDoc(doc(c.firestore(), path)); d = s.exists() ? s.data() : null; }); return d; };

  const X = 'newbie@gmail.com', V = 'visit@gmail.com', R = 'nope@gmail.com';
  // 1. 陌生人：自動送申請、顯示等待
  let p = await open(file, X), s = await state(p);
  check(`${label} 陌生人：顯示「已通知管理員」、看不到系統`, s, v => v.notActivated === 'pending' && /已通知管理員/.test(v.text) && !v.appVisible && !v.adminBtn);
  const r1 = await get(`hub_access_requests/${X}`);
  check(`${label} 陌生人：自動建立 pending 申請（名稱帶 Google 名稱）`, r1, v => v && v.status === 'pending' && v.email === X && v.name === 'newbie 測試');
  check(`${label} 陌生人：沒有被加進名單`, !!(await get('hub_settings/users'))[X], false);
  await p.click('#btn-switch-account');
  await p.waitForSelector('.btn-google', {timeout: 10000});
  check(`${label} 改用其他帳號 → 回到登入按鈕`, await p.isVisible('.btn-google'), true);
  await p.context().close();
  s = await login(file, X);
  check(`${label} 陌生人再登入：仍是等待、申請沒被重建`, {s: s.notActivated, at: (await get(`hub_access_requests/${X}`)).at === r1.at}, v => v.s === 'pending' && v.at);
  // 2. 員工照常
  s = await login(file, OLD);
  check(`${label} 名單內同事：看得到系統（含播種）、沒有管理按鈕、沒有鈴鐺`, s, v => v.appVisible && v.systems.includes('播種配貨') && v.systems.length > 5 && !v.adminBtn && v.bell === null && !v.visitorTag);
  // 3. 再兩個陌生人送申請
  await login(file, V); await login(file, R);
  // 4. 管理員：鈴鐺
  const a = await open(file, JAY);
  s = await state(a);
  check(`${label} 管理員：看到鈴鐺「待審核 3 筆」和管理按鈕`, s, v => v.adminBtn && v.bell === '3');
  await a.click('#req-bell');
  await a.waitForSelector('.req-row');
  check(`${label} 點鈴鐺 → 打開管理頁，列出 3 筆待審核`, await a.locator('.req-row[data-status="pending"]').count(), 3);
  const row = (email) => a.locator('.req-row', {hasText: email});
  // 設為員工
  await row(X).locator('button', {hasText: '設為員工'}).click();
  await a.click('#req-confirm'); await a.waitForTimeout(300);
  check(`${label} 設為員工沒勾倉庫 → 擋下`, {d: a.dialogs.at(-1), u: !!(await get('hub_settings/users'))[X]}, v => /至少勾選一個/.test(v.d) && !v.u);
  await row(X).locator('span', {hasText: '汐止倉'}).click();
  await a.click('#req-confirm'); await a.waitForTimeout(600);
  check(`${label} 設為員工 → 進名單（汐止倉）、申請 approved`, {u: (await get('hub_settings/users'))[X], r: (await get(`hub_access_requests/${X}`)).status}, v => v.u && v.u.warehouses.join() === '汐止倉' && v.u.name === 'newbie 測試' && v.r === 'approved');
  s = await login(file, X);
  check(`${label} 新員工登入 → 員工畫面`, s, v => v.appVisible && v.systems.length > 5 && !v.visitorTag);
  // 設為訪客（勾播種）
  await row(V).locator('button', {hasText: '設為訪客'}).click();
  await row(V).locator('span', {hasText: '播種配貨'}).click();
  await a.click('#req-confirm'); await a.waitForTimeout(600);
  check(`${label} 設為訪客（播種）→ 申請 guest、systems=[seeding]、不進名單`, {r: await get(`hub_access_requests/${V}`), u: !!(await get('hub_settings/users'))[V]}, v => v.r.status === 'guest' && v.r.systems.join() === 'seeding' && !v.u);
  s = await login(file, V);
  check(`${label} 訪客登入：只看到播種、標示訪客、沒有管理按鈕和鈴鐺`, s, v => v.appVisible && v.systems.join() === '播種配貨' && v.visitorTag && !v.adminBtn && v.bell === null);
  // 取消勾選播種
  await a.evaluate(() => openAdmin()); await a.waitForTimeout(500);
  await row(V).locator('span', {hasText: '播種配貨'}).click(); await a.waitForTimeout(500);
  check(`${label} 訪客取消勾播種 → systems 空`, (await get(`hub_access_requests/${V}`)).systems, v => v.length === 0);
  s = await login(file, V);
  check(`${label} 訪客沒勾系統 → 顯示「管理員還沒開放系統」`, s, v => v.visitorTag && v.visitorEmpty && v.systems.length === 0);
  // 拒絕
  await row(R).locator('button', {hasText: '拒絕'}).click(); await a.waitForTimeout(600);
  check(`${label} 拒絕 → 申請 rejected`, (await get(`hub_access_requests/${R}`)).status, 'rejected');
  s = await login(file, R);
  check(`${label} 被拒絕的人登入 → 顯示沒有開通、申請沒被改回 pending`, {s: s.notActivated, r: (await get(`hub_access_requests/${R}`)).status}, v => v.s === 'rejected' && v.r === 'rejected');
  // 訪客轉員工
  await a.evaluate(() => openAdmin()); await a.waitForTimeout(500);
  await row(V).locator('button', {hasText: '轉成員工'}).click();
  await row(V).locator('span', {hasText: '東門倉'}).click();
  await a.click('#req-confirm'); await a.waitForTimeout(600);
  s = await login(file, V);
  check(`${label} 訪客轉員工 → 登入變員工畫面`, {s, u: (await get('hub_settings/users'))[V]}, v => v.u && v.u.warehouses.join() === '東門倉' && v.s.appVisible && !v.s.visitorTag && v.s.systems.length > 5);
  // 刪除被拒絕的申請 → 再登入重新變 pending
  await a.evaluate(() => openAdmin()); await a.waitForTimeout(500);
  await a.locator('details summary').click();
  await row(R).locator('span', {hasText: '刪除申請'}).click(); await a.waitForTimeout(600);
  check(`${label} 刪除被拒絕的申請`, await get(`hub_access_requests/${R}`), null);
  s = await login(file, R);
  check(`${label} 刪除後再登入 → 重新送出 pending`, s.notActivated, 'pending');
  // 撤銷訪客
  await a.evaluate(() => openAdmin()); await a.waitForTimeout(500);
  await row(R).locator('button', {hasText: '設為訪客'}).click();
  await row(R).locator('span', {hasText: '播種配貨'}).click();
  await a.click('#req-confirm'); await a.waitForTimeout(600);
  await row(R).locator('button', {hasText: '撤銷'}).click(); await a.waitForTimeout(600);
  s = await login(file, R);
  check(`${label} 撤銷訪客 → 登入顯示沒有開通`, s.notActivated, 'rejected');
  // 移除員工 → 申請一併刪掉 → 再登入重新申請
  const keys = await a.evaluate(() => [...document.querySelectorAll('#user-list > div')].map(d => d.querySelector('span[style*="color:#888"]').innerText));
  await a.evaluate(([i]) => removeUser(i), [keys.indexOf(X)]); await a.waitForTimeout(600);
  check(`${label} 移除員工 → 名單沒了、申請也刪掉、其他人都在`, {u: await get('hub_settings/users'), r: await get(`hub_access_requests/${X}`)}, v => !v.u[X] && v.u[JAY] && v.u[OLD] && v.u[V] && v.r === null);
  s = await login(file, X);
  check(`${label} 被移除的人再登入 → 重新送出 pending`, s.notActivated, 'pending');
  // 手動新增有待審核申請的人 → 申請一併核准
  await a.evaluate(() => openAdmin()); await a.waitForTimeout(500);
  check(`${label} 鈴鐺更新為 1 筆`, (await state(a)).bell, '1');
  await a.fill('#new-user-email', X); await a.fill('#new-user-name', '手動');
  await a.click('#new-user-wh span:nth-child(5)');
  await a.evaluate(() => addUser()); await a.waitForTimeout(800);
  check(`${label} 手動新增有申請的人 → 申請 approved、鈴鐺消失`, {r: (await get(`hub_access_requests/${X}`)).status, bell: (await state(a)).bell}, v => v.r === 'approved' && v.bell === null);
  await a.context().close();
  await e.cleanup();
}
check('整個過程沒有 JS 錯誤', errors, v => v.length === 0);
console.log(`\n通過 ${pass}、不符預期 ${fail}`);
await browser.close(); server.close();
process.exit(fail ? 1 : 0);
