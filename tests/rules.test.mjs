// 測 firestore.rules（名單規則＋訪客）。用法：
//   npx firebase emulators:exec --only firestore --project demo-seeding "node tests/rules.test.mjs firestore.rules"
//   port 跟著模擬器（FIRESTORE_EMULATOR_HOST），8080 被佔時在 firebase.json 改 port 即可。2026-11-30 模擬器實跑 69 項全過。
import {initializeTestEnvironment, assertSucceeds, assertFails} from '@firebase/rules-unit-testing';
import {doc, getDoc, setDoc, updateDoc, deleteDoc, addDoc, collection, getDocs, query, where} from 'firebase/firestore';
import {readFileSync} from 'fs';

const env = await initializeTestEnvironment({projectId: 'demo-seeding', firestore: {rules: readFileSync(process.argv[2], 'utf8'), host: '127.0.0.1', port: Number((process.env.FIRESTORE_EMULATOR_HOST || ':8080').split(':').pop())}});
await env.withSecurityRulesDisabled(async c => {
  const db = c.firestore();
  // 員工 a（小寫 key）、員工 Up（舊的原始大小寫 key）；管理員 boss（不在 users 名單，只在 admins）
  await setDoc(doc(db, 'hub_settings/users'), {'a@x.com': {name: 'A', warehouses: ['汐止倉']}, 'Up@x.com': {name: 'Up', warehouses: ['東門倉']}});
  await setDoc(doc(db, 'hub_settings/global'), {admins: ['boss@x.com']});
  await setDoc(doc(db, 'hub_notices/n1'), {title: '公告'});
  await setDoc(doc(db, 'billing/b1'), {amount: 100});
  await setDoc(doc(db, 'seeding_tasks/t1'), {name: 'T1', wh: '汐止倉', status: 'open'});
  await setDoc(doc(db, 'seeding_tasks/t1/rounds/001'), {no: 1, placed: {}, flags: {}, checked: {}});
  await setDoc(doc(db, 'seeding_tasks/t1/log/l1'), {type: 'x'});
  await setDoc(doc(db, 'seeding_invites/CODE1'), {taskId: 't1', active: true});
  await setDoc(doc(db, 'seeding_locations/汐止倉__A'), {wh: '汐止倉', skus: ['1'], locs: ['A142']});
  await setDoc(doc(db, 'storage_units/u1'), {size: 1});
  // 訪客：v（可看播種）、v2（什麼都沒勾）；待審核 p；被拒絕 r
  await setDoc(doc(db, 'hub_access_requests/v@x.com'), {email: 'v@x.com', name: 'V', status: 'guest', systems: ['seeding'], at: 1});
  await setDoc(doc(db, 'hub_access_requests/v2@x.com'), {email: 'v2@x.com', name: 'V2', status: 'guest', systems: [], at: 1});
  await setDoc(doc(db, 'hub_access_requests/p@x.com'), {email: 'p@x.com', name: 'P', status: 'pending', at: 1});
  await setDoc(doc(db, 'hub_access_requests/r@x.com'), {email: 'r@x.com', name: 'R', status: 'rejected', at: 1});
});
const g = (uid, email, verified = true) => env.authenticatedContext(uid, {email, email_verified: verified, firebase: {sign_in_provider: 'google.com'}}).firestore();
const staff = g('s1', 'a@x.com'), upper = g('s2', 'Up@x.com'), boss = g('b1', 'boss@x.com');
const stranger = g('x1', 'x@x.com'), unverified = g('s3', 'a@x.com', false);
const visitor = g('v1', 'v@x.com'), visitor2 = g('v2', 'v2@x.com'), pending = g('p1', 'p@x.com'), rejected = g('r1', 'r@x.com');
const anon = env.authenticatedContext('anon1', {firebase: {sign_in_provider: 'anonymous'}}).firestore();
const nobody = env.unauthenticatedContext().firestore();

let pass = 0, fail = 0;
const t = async (name, ok, p) => { try{ await (ok ? assertSucceeds(p) : assertFails(p)); pass++; console.log('✓', name); }catch(e){ fail++; console.log('✗', name, '—', e.message.split('\n')[0]); } };

