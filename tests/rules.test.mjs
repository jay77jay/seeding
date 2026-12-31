// 測 firestore.rules（名單規則＋訪客）。用法：
//   npx firebase emulators:exec --only firestore --project demo-seeding "node tests/rules.test.mjs firestore.rules"
//   port 跟著模擬器（FIRESTORE_EMULATOR_HOST），8080 被佔時在 firebase.json 改 port 即可。2026-11-30 模擬器實跑 69 項全過。
import {initializeTestEnvironment, assertSucceeds, assertFails} from '@firebase/rules-unit-testing';
import {doc, getDoc, setDoc, updateDoc, deleteDoc, addDoc, collection, getDocs, query, where, deleteField} from 'firebase/firestore';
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
// ── 手機推播（2026-12-03）：push_subs 只碰自己的、push_outbox 只能以自己名義新增
const SUB = {email: 'a@x.com', endpoint: 'https://push.example/abc', keys: {p256dh: 'k', auth: 'a'}, topics: ['seeding:汐止倉'], app: 'seeding', ua: 'x', at: 1};
await t('員工 建立自己的訂閱', true, setDoc(doc(staff, 'push_subs/s1'), SUB));
await t('員工 讀自己的訂閱', true, getDoc(doc(staff, 'push_subs/s1')));
await t('員工 改自己的訂閱（換倉庫）', true, setDoc(doc(staff, 'push_subs/s1'), {...SUB, topics: ['seeding:東門倉']}));
await t('員工 用別人的 email 建訂閱', false, setDoc(doc(staff, 'push_subs/s2'), {...SUB, email: 'up@x.com'}));
await t('員工 訂閱多塞欄位', false, setDoc(doc(staff, 'push_subs/s3'), {...SUB, admin: true}));
await t('員工 訂閱主題超過 10 個', false, setDoc(doc(staff, 'push_subs/s3'), {...SUB, topics: Array.from({length: 11}, (_, i) => 'seeding:' + i)}));
await t('別的員工 讀我的訂閱', false, getDoc(doc(upper, 'push_subs/s1')));
await t('別的員工 列出所有訂閱', false, getDocs(collection(upper, 'push_subs')));
await t('別的員工 刪我的訂閱', false, deleteDoc(doc(upper, 'push_subs/s1')));
await t('同一支手機換別的員工登入（改成自己）', true, setDoc(doc(upper, 'push_subs/s1'), {...SUB, email: 'up@x.com'}));
await t('原本的員工 刪掉已經是別人的訂閱', false, deleteDoc(doc(staff, 'push_subs/s1')));
await t('現在的主人 刪自己的訂閱', true, deleteDoc(doc(upper, 'push_subs/s1')));
await t('陌生人 建訂閱', false, setDoc(doc(stranger, 'push_subs/s4'), {...SUB, email: 'x@x.com'}));
await t('訪客 建訂閱', false, setDoc(doc(visitor, 'push_subs/s4'), {...SUB, email: 'v@x.com'}));
await t('匿名 建訂閱', false, setDoc(doc(anon, 'push_subs/s4'), {...SUB, email: ''}));
const OUT = {topic: 'seeding:汐止倉', title: '📦 新播種任務・汐止倉', body: '暮雨｜120 單', url: 'https://jay77jay.github.io/seeding/seeding.html', by: 'a@x.com', byName: 'A', app: 'order-batcher', at: 1};
await t('員工 發通知', true, setDoc(doc(staff, 'push_outbox/o1'), OUT));
await t('員工 看自己發的通知結果', true, getDoc(doc(staff, 'push_outbox/o1')));
await t('員工 冒用別人名義發通知', false, setDoc(doc(staff, 'push_outbox/o2'), {...OUT, by: 'up@x.com'}));
await t('員工 發通知多塞欄位', false, setDoc(doc(staff, 'push_outbox/o2'), {...OUT, status: 'sent'}));
await t('員工 通知標題太長', false, setDoc(doc(staff, 'push_outbox/o2'), {...OUT, title: 'x'.repeat(81)}));
await t('員工 改已發的通知', false, updateDoc(doc(staff, 'push_outbox/o1'), {title: 'y'}));
await t('員工 刪已發的通知', false, deleteDoc(doc(staff, 'push_outbox/o1')));
await t('別的員工 看我發的通知', false, getDoc(doc(upper, 'push_outbox/o1')));
await t('陌生人 發通知', false, setDoc(doc(stranger, 'push_outbox/o3'), {...OUT, by: 'x@x.com'}));
await t('訪客 發通知', false, setDoc(doc(visitor, 'push_outbox/o3'), {...OUT, by: 'v@x.com'}));
await t('員工 讀發送次數表', false, getDoc(doc(staff, 'push_rate/a@x.com')));
await t('員工 改發送次數表', false, setDoc(doc(staff, 'push_rate/a@x.com'), {win: 1, n: 0}));
// ── 匿名、沒登入、臨時人員：原本的規則不變
await t('沒登入 讀空櫃', true, getDoc(doc(nobody, 'storage_units/u1')));
await t('沒登入 送預約', true, addDoc(collection(nobody, 'storage_bookings'), {unitId: 'u1', name: 'n', phone: 'p', email: 'e', startDate: 'd'}));
await t('沒登入 讀帳務', false, getDoc(doc(nobody, 'billing/b1')));
await t('匿名 讀帳務', false, getDoc(doc(anon, 'billing/b1')));
await t('匿名 送開通申請', false, setDoc(doc(anon, 'hub_access_requests/x@x.com'), {email: 'x@x.com', name: 'X', status: 'pending', at: 1}));
await t('匿名 報到', true, setDoc(doc(anon, 'seeding_guests/anon1'), {taskId: 't1', code: 'CODE1', name: '王小明', at: 1}));
await t('臨時 讀任務 t1', true, getDoc(doc(anon, 'seeding_tasks/t1')));
// ── 臨時人員在批次（kind:'batch'）只能檢查包裝（2026-12-30）；散單照舊可以撿貨、處理問題
await env.withSecurityRulesDisabled(async c => {
  const db = c.firestore(), cx = {type: 'cancel', by: 'a@x.com', at: 1}, sh = {type: 'short', by: 'a@x.com', at: 1};
  await setDoc(doc(db, 'seeding_tasks/t1/rounds/b001'), {kind: 'batch', no: 1, n: 9, list: '[]', picked: {start: {by: 'a@x.com'}}, placed: {}, checked: {}, issues: {'5': sh, '6': cx}});
  await setDoc(doc(db, 'seeding_tasks/t1/rounds/b002'), {kind: 'batch', no: 2, n: 9, list: '[]'});   // 還沒有任何紀錄的批次
  await setDoc(doc(db, 'seeding_tasks/t1/rounds/002'), {no: 2, issues: {'3': sh}});
});
const B1 = () => doc(anon, 'seeding_tasks/t1/rounds/b001'), IS = (type, x = {}) => ({type, note: '', seq: 7, by: 'guest:anon1', byName: '王小明（臨時）', at: 1, ...x});
await t('臨時 批次開始包裝', true, updateDoc(B1(), {'placed.start': {by: 'guest:anon1', at: 1}}));
await t('臨時 批次記斷點', true, updateDoc(B1(), {'placed.cp_1': {from: 1, to: 3, by: 'guest:anon1', at: 1}}));
await t('臨時 批次包裝完成', true, updateDoc(B1(), {'checked.done': {by: 'guest:anon1', at: 1}}));
await t('臨時 批次取消完成', true, updateDoc(B1(), {'checked.done': deleteField()}));
await t('臨時 批次回報缺件', true, updateDoc(B1(), {'issues.7': IS('short'), issueKey: '7'}));
await t('臨時 批次更新同一筆', true, updateDoc(B1(), {'issues.7': IS('wrong'), issueKey: '7'}));
await t('臨時 批次再回報另一筆', true, updateDoc(B1(), {'issues.8': IS('extra'), issueKey: '8'}));
await t('臨時 批次回報整批缺 N 份', true, updateDoc(B1(), {'issues.all': IS('short', {n: 2}), issueKey: 'all'}));
await t('臨時 批次更新同仁回報的那筆', true, updateDoc(B1(), {'issues.5': IS('short'), issueKey: '5'}));
await t('臨時 還沒有問題紀錄的批次回報', true, updateDoc(doc(anon, 'seeding_tasks/t1/rounds/b002'), {'issues.1': IS('other'), issueKey: '1'}));
await t('臨時 批次按撿好了', false, updateDoc(B1(), {'picked.done': {by: 'guest:anon1', at: 1}}));
await t('臨時 批次改貨放哪裡', false, updateDoc(B1(), {'picked.place': {text: 'x'}}));
await t('臨時 批次取消別人的撿貨', false, updateDoc(B1(), {'picked.start': deleteField()}));
await t('臨時 批次按已處理', false, updateDoc(B1(), {'issues.5.solved': {by: 'guest:anon1', at: 1}, issueKey: '5'}));
await t('臨時 批次按已處理（不帶 issueKey）', false, updateDoc(B1(), {'issues.5.solved': {by: 'guest:anon1', at: 1}}));
await t('臨時 批次標取消', false, updateDoc(B1(), {'issues.9': IS('cancel'), issueKey: '9'}));
await t('臨時 批次把取消改成缺件', false, updateDoc(B1(), {'issues.6': IS('short'), issueKey: '6'}));
await t('臨時 批次刪掉問題', false, updateDoc(B1(), {'issues.5': deleteField(), issueKey: '5'}));
await t('臨時 批次夾帶改另一筆', false, updateDoc(B1(), {'issues.7': IS('short', {at: 9}), 'issues.6': IS('short'), issueKey: '7'}));
await t('臨時 批次冒用同仁名義回報', false, updateDoc(B1(), {'issues.9': IS('short', {by: 'a@x.com'}), issueKey: '9'}));
await t('臨時 批次改成不是批次', false, updateDoc(B1(), {kind: 'x'}));
// 開放撿貨（seeding_guests.canPick）：anon2 另外報到
const an2 = env.authenticatedContext('pick2', {firebase: {sign_in_provider: 'anonymous'}}).firestore(), P1 = r => doc(an2, 'seeding_tasks/t1/rounds/' + r), me2 = {by: 'guest:pick2', byName: '小李（臨時）', at: 1}, G2 = doc(an2, 'seeding_guests/pick2');
await env.withSecurityRulesDisabled(async c => { const db = c.firestore(); for(const id of ['p1', 'p2']) await setDoc(doc(db, 'seeding_tasks/t1/rounds/' + id), {kind: 'batch', no: 5, n: 9, list: '[]'});
  await setDoc(doc(db, 'seeding_tasks/t1/rounds/p3'), {kind: 'batch', no: 6, n: 9, list: '[]', picked: {start: {by: 'a@x.com', at: 1}, open: {by: 'a@x.com', at: 1}}}); });
