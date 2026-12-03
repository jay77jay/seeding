/* 推播 Function（notify/index.js）模擬器測試：Firestore＋Functions 模擬器，推播送到本機假伺服器
   執行（在 seeding 資料夾）：
     （PowerShell）$env:NODE_TLS_REJECT_UNAUTHORIZED='0'; $env:PUSH_TEST_CERT='<自簽憑證資料夾>'
     firebase emulators:exec --only firestore,functions --project demo-seeding "node tests/notify.test.mjs"
   憑證：openssl req -x509 -newkey rsa:2048 -nodes -keyout key.pem -out cert.pem -days 2 -subj "/CN=127.0.0.1"
   需要 notify/.env（VAPID 金鑰）和 notify/node_modules（cd notify && npm i）。 */
import {initializeTestEnvironment} from '@firebase/rules-unit-testing';
import {doc, setDoc, getDoc} from 'firebase/firestore';
import https from 'https';
import crypto from 'crypto';
import {readFileSync} from 'fs';

const got = [];
// web-push 一律用 https 送：假伺服器用自簽憑證（PUSH_TEST_CERT 資料夾放 key.pem／cert.pem），執行時要設 NODE_TLS_REJECT_UNAUTHORIZED=0
const certDir = process.env.PUSH_TEST_CERT;
const server = https.createServer({key: readFileSync(certDir + '/key.pem'), cert: readFileSync(certDir + '/cert.pem')}, (req, res) => {
  let n = 0; req.on('data', c => n += c.length);
  req.on('end', () => { got.push({path: req.url, enc: req.headers['content-encoding'], auth: !!req.headers.authorization, len: n}); res.writeHead(req.url.startsWith('/gone') ? 410 : 201); res.end(); });
}).listen(9911, '127.0.0.1');

const port = Number((process.env.FIRESTORE_EMULATOR_HOST || ':8085').split(':').pop());
const env = await initializeTestEnvironment({projectId: 'demo-seeding', firestore: {host: '127.0.0.1', port}});
const keys = () => { const e = crypto.createECDH('prime256v1'); e.generateKeys(); return {p256dh: e.getPublicKey('base64url'), auth: crypto.randomBytes(16).toString('base64url')}; };
const sub = (email, path, topics) => ({email, endpoint: 'https://127.0.0.1:9911' + path, keys: keys(), topics, app: 'seeding', ua: 'test', at: 1});
let pass = 0, fail = 0;
const ok = (name, cond, info = '') => { cond ? pass++ : fail++; console.log(cond ? '✓' : '✗', name, cond ? '' : info); };
const wait = async (id, ms = 20000) => {
  const t0 = Date.now();
  while(Date.now() - t0 < ms){
    let d; await env.withSecurityRulesDisabled(async c => { d = await getDoc(doc(c.firestore(), 'push_outbox/' + id)); });
    if(d.data().status) return d.data();
    await new Promise(r => setTimeout(r, 300));
  }
  return {};
};
const out = (id, x) => env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), 'push_outbox/' + id), {title: '📦 新播種任務・汐止倉', body: '暮雨｜120 單', url: 'https://jay77jay.github.io/seeding/seeding.html', byName: 'A', app: 'test', at: Date.now(), ...x}));

await env.withSecurityRulesDisabled(async c => {
  const db = c.firestore();
  await setDoc(doc(db, 'push_subs/a'), sub('a@x.com', '/ok/a', ['seeding:汐止倉']));
  await setDoc(doc(db, 'push_subs/b'), sub('b@x.com', '/ok/b', ['seeding:汐止倉', 'seeding:東門倉']));
  await setDoc(doc(db, 'push_subs/c'), sub('c@x.com', '/gone/c', ['seeding:汐止倉']));
  await setDoc(doc(db, 'push_subs/d'), sub('d@x.com', '/ok/d', ['seeding:東門倉']));
});

// 1. 汐止倉新任務，a 發布：b 收到、c 已失效被刪、a（發布者）與 d（別的倉）不收
await out('o1', {topic: 'seeding:汐止倉', by: 'a@x.com'});
let r = await wait('o1');
ok('汐止倉任務：狀態 sent', r.status === 'sent', JSON.stringify(r));
ok('汐止倉任務：目標 2 台（排除發布者）', r.targets === 2, JSON.stringify(r));
ok('汐止倉任務：成功 1、失效 1', r.sent === 1 && r.removed === 1, JSON.stringify(r));
ok('b 收到加密的推播', got.some(g => g.path === '/ok/b' && g.enc === 'aes128gcm' && g.auth && g.len > 0), JSON.stringify(got));
ok('發布者 a 沒收到', !got.some(g => g.path === '/ok/a'));
ok('東門倉的 d 沒收到', !got.some(g => g.path === '/ok/d'));
let cGone; await env.withSecurityRulesDisabled(async c => { cGone = !(await getDoc(doc(c.firestore(), 'push_subs/c'))).exists(); });
ok('失效的訂閱 c 被刪掉', cGone);

// 2. 測試通知：只送給自己
got.length = 0;
await out('o2', {topic: 'test', by: 'a@x.com', title: '測試通知'});
r = await wait('o2');
ok('測試通知：只送 a 自己', r.sent === 1 && got.length === 1 && got[0].path === '/ok/a', JSON.stringify({r, got}));

// 3. 不合格主題
await out('o3', {topic: 'bad topic/x', by: 'a@x.com'});
r = await wait('o3');
ok('不合格主題：invalid', r.status === 'invalid', JSON.stringify(r));

// 4. 同一人一分鐘發太多：超過 6 則被擋
for(let i = 0; i < 8; i++) await out('r' + i, {topic: 'seeding:東門倉', by: 'e@x.com'});
const rs = []; for(let i = 0; i < 8; i++) rs.push((await wait('r' + i)).status);
ok('洗版：8 則中至少 2 則被擋', rs.filter(s => s === 'rate_limited').length >= 2, rs.join(','));

console.log(`\n${pass} 通過，${fail} 失敗`);
server.close(); await env.cleanup();
process.exit(fail ? 1 : 0);