// ── 員工：照常讀寫
await t('員工 讀帳務', true, getDoc(doc(staff, 'billing/b1')));
await t('員工 寫帳務', true, setDoc(doc(staff, 'billing/b2'), {x: 1}));
await t('員工 讀播種任務', true, getDocs(collection(staff, 'seeding_tasks')));
await t('員工 寫播種波次', true, updateDoc(doc(staff, 'seeding_tasks/t1/rounds/001'), {'placed.1_0': {by: 'a', at: 1}}));
await t('員工 讀 Hub 名單', true, getDoc(doc(staff, 'hub_settings/users')));
await t('員工 改 Hub 名單（不是管理員）', false, setDoc(doc(staff, 'hub_settings/users'), {'a@x.com': {name: 'A', warehouses: ['汐止倉', '東門倉']}}, {merge: true}));
await t('員工 改全域設定（把自己設管理員）', false, setDoc(doc(staff, 'hub_settings/global'), {admins: ['a@x.com']}, {merge: true}));
await t('員工（原始大小寫 key）讀帳務', true, getDoc(doc(upper, 'billing/b1')));
await t('員工 email 未驗證', false, getDoc(doc(unverified, 'billing/b1')));
// ── 管理員
await t('管理員（不在 users 名單）讀帳務', true, getDoc(doc(boss, 'billing/b1')));
await t('管理員 改 Hub 名單', true, setDoc(doc(boss, 'hub_settings/users'), {'n@x.com': {name: 'N', warehouses: ['汐止倉']}}, {merge: true}));
await t('管理員 列出開通申請', true, getDocs(collection(boss, 'hub_access_requests')));
await t('管理員 核准為訪客', true, updateDoc(doc(boss, 'hub_access_requests/p@x.com'), {status: 'guest', systems: [], decidedBy: 'boss@x.com'}));
await updateDoc(doc(boss, 'hub_access_requests/p@x.com'), {status: 'pending'});
// ── 目前倉庫
await t('員工 存自己的倉庫（有的倉）', true, setDoc(doc(staff, 'hub_user_prefs/a@x.com'), {wh: '汐止倉', at: 1, by: 'seeding'}));
await t('員工 存自己的倉庫（沒有的倉）', false, setDoc(doc(staff, 'hub_user_prefs/a@x.com'), {wh: '東門倉', at: 1, by: 'seeding'}));
await t('員工（原始大小寫 key）存自己有的倉', true, setDoc(doc(upper, 'hub_user_prefs/up@x.com'), {wh: '東門倉', at: 1}));
await t('員工 改別人的倉庫', false, setDoc(doc(staff, 'hub_user_prefs/up@x.com'), {wh: '汐止倉', at: 1}));
await t('員工 讀別人的倉庫', false, getDoc(doc(staff, 'hub_user_prefs/up@x.com')));
await t('管理員 存任一倉', true, setDoc(doc(boss, 'hub_user_prefs/boss@x.com'), {wh: '中和倉', at: 1}));
// ── 陌生人（不在名單、沒申請）
await t('陌生人 讀帳務', false, getDoc(doc(stranger, 'billing/b1')));
await t('陌生人 讀 Hub 名單', false, getDoc(doc(stranger, 'hub_settings/users')));
await t('陌生人 把自己加進名單', false, setDoc(doc(stranger, 'hub_settings/users'), {'x@x.com': {name: 'X', warehouses: ['汐止倉']}}, {merge: true}));
await t('陌生人 讀播種任務', false, getDocs(collection(stranger, 'seeding_tasks')));
await t('陌生人 讀公告', false, getDocs(collection(stranger, 'hub_notices')));
await t('陌生人 送開通申請：自己申請自己的人', false, setDoc(doc(stranger, 'hub_access_requests/x@x.com'), {email: 'x@x.com', name: 'X', status: 'guest', at: 1}));
await t('陌生人 送開通申請：幫別人', false, setDoc(doc(stranger, 'hub_access_requests/y@x.com'), {email: 'y@x.com', name: 'X', status: 'pending', at: 1}));
await t('陌生人 送開通申請：多塞欄位', false, setDoc(doc(stranger, 'hub_access_requests/x@x.com'), {email: 'x@x.com', name: 'X', status: 'pending', at: 1, systems: ['seeding']}));
await t('陌生人 送開通申請：正確', true, setDoc(doc(stranger, 'hub_access_requests/x@x.com'), {email: 'x@x.com', name: 'X', status: 'pending', at: 1}));
await t('陌生人 讀自己的申請', true, getDoc(doc(stranger, 'hub_access_requests/x@x.com')));
await t('陌生人 把自己的申請改成訪客', false, updateDoc(doc(stranger, 'hub_access_requests/x@x.com'), {status: 'guest', systems: ['seeding']}));
await t('陌生人 列出所有申請', false, getDocs(collection(stranger, 'hub_access_requests')));
await t('陌生人 讀別人的申請', false, getDoc(doc(stranger, 'hub_access_requests/v@x.com')));
await t('陌生人 寫通知給管理員', false, addDoc(collection(stranger, 'hub_notifications'), {toEmail: 'boss@x.com', title: 'spam'}));
// ── 待審核、被拒絕：和陌生人一樣什麼都看不到
await t('待審核 讀播種任務', false, getDocs(collection(pending, 'seeding_tasks')));
await t('待審核 讀 Hub 全域設定', false, getDoc(doc(pending, 'hub_settings/global')));
await t('被拒絕 讀播種任務', false, getDocs(collection(rejected, 'seeding_tasks')));
await t('被拒絕 再送一次申請（覆蓋）', false, setDoc(doc(rejected, 'hub_access_requests/r@x.com'), {email: 'r@x.com', name: 'R', status: 'pending', at: 2}));
// ── 訪客（勾了播種）
await t('訪客 讀播種任務', true, getDocs(collection(visitor, 'seeding_tasks')));
await t('訪客 讀波次', true, getDocs(collection(visitor, 'seeding_tasks/t1/rounds')));
await t('訪客 讀異動紀錄', true, getDocs(collection(visitor, 'seeding_tasks/t1/log')));
await t('訪客 讀位置表', true, getDocs(collection(visitor, 'seeding_locations')));
await t('訪客 讀位置修正', true, getDocs(collection(visitor, 'seeding_loc_fixes')));
await t('訪客 讀播種設定', true, getDoc(doc(visitor, 'seeding_settings/config')));
await t('訪客 寫播種波次', false, updateDoc(doc(visitor, 'seeding_tasks/t1/rounds/001'), {'placed.2_0': {by: 'v', at: 1}}));
await t('訪客 改任務', false, updateDoc(doc(visitor, 'seeding_tasks/t1'), {status: 'closed'}));
await t('訪客 建任務', false, setDoc(doc(visitor, 'seeding_tasks/t9'), {name: 'x'}));
await t('訪客 寫異動紀錄', false, addDoc(collection(visitor, 'seeding_tasks/t1/log'), {type: 'x'}));
await t('訪客 回報位置不對', false, addDoc(collection(visitor, 'seeding_loc_fixes'), {wh: '汐止倉', status: 'open'}));
await t('訪客 讀臨時人員邀請碼', false, getDoc(doc(visitor, 'seeding_invites/CODE1')));
await t('訪客 讀帳務（沒勾）', false, getDoc(doc(visitor, 'billing/b1')));
await t('訪客 讀 Hub 名單', false, getDoc(doc(visitor, 'hub_settings/users')));
await t('訪客 讀 Hub 全域設定', true, getDoc(doc(visitor, 'hub_settings/global')));
await t('訪客 改 Hub 全域設定', false, setDoc(doc(visitor, 'hub_settings/global'), {admins: ['v@x.com']}));
await t('訪客 讀公告', true, getDocs(collection(visitor, 'hub_notices')));
await t('訪客 把自己的系統加上帳務', false, updateDoc(doc(visitor, 'hub_access_requests/v@x.com'), {systems: ['seeding', 'billing']}));
await t('訪客 讀自己的倉庫選擇', true, getDoc(doc(visitor, 'hub_user_prefs/v@x.com')));
await t('訪客 存倉庫選擇', false, setDoc(doc(visitor, 'hub_user_prefs/v@x.com'), {wh: '汐止倉', at: 1}));
// ── 訪客（什麼都沒勾）
await t('訪客(沒勾) 讀播種任務', false, getDocs(collection(visitor2, 'seeding_tasks')));
await t('訪客(沒勾) 讀公告', true, getDocs(collection(visitor2, 'hub_notices')));
// ── 管理員把訪客轉為員工：加進名單後，馬上有員工權限
await setDoc(doc(boss, 'hub_settings/users'), {'v2@x.com': {name: 'V2', warehouses: ['汐止倉']}}, {merge: true});
await updateDoc(doc(boss, 'hub_access_requests/v2@x.com'), {status: 'approved'});
await t('轉員工後 寫帳務', true, setDoc(doc(visitor2, 'billing/b3'), {x: 1}));
// ── 撤銷訪客：狀態改掉就立刻失效
await updateDoc(doc(boss, 'hub_access_requests/v@x.com'), {status: 'rejected'});
await t('撤銷後 訪客 讀播種任務', false, getDocs(collection(visitor, 'seeding_tasks')));
// ── 心茶 B2B 工作程式（b2c-start.js 用 firebase-key.json 簽自訂登入憑證，登入禮盒網頁；帳號不在 Hub 名單）
//    2026-12-02：名單規則發布後禮盒網頁讀不到資料（Missing or insufficient permissions），補專用規則
const worker = env.authenticatedContext('xintea-b2b-worker', {email: 'xintea-b2b-worker@ezfun-warehouse-billing.firebaseapp.com', email_verified: true, firebase: {sign_in_provider: 'custom'}}).firestore();
const fakeWorker = env.authenticatedContext('other-custom', {email: 'xintea-b2b-worker@ezfun-warehouse-billing.firebaseapp.com', email_verified: true, firebase: {sign_in_provider: 'custom'}}).firestore();
await t('工作程式 讀禮盒設定', true, getDoc(doc(worker, 'xintea_giftbox/k1')));
await t('工作程式 寫禮盒設定', true, setDoc(doc(worker, 'xintea_giftbox/k1'), {value: '1'}));
await t('工作程式 列出禮盒快照', true, getDocs(collection(worker, 'xintea_giftbox_snaps')));
await t('工作程式 寫禮盒快照明細', true, setDoc(doc(worker, 'xintea_giftbox_snaps/s1/chunks/0'), {n: 0, json: '[]'}));
await t('工作程式 刪禮盒快照明細', true, deleteDoc(doc(worker, 'xintea_giftbox_snaps/s1/chunks/0')));
await t('工作程式 讀帳務（不是禮盒）', false, getDoc(doc(worker, 'billing/b1')));
await t('工作程式 讀 Hub 名單', false, getDoc(doc(worker, 'hub_settings/users')));
await t('其他自訂登入帳號 讀禮盒', false, getDoc(doc(fakeWorker, 'xintea_giftbox/k1')));
await t('名單外 Gmail 讀禮盒', false, getDoc(doc(stranger, 'xintea_giftbox/k1')));
await t('員工 讀禮盒（照常）', true, getDoc(doc(staff, 'xintea_giftbox/k1')));
// ── 匿名、沒登入、臨時人員：原本的規則不變
await t('沒登入 讀空櫃', true, getDoc(doc(nobody, 'storage_units/u1')));
await t('沒登入 送預約', true, addDoc(collection(nobody, 'storage_bookings'), {unitId: 'u1', name: 'n', phone: 'p', email: 'e', startDate: 'd'}));
await t('沒登入 讀帳務', false, getDoc(doc(nobody, 'billing/b1')));
await t('匿名 讀帳務', false, getDoc(doc(anon, 'billing/b1')));
await t('匿名 送開通申請', false, setDoc(doc(anon, 'hub_access_requests/x@x.com'), {email: 'x@x.com', name: 'X', status: 'pending', at: 1}));
await t('匿名 報到', true, setDoc(doc(anon, 'seeding_guests/anon1'), {taskId: 't1', code: 'CODE1', name: '王小明', at: 1}));
await t('臨時 讀任務 t1', true, getDoc(doc(anon, 'seeding_tasks/t1')));
await t('臨時 記錄播種', true, updateDoc(doc(anon, 'seeding_tasks/t1/rounds/001'), {'placed.9_0': {by: 'guest', at: 1}}));

console.log(`\n${pass} 通過，${fail} 失敗`);
await env.cleanup();
process.exit(fail ? 1 : 0);