await t('臨時 報到時自己寫 canPick', false, setDoc(G2, {taskId: 't1', code: 'CODE1', name: '小李', at: 1, canPick: true}));
await t('臨時 正常報到', true, setDoc(G2, {taskId: 't1', code: 'CODE1', name: '小李', at: 1}));
await t('臨時 自己把 canPick 打開', false, updateDoc(G2, {canPick: true}));
await t('臨時 沒開放：撿貨', false, updateDoc(P1('p1'), {'picked.start': me2}));
await t('訪客 幫臨時人員開放撿貨', false, updateDoc(doc(visitor, 'seeding_guests/pick2'), {canPick: true}));
await t('員工 開放撿貨', true, updateDoc(doc(staff, 'seeding_guests/pick2'), {canPick: true, pickBy: 'a@x.com', pickAt: 1}));
await t('臨時 開放後：讀自己的報到資料', true, getDoc(G2));
await t('臨時 開放後：我來撿', true, updateDoc(P1('p1'), {'picked.start': me2}));
await t('臨時 開放後：先開放包裝', true, updateDoc(P1('p1'), {'picked.open': me2}));
await t('臨時 開放後：填貨放哪裡', true, updateDoc(P1('p1'), {'picked.place': {text: '3 號', ...me2}}));
await t('臨時 開放後：撿好了', true, updateDoc(P1('p1'), {'picked.done': me2}));
await t('臨時 開放後：取消自己的撿好', true, updateDoc(P1('p1'), {'picked.done': deleteField()}));
await t('臨時 開放後：放回待撿貨', true, updateDoc(P1('p1'), {'picked.start': deleteField(), 'picked.open': deleteField()}));
await t('臨時 開放後：都我做', true, updateDoc(P1('p2'), {'picked.start': me2, 'picked.done': {...me2, solo: true}, 'placed.start': me2}));
await t('臨時 開放後：取消別人的撿貨', false, updateDoc(P1('p3'), {'picked.start': deleteField()}));
await t('臨時 開放後：蓋掉別人的撿貨', false, updateDoc(P1('p3'), {'picked.start': me2}));
await t('臨時 開放後：取消別人的先開放包裝', false, updateDoc(P1('p3'), {'picked.open': deleteField()}));
await t('臨時 開放後：冒用同仁名義', false, updateDoc(P1('p1'), {'picked.start': {by: 'a@x.com', at: 1}}));
await t('臨時 開放後：一起撿別人的批次', true, updateDoc(P1('p3'), {'picked.hp_pick2': {...me2, over: 'a@x.com', overName: '甲'}}));
await t('臨時 開放後：加入後按撿好了', true, updateDoc(P1('p3'), {'picked.done': me2}));
await t('臨時 開放後：取消自己的加入', true, updateDoc(P1('p3'), {'picked.hp_pick2': deleteField()}));
await t('臨時 開放後：用別人的格子加入', false, updateDoc(P1('p3'), {'picked.hp_other': me2}));
await t('臨時 開放後：自己的格子冒用別人', false, updateDoc(P1('p3'), {'picked.hp_pick2': {by: 'a@x.com', at: 1}}));
await t('臨時 沒開放：加入撿貨', false, updateDoc(doc(anon, 'seeding_tasks/t1/rounds/p3'), {'picked.hp_anon1': {by: 'guest:anon1', at: 1}}));
await t('員工 加入撿貨', true, updateDoc(doc(staff, 'seeding_tasks/t1/rounds/p3'), {'picked.hp_abc': {by: 'a@x.com', at: 1}}));
await t('臨時 蓋掉同仁的加入', false, updateDoc(P1('p3'), {'picked.hp_abc': me2}));
await t('臨時 包裝：從這一單開始做', true, updateDoc(doc(anon, 'seeding_tasks/t1/rounds/p3'), {'placed.sg_1_a': {from: 3, by: 'guest:anon1', at: 1}}));
await t('臨時 開放後：標取消還是不行', false, updateDoc(P1('p1'), {'issues.1': {type: 'cancel', ...me2}, issueKey: '1'}));
await t('臨時 開放後：按已處理還是不行', false, updateDoc(P1('p1'), {'issues.1': {type: 'short', ...me2, solved: me2}, issueKey: '1'}));
await t('臨時 別人開放，沒開放的還是不能撿', false, updateDoc(doc(anon, 'seeding_tasks/t1/rounds/p1'), {'picked.start': {by: 'guest:anon1', at: 1}}));
await t('員工 關閉撿貨', true, updateDoc(doc(staff, 'seeding_guests/pick2'), {canPick: false}));
await t('臨時 關閉後：加入撿貨', false, updateDoc(P1('p3'), {'picked.hp_pick2': me2}));
await t('臨時 關閉後：撿貨', false, updateDoc(P1('p1'), {'picked.start': me2}));
await t('臨時 關閉後：照常包裝', true, updateDoc(P1('p1'), {'placed.start': me2}));
await t('臨時 散單撿貨', true, updateDoc(doc(anon, 'seeding_tasks/t1/rounds/002'), {'picked.3_0': {by: 'guest:anon1', at: 1}}));
await t('臨時 散單處理問題', true, updateDoc(doc(anon, 'seeding_tasks/t1/rounds/002'), {'issues.3.solved': {outcome: 'ship', by: 'guest:anon1', at: 1}}));
await t('員工 批次按撿好了', true, updateDoc(doc(staff, 'seeding_tasks/t1/rounds/b001'), {'picked.done': {by: 'a@x.com', at: 1}}));
await t('員工 批次按已處理', true, updateDoc(doc(staff, 'seeding_tasks/t1/rounds/b001'), {'issues.5.solved': {by: 'a@x.com', at: 1}}));
await t('員工 批次標取消', true, updateDoc(doc(staff, 'seeding_tasks/t1/rounds/b001'), {'issues.9': {type: 'cancel', by: 'a@x.com', at: 1}}));
await t('臨時 記錄播種', true, updateDoc(doc(anon, 'seeding_tasks/t1/rounds/001'), {'placed.9_0': {by: 'guest', at: 1}}));

