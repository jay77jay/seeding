/* EZFUN 手機推播（Firebase 專案 ezfun-warehouse-billing，functions codebase「notify」）
   跟 Melvin 的 Hub functions（ezfun-hub/functions，預設 codebase）分開部署，互不影響：
     firebase deploy --only functions:notify

   流程：
     手機（播種頁）開通知 → push_subs/{endpoint 雜湊} = {email, endpoint, keys{p256dh,auth}, topics[], app, ua, at}
     任何工具要通知 → 在 push_outbox 新增一筆 {topic, title, body, url, by, byName, app, at}
     這個 function 收到 → 找 topics 含 topic 的手機（發布者本人不收）→ Web Push → 結果寫回同一筆（status、sent、failed、removed）
   主題（topic）：
     seeding:汐止倉   播種新任務（依倉庫）
     test             測試通知：只送給發送者自己的手機
   規則（firestore.rules）：只有 Hub 名單內的人能寫 push_outbox，而且 by 一定是自己；push_subs 只能讀寫自己的。
   金鑰：.env 的 VAPID_PUBLIC_KEY／VAPID_PRIVATE_KEY（.env 不進 git；公開金鑰同時寫在 seeding.html 的 PUSH_KEY）。
   換金鑰＝所有手機的訂閱失效，要重新開通知，非必要不要換。 */
const { onDocumentCreated } = require('firebase-functions/v2/firestore');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const webpush = require('web-push');

initializeApp();
const db = getFirestore();

const RATE_MAX = 6;            // 同一個人每分鐘最多發幾則（防止程式錯誤或濫用洗版）
const TOPIC_RE = /^(test|[a-z]+:[^\s/]{1,30})$/;
const str = (v, max) => typeof v === 'string' ? v.slice(0, max) : '';

/* 同一個人一分鐘內超過 RATE_MAX 則就不發 */
async function overLimit(email){
  const ref = db.collection('push_rate').doc(email), win = Math.floor(Date.now() / 60000);
  return db.runTransaction(async tx => {
    const d = await tx.get(ref), x = d.exists ? d.data() : {};
    const n = x.win === win ? (x.n || 0) + 1 : 1;
    tx.set(ref, { win, n });
    return n > RATE_MAX;
  });
}

async function send(sub, payload){
  try{
    await webpush.sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, payload, { TTL: 12 * 3600, urgency: 'high' });
    return 'ok';
  }catch(e){
    // 404／410：手機已經取消訂閱、換手機或清掉資料 → 這筆訂閱沒用了
    if(e.statusCode === 404 || e.statusCode === 410) return 'gone';
    console.warn('[push] 送出失敗', e.statusCode, String(e.body || e.message).slice(0, 200));
    return 'fail';
  }
}

exports.pushOutbox = onDocumentCreated({ document: 'push_outbox/{id}', region: 'asia-east1' }, async event => {
  const snap = event.data; if(!snap) return;
  const x = snap.data(), ref = snap.ref;
  const by = str(x.by, 200).toLowerCase(), topic = str(x.topic, 60);
  if(!by || !TOPIC_RE.test(topic)) return ref.update({ status: 'invalid', doneAt: Date.now() });
  if(await overLimit(by)) return ref.update({ status: 'rate_limited', doneAt: Date.now() });

  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env;
  if(!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) return ref.update({ status: 'no_key', doneAt: Date.now() });
  webpush.setVapidDetails(VAPID_SUBJECT || 'https://jay77jay.github.io/seeding/', VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

  // 測試通知只給自己；其他主題給訂閱的人，但不給發送者本人
  const qs = topic === 'test'
    ? await db.collection('push_subs').where('email', '==', by).get()
    : await db.collection('push_subs').where('topics', 'array-contains', topic).get();
  const subs = qs.docs.filter(d => topic === 'test' || d.data().email !== by);

  const payload = JSON.stringify({
    title: str(x.title, 80) || 'EZFUN 通知',
    body: str(x.body, 200),
    url: str(x.url, 300),
    tag: str(x.tag, 60) || topic,
  });
  const res = await Promise.all(subs.map(d => send(d.data(), payload)));
  const gone = subs.filter((d, i) => res[i] === 'gone');
  await Promise.all(gone.map(d => d.ref.delete()));
  const okDocs = subs.filter((d, i) => res[i] === 'ok');
  await Promise.all(okDocs.map(d => d.ref.update({ lastOk: Date.now() }).catch(() => {})));

  console.log(`[push] ${topic} by ${by}：${subs.length} 台，成功 ${okDocs.length}、失效 ${gone.length}`);
  return ref.update({
    status: 'sent', doneAt: Date.now(), targets: subs.length,
    sent: okDocs.length, removed: gone.length, failed: res.filter(r => r === 'fail').length,
  });
});
