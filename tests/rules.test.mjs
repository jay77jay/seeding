import {initializeTestEnvironment, assertSucceeds, assertFails} from '@firebase/rules-unit-testing';
import {doc, getDoc, setDoc, updateDoc, deleteDoc, addDoc, collection, getDocs, query, where} from 'firebase/firestore';
import {readFileSync} from 'fs';

const env = await initializeTestEnvironment({projectId: 'demo-seeding', firestore: {rules: readFileSync(process.argv[2], 'utf8'), host: '127.0.0.1', port: 8080}});
await env.withSecurityRulesDisabled(async c => {
  const db = c.firestore();
  await setDoc(doc(db, 'hub_settings/users'), {'a@x.com': {name: 'A', warehouses: ['汐止倉']}});
  await setDoc(doc(db, 'billing/b1'), {amount: 100});
  await setDoc(doc(db, 'seeding_tasks/t1'), {name: 'T1', wh: '汐止倉', status: 'open'});
  await setDoc(doc(db, 'seeding_tasks/t2'), {name: 'T2', wh: '東門倉', status: 'open'});
  await setDoc(doc(db, 'seeding_tasks/t1/rounds/001'), {no: 1, placed: {}, flags: {}, checked: {}});
  await setDoc(doc(db, 'seeding_tasks/t2/rounds/001'), {no: 1, placed: {}});
  await setDoc(doc(db, 'seeding_invites/CODE1'), {taskId: 't1', active: true});
  await setDoc(doc(db, 'seeding_invites/OFF'), {taskId: 't1', active: false});
  await setDoc(doc(db, 'seeding_locations/汐止倉__A'), {wh: '汐止倉', skus: ['1'], locs: ['A142']});
  await setDoc(doc(db, 'seeding_locations/東門倉__A'), {wh: '東門倉', skus: ['1'], locs: ['B1']});
  await setDoc(doc(db, 'storage_units/u1'), {size: 1});
});
const staff = env.authenticatedContext('staff1', {email: 'a@x.com', firebase: {sign_in_provider: 'google.com'}}).firestore();
const anon = env.authenticatedContext('anon1', {firebase: {sign_in_provider: 'anonymous'}}).firestore();
const anon2 = env.authenticatedContext('anon2', {firebase: {sign_in_provider: 'anonymous'}}).firestore();
const nobody = env.unauthenticatedContext().firestore();

let pass = 0, fail = 0;
const t = async (name, ok, p) => { try{ await (ok ? assertSucceeds(p) : assertFails(p)); pass++; console.log('✓', name); }catch(e){ fail++; console.log('✗', name, '—', e.message.split('\n')[0]); } };