// ── 包材紀錄（2026-12-09）：員工填、登記人（名單或超級管理員）登記後鎖定、不能刪；名單只有超級管理員能改
const reg = g('rg1', 'reg@x.com');
await env.withSecurityRulesDisabled(async c => {
  const db = c.firestore();
  await setDoc(doc(db, 'hub_settings/users'), {'reg@x.com': {name: 'Reg', warehouses: ['汐止倉']}}, {merge: true});
  await setDoc(doc(db, 'hub_access_requests/v@x.com'), {email: 'v@x.com', name: 'V', status: 'guest', systems: ['seeding'], at: 1});   // 前面撤銷過，這裡恢復成可看播種的訪客
});
const PK = {taskId: 'pt1', taskName: 'T', wh: '汐止倉', status: 'open', entries: {e1: {ship: '超商', items: {boxM: 3}, by: 'a@x.com', at: 1}}};
await t('員工 建包材紀錄', true, setDoc(doc(staff, 'pack_records/pt1'), PK));
await t('員工 建包材紀錄（taskId 對不上）', false, setDoc(doc(staff, 'pack_records/pt2'), {...PK, taskId: 'zz'}));
await t('員工 建包材紀錄直接設已登記', false, setDoc(doc(staff, 'pack_records/pt3'), {...PK, taskId: 'pt3', status: 'registered'}));
await t('員工 加一筆', true, setDoc(doc(staff, 'pack_records/pt1'), {taskId: 'pt1', status: 'open', entries: {e2: {ship: '宅配', items: {boxL: 1}}}}, {mergeFields: ['taskId', 'status', 'entries.e2']}));
await t('員工 自己標成已登記', false, updateDoc(doc(staff, 'pack_records/pt1'), {status: 'registered'}));
await t('員工 改登記人名單', false, setDoc(doc(staff, 'pack_settings/config'), {registrars: ['a@x.com']}));
await t('員工 讀登記人名單（還沒建）', true, getDoc(doc(staff, 'pack_settings/config')));
await t('名單外的人 登記', false, updateDoc(doc(reg, 'pack_records/pt1'), {status: 'registered'}));
await t('超級管理員 設登記人名單', true, setDoc(doc(boss, 'pack_settings/config'), {registrars: ['reg@x.com']}));
await t('登記人 標成已登記', true, updateDoc(doc(reg, 'pack_records/pt1'), {status: 'registered', registeredBy: 'reg@x.com'}));
await t('員工 改已登記的紀錄', false, setDoc(doc(staff, 'pack_records/pt1'), {taskId: 'pt1', status: 'open', entries: {e3: {ship: '超商', items: {boxS: 1}}}}, {mergeFields: ['taskId', 'status', 'entries.e3']}));
await t('員工 刪已登記紀錄的一筆', false, updateDoc(doc(staff, 'pack_records/pt1'), {'entries.e1': null, status: 'open', taskId: 'pt1'}));
await t('登記人 退回修改', true, updateDoc(doc(reg, 'pack_records/pt1'), {status: 'open'}));
await t('員工 退回後可以再改', true, updateDoc(doc(staff, 'pack_records/pt1'), {'entries.e1.items.boxM': 4, status: 'open', taskId: 'pt1'}));
await t('員工 刪整份包材紀錄', false, deleteDoc(doc(staff, 'pack_records/pt1')));
await t('超級管理員 刪整份包材紀錄', false, deleteDoc(doc(boss, 'pack_records/pt1')));
await t('訪客（可看播種）讀包材紀錄', true, getDoc(doc(visitor, 'pack_records/pt1')));
await t('訪客 寫包材紀錄', false, setDoc(doc(visitor, 'pack_records/pt9'), {...PK, taskId: 'pt9'}));
await t('陌生人 讀包材紀錄', false, getDoc(doc(stranger, 'pack_records/pt1')));
await t('臨時人員 讀包材紀錄', false, getDoc(doc(anon, 'pack_records/pt1')));
await t('員工 列出待登記', true, getDocs(query(collection(staff, 'pack_records'), where('status', '==', 'open'))));

