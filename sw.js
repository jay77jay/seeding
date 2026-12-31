/* 播種配貨 service worker：只負責收推播、點通知開頁面（不做離線快取，頁面一律抓最新版）
   推播內容由 notify/index.js 送出：{title, body, url, tag}
   SW_VERSION 跟 seeding.html 的 SEED_VERSION 一起改，手機才會換新版 */
const SW_VERSION = '2026-12-31-10';
const HOME = new URL('./seeding.html', self.registration.scope).href;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('push', e => {
  let x = {};
  try{ x = e.data ? e.data.json() : {}; }catch(err){ x = {body: e.data ? e.data.text() : ''}; }
  const url = x.url && x.url.startsWith(self.registration.scope) ? x.url : HOME;
  e.waitUntil((async () => {
    await self.registration.showNotification(x.title || '播種配貨', {
      body: x.body || '',
      tag: x.tag || 'seeding',
      renotify: true,
      icon: 'icons/icon-192.png',
      badge: 'icons/badge-96.png',
      data: {url},
    });
    // 開著的播種頁也通知一下（響聲、標題閃），頁面自己會判斷
    const list = await self.clients.matchAll({type: 'window', includeUncontrolled: true});
    list.forEach(c => c.postMessage({type: 'push', title: x.title, body: x.body}));
  })());
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || HOME;
  e.waitUntil((async () => {
    const list = await self.clients.matchAll({type: 'window', includeUncontrolled: true});
    // 已經開著播種頁：叫它回到任務清單；沒開：開新的
    const c = list.find(w => w.url.startsWith(self.registration.scope));
    if(c){ c.postMessage({type: 'openTasks'}); return c.focus(); }
    return self.clients.openWindow(url);
  })());
});