// 正職：原本的權限不變
await t('正職 讀 Hub 人員名單', true, getDoc(doc(staff, 'hub_settings/users')));
await t('正職 讀帳務', true, getDoc(doc(staff, 'billing/b1')));
await t('正職 寫帳務', true, setDoc(doc(staff, 'billing/b2'), {x: 1}));
await t('正職 讀全部播種任務', true, getDocs(collection(staff, 'seeding_tasks')));
await t('正職 建立邀請碼', true, setDoc(doc(staff, 'seeding_invites/NEW'), {taskId: 't1', active: true}));
await t('正職 讀臨時人員名單', true, getDocs(query(collection(staff, 'seeding_guests'), where('taskId', '==', 't1'))));
// 沒登入：原本的公開規則不變
await t('訪客 讀空櫃', true, getDoc(doc(nobody, 'storage_units/u1')));
await t('訪客 送預約', true, addDoc(collection(nobody, 'storage_bookings'), {unitId: 'u1', name: 'n', phone: 'p', email: 'e', startDate: 'd'}));
await t('訪客 讀 Hub 人員名單', false, getDoc(doc(nobody, 'hub_settings/users')));
// 匿名、還沒報到
await t('匿名 讀 Hub 人員名單', false, getDoc(doc(anon, 'hub_settings/users')));
await t('匿名 讀帳務', false, getDoc(doc(anon, 'billing/b1')));
await t('匿名 寫帳務', false, setDoc(doc(anon, 'billing/b3'), {x: 1}));
await t('匿名 讀任務 t1（還沒報到）', false, getDoc(doc(anon, 'seeding_tasks/t1')));
await t('匿名 列出全部邀請碼', false, getDocs(collection(anon, 'seeding_invites')));
await t('匿名 用完整邀請碼讀一筆', true, getDoc(doc(anon, 'seeding_invites/CODE1')));
await t('匿名 自己建立邀請碼', false, setDoc(doc(anon, 'seeding_invites/HACK'), {taskId: 't2', active: true}));
await t('匿名 報到：用停用的碼', false, setDoc(doc(anon, 'seeding_guests/anon1'), {taskId: 't1', code: 'OFF', name: '王', at: 1}));
await t('匿名 報到：碼跟任務不符', false, setDoc(doc(anon, 'seeding_guests/anon1'), {taskId: 't2', code: 'CODE1', name: '王', at: 1}));
await t('匿名 報到：多塞欄位', false, setDoc(doc(anon, 'seeding_guests/anon1'), {taskId: 't1', code: 'CODE1', name: '王', at: 1, admin: true}));
await t('匿名 報到：幫別人建立', false, setDoc(doc(anon, 'seeding_guests/anon2'), {taskId: 't1', code: 'CODE1', name: '王', at: 1}));
await t('匿名 報到：姓名空白', false, setDoc(doc(anon, 'seeding_guests/anon1'), {taskId: 't1', code: 'CODE1', name: '', at: 1}));
await t('匿名 報到：正確', true, setDoc(doc(anon, 'seeding_guests/anon1'), {taskId: 't1', code: 'CODE1', name: '王小明', at: 1}));
// 臨時人員（anon1 已報到 t1）
await t('臨時 讀自己的報到資料', true, getDoc(doc(anon, 'seeding_guests/anon1')));
await t('臨時 改自己的報到資料（換任務）', false, updateDoc(doc(anon, 'seeding_guests/anon1'), {taskId: 't2'}));
await t('臨時 讀任務 t1', true, getDoc(doc(anon, 'seeding_tasks/t1')));
await t('臨時 讀別的任務 t2', false, getDoc(doc(anon, 'seeding_tasks/t2')));
await t('臨時 列出全部任務', false, getDocs(collection(anon, 'seeding_tasks')));
await t('臨時 結束任務', false, updateDoc(doc(anon, 'seeding_tasks/t1'), {status: 'closed'}));
await t('臨時 刪除任務', false, deleteDoc(doc(anon, 'seeding_tasks/t1')));
await t('臨時 讀 t1 波次', true, getDocs(collection(anon, 'seeding_tasks/t1/rounds')));
await t('臨時 讀 t2 波次', false, getDocs(collection(anon, 'seeding_tasks/t2/rounds')));
await t('臨時 記錄播種', true, updateDoc(doc(anon, 'seeding_tasks/t1/rounds/001'), {'placed.1_0': {by: 'guest:anon1', at: 1}}));
await t('臨時 記錄檢查', true, updateDoc(doc(anon, 'seeding_tasks/t1/rounds/001'), {'checked.1_0': {by: 'guest:anon1', at: 1}}));
await t('臨時 標記取消／優先', false, updateDoc(doc(anon, 'seeding_tasks/t1/rounds/001'), {'flags.1': {type: 'cancel'}}));
await t('臨時 改單序資料', false, updateDoc(doc(anon, 'seeding_tasks/t1/rounds/001'), {no: 9}));
await t('臨時 刪除波次', false, deleteDoc(doc(anon, 'seeding_tasks/t1/rounds/001')));
await t('臨時 寫異動紀錄', true, addDoc(collection(anon, 'seeding_tasks/t1/log'), {type: 'issue', at: 1}));
await t('臨時 讀 Hub 人員名單', false, getDoc(doc(anon, 'hub_settings/users')));
await t('臨時 讀帳務', false, getDoc(doc(anon, 'billing/b1')));
await t('臨時 讀汐止倉位置', true, getDocs(query(collection(anon, 'seeding_locations'), where('wh', '==', '汐止倉'))));
await t('臨時 讀東門倉位置', false, getDocs(query(collection(anon, 'seeding_locations'), where('wh', '==', '東門倉'))));
await t('臨時 讀全部位置', false, getDocs(collection(anon, 'seeding_locations')));
await t('臨時 改位置表', false, setDoc(doc(anon, 'seeding_locations/汐止倉__A'), {wh: '汐止倉', skus: [], locs: []}));
await t('臨時 回報位置不對', true, addDoc(collection(anon, 'seeding_loc_fixes'), {wh: '汐止倉', sku: '1', newLoc: 'A1', status: 'open'}));
await t('臨時 回報別倉位置', false, addDoc(collection(anon, 'seeding_loc_fixes'), {wh: '東門倉', sku: '1', newLoc: 'A1', status: 'open'}));
await t('臨時 直接結案位置修正', false, addDoc(collection(anon, 'seeding_loc_fixes'), {wh: '汐止倉', sku: '1', newLoc: 'A1', status: 'fixed'}));
await t('其他匿名（沒報到）讀 t1', false, getDoc(doc(anon2, 'seeding_tasks/t1')));
// 停用邀請碼後
await env.withSecurityRulesDisabled(c => updateDoc(doc(c.firestore(), 'seeding_invites/CODE1'), {active: false}));
await t('停用後 臨時 讀任務 t1', false, getDoc(doc(anon, 'seeding_tasks/t1')));
await t('停用後 臨時 記錄播種', false, updateDoc(doc(anon, 'seeding_tasks/t1/rounds/001'), {'placed.2_0': {by: 'guest:anon1', at: 1}}));
await t('停用後 正職 照常讀寫', true, updateDoc(doc(staff, 'seeding_tasks/t1/rounds/001'), {'placed.3_0': {by: 'a@x.com', at: 1}}));

console.log(`\n${pass} 通過，${fail} 失敗`);
await env.cleanup();
process.exit(fail ? 1 : 0);