// ── 線上點貨訪客（goods-count）
await env.withSecurityRulesDisabled(async c => {
  const db = c.firestore();
  for(const p of ['p1', 'p2']) await setDoc(doc(db, 'count_projects/' + p), {name: p, closed: false, need: {A: 10, 'B-1': 0}});
  await setDoc(doc(db, 'count_projects/p1/assets/photos'), {p: {}});
  await setDoc(doc(db, 'count_projects/p1/entries/staff1'), {sku: 'A', qty: 3, by: 's1', byName: 'A', at: 1, void: false});
  await setDoc(doc(db, 'count_invites/GC1'), {pid: 'p1', active: true});
  await setDoc(doc(db, 'count_invites/GC2'), {pid: 'p2', active: true});
  await setDoc(doc(db, 'count_invites/GOFF'), {pid: 'p1', active: false});
});
const cg = env.authenticatedContext('cg1', {firebase: {sign_in_provider: 'anonymous'}}).firestore();
const CE = {sku: 'A', qty: 5, per: 0, box: 0, loose: 5, memo: '', by: 'cg1', byName: '小明（訪客）', at: 1, void: false};
const E1 = 'count_projects/p1/entries/', CG = 'count_guests/cg1', C1 = {pid: 'p1', code: 'GC1', name: '小明', at: 1};
await t('點貨 員工 讀寫點貨單', true, setDoc(doc(staff, E1 + 's2'), {...CE, by: 's1', byName: 'A'}));
await t('點貨 員工 建邀請碼', true, setDoc(doc(staff, 'count_invites/GC3'), {pid: 'p1', active: true}));
await t('點貨 陌生 Google 帳號 讀點貨單', false, getDoc(doc(stranger, 'count_projects/p1')));
await t('點貨 沒登入 讀點貨單', false, getDoc(doc(nobody, 'count_projects/p1')));
await t('點貨 訪客 報到前讀點貨單', false, getDoc(doc(cg, 'count_projects/p1')));
await t('點貨 訪客 報到前填數量', false, setDoc(doc(cg, E1 + 'x0'), CE));
await t('點貨 訪客 用碼讀邀請', true, getDoc(doc(cg, 'count_invites/GC1')));
await t('點貨 訪客 列出全部邀請碼', false, getDocs(collection(cg, 'count_invites')));
await t('點貨 訪客 用停用的碼報到', false, setDoc(doc(cg, CG), {...C1, code: 'GOFF'}));
await t('點貨 訪客 碼跟點貨單不符', false, setDoc(doc(cg, CG), {...C1, pid: 'p2'}));
await t('點貨 訪客 不存在的碼', false, setDoc(doc(cg, CG), {...C1, code: 'NOPE'}));
await t('點貨 訪客 替別人報到', false, setDoc(doc(cg, 'count_guests/cg9'), C1));
await t('點貨 訪客 沒填名字', false, setDoc(doc(cg, CG), {...C1, name: ''}));
await t('點貨 訪客 報到', true, setDoc(doc(cg, CG), C1));
await t('點貨 訪客 讀自己的點貨單', true, getDoc(doc(cg, 'count_projects/p1')));
await t('點貨 訪客 讀照片', true, getDoc(doc(cg, 'count_projects/p1/assets/photos')));
await t('點貨 訪客 讀紀錄', true, getDocs(collection(cg, 'count_projects/p1/entries')));
await t('點貨 訪客 讀別張點貨單', false, getDoc(doc(cg, 'count_projects/p2')));
await t('點貨 訪客 列出點貨單', false, getDocs(collection(cg, 'count_projects')));
await t('點貨 訪客 改應有數量', false, updateDoc(doc(cg, 'count_projects/p1'), {'need.A': 1}));
await t('點貨 訪客 停用邀請碼', false, updateDoc(doc(cg, 'count_invites/GC1'), {active: false}));
await t('點貨 訪客 填數量', true, setDoc(doc(cg, E1 + 'g1'), CE));
await t('點貨 訪客 冒用別人名字', false, setDoc(doc(cg, E1 + 'g2'), {...CE, byName: 'A'}));
await t('點貨 訪客 冒用別人身分', false, setDoc(doc(cg, E1 + 'g2'), {...CE, by: 's1'}));
await t('點貨 訪客 填負數', false, setDoc(doc(cg, E1 + 'g2'), {...CE, qty: -5}));
await t('點貨 訪客 填不存在的品項', false, setDoc(doc(cg, E1 + 'g2'), {...CE, sku: 'ZZ'}));
await t('點貨 訪客 多塞欄位', false, setDoc(doc(cg, E1 + 'g2'), {...CE, x: 1}));
await t('點貨 訪客 填到別張點貨單', false, setDoc(doc(cg, 'count_projects/p2/entries/g2'), CE));
await t('點貨 訪客 改自己紀錄的數量', false, updateDoc(doc(cg, E1 + 'g1'), {qty: 9}));
await t('點貨 訪客 取消別人的紀錄', false, updateDoc(doc(cg, E1 + 'staff1'), {void: true, voidBy: 'x', voidAt: 1}));
await t('點貨 訪客 刪自己的紀錄', false, deleteDoc(doc(cg, E1 + 'g1')));
await t('點貨 訪客 取消自己的紀錄', true, updateDoc(doc(cg, E1 + 'g1'), {void: true, voidBy: '小明（訪客）', voidAt: 1}));
await t('點貨 訪客 讀帳務', false, getDoc(doc(cg, 'billing/b1')));
await t('點貨 訪客 讀播種任務', false, getDoc(doc(cg, 'seeding_tasks/t1')));
await t('點貨 訪客 讀 Hub 名單', false, getDoc(doc(cg, 'hub_settings/users')));
await updateDoc(doc(staff, 'count_projects/p1'), {closed: true});
await t('點貨 結束後 訪客不能填', false, setDoc(doc(cg, E1 + 'g3'), CE));
await t('點貨 結束後 訪客還能看', true, getDoc(doc(cg, 'count_projects/p1')));
await updateDoc(doc(staff, 'count_projects/p1'), {closed: false});
await updateDoc(doc(staff, 'count_invites/GC1'), {active: false});
await t('點貨 停用後 訪客不能看', false, getDoc(doc(cg, 'count_projects/p1')));
await t('點貨 停用後 訪客不能填', false, setDoc(doc(cg, E1 + 'g4'), CE));
await t('點貨 訪客 換到別張點貨單', true, setDoc(doc(cg, CG), {...C1, pid: 'p2', code: 'GC2', at: 2}));
await t('點貨 訪客 換過去後能看', true, getDoc(doc(cg, 'count_projects/p2')));

// ── 播種客戶進度（seeding_reports）：只有任務發布者和 Hub 管理員
await env.withSecurityRulesDisabled(async c => { const db = c.firestore();
  await setDoc(doc(db, 'hub_settings/users'), {'a@x.com': {name: 'A', warehouses: ['汐止倉']}, 'Up@x.com': {name: 'Up', warehouses: ['東門倉']}});
  await setDoc(doc(db, 'seeding_tasks/pr1'), {name: 'P', wh: '汐止倉', status: 'open', createdBy: 'a@x.com', big: true});
  await setDoc(doc(db, 'seeding_tasks/pr2'), {name: 'P2', wh: '汐止倉', status: 'open', createdBy: 'a@x.com', big: true});
  await setDoc(doc(db, 'seeding_invites/PR'), {taskId: 'pr1', active: true}); await setDoc(doc(db, 'seeding_guests/prg'), {taskId: 'pr1', code: 'PR', name: '臨時', at: 1}); });
const prg = env.authenticatedContext('prg', {firebase: {sign_in_provider: 'anonymous'}}).firestore();
const PR = 'seeding_reports/pr1', PD = {taskId: 'pr1', taskName: 'P', project: '', wh: '汐止倉', owner: 'a@x.com', v: 1, days: {'2026-12-31': {cum: 4}}, hist: [], updatedAt: 1, updatedBy: 'a@x.com'};
await t('進度 臨時人員讀得到自己的任務（對照）', true, getDoc(doc(prg, 'seeding_tasks/pr1')));
await t('進度 還沒有紀錄時可以查', true, getDoc(doc(staff, PR)));
await t('進度 非發布者不能建立', false, setDoc(doc(upper, PR), {...PD, updatedBy: 'up@x.com'}));
await t('進度 非發布者不能把自己寫成 owner', false, setDoc(doc(upper, PR), {...PD, owner: 'up@x.com', updatedBy: 'up@x.com'}));
await t('進度 發布者建立', true, setDoc(doc(staff, PR), PD));
await t('進度 發布者讀', true, getDoc(doc(staff, PR)));
await t('進度 管理員讀', true, getDoc(doc(boss, PR)));
await t('進度 一般員工不能讀', false, getDoc(doc(upper, PR)));
await t('進度 一般員工不能列出', false, getDocs(collection(upper, 'seeding_reports')));
await t('進度 一般員工不能改', false, setDoc(doc(upper, PR), {...PD, v: 2, updatedBy: 'up@x.com'}));
await t('進度 臨時人員不能讀', false, getDoc(doc(prg, PR)));
await t('進度 訪客不能讀', false, getDoc(doc(visitor, PR)));
await t('進度 沒登入不能讀', false, getDoc(doc(nobody, PR)));
await t('進度 管理員更新（版本 +1）', true, setDoc(doc(boss, PR), {...PD, v: 2, updatedBy: 'boss@x.com'}));
await t('進度 舊版本不能蓋掉', false, setDoc(doc(staff, PR), {...PD, v: 2}));
await t('進度 發布者接著改', true, setDoc(doc(staff, PR), {...PD, v: 3}));
await t('進度 不能換 owner', false, setDoc(doc(boss, PR), {...PD, v: 4, owner: 'boss@x.com', updatedBy: 'boss@x.com'}));
await t('進度 不能冒用別人名義', false, setDoc(doc(staff, PR), {...PD, v: 4, updatedBy: 'boss@x.com'}));
await t('進度 不能刪', false, deleteDoc(doc(boss, PR)));
await t('進度 管理員替別人的任務建立', true, setDoc(doc(boss, 'seeding_reports/pr2'), {...PD, taskId: 'pr2', updatedBy: 'boss@x.com'}));

console.log(`\n${pass} 通過，${fail} 失敗`);
await env.cleanup();
process.exit(fail ? 1 : 0);
