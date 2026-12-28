/* MOSA の通知（12/24 まなさん）
 * 受付係から中身なしの通知が来たら、「何の知らせか」を受付係に聞いて、スマホに出す。
 * 画面のファイルはおぼえない（いつも新しい版を読む）。 */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

/* 開く速さ（12/25 まなさん：ローディングを短く）
 * ・動画の道具 mb.js・フォント：一度読んだらスマホに置いておく（版の番号つきなので古くならない）
 * ・画像：スマホのものをすぐ出し、うしろで新しくする
 * ・画面と部品（html・js）：いつも新しいものを読む。電波が弱いときだけスマホのもの */
const CACHE = 'mosa-v1';   // 道具の中身を変えたら、ファイル名の ?v= を上げる
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.origin === location.origin) {
    if (/\/(mb|face)\.js$|\/mp\//.test(u.pathname)) return e.respondWith(cacheFirst(r));   // 動画の道具・顔を見つける道具
    if (/\.(png|webp|jpg|svg)$/.test(u.pathname)) return e.respondWith(staleWhile(r));
    if (/\.(html|js|webmanifest)$|\/$/.test(u.pathname) && !/\/sw\.js$/.test(u.pathname) && !u.searchParams.has('check')) return e.respondWith(netFirst(r));
    return;
  }
  if (u.host === 'fonts.googleapis.com' || u.host === 'fonts.gstatic.com') return e.respondWith(cacheFirst(r));
});
async function cacheFirst(r) {
  const c = await caches.open(CACHE), hit = await c.match(r); if (hit) return hit;
  const res = await fetch(r); if (res.ok || res.type === 'opaque') c.put(r, res.clone()); return res;
}
async function staleWhile(r) {
  const c = await caches.open(CACHE), hit = await c.match(r);
  const up = fetch(r).then(res => { if (res.ok) c.put(r, res.clone()); return res; }).catch(() => hit);
  return hit || up;
}
async function netFirst(r) {
  const c = await caches.open(CACHE);
  try {
    const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 4000);
    const res = await fetch(r, { signal: ctl.signal }); clearTimeout(tm);
    if (res.ok) c.put(r.url.split('?')[0], res.clone()); return res;   // 版の ?v= は外して1つだけ覚える
  } catch (e) { const hit = await c.match(r.url.split('?')[0]); if (hit) return hit; throw e; }
}

function kv() {
  return new Promise(ok => {
    const r = indexedDB.open('mosa-sw', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => { try { const q = r.result.transaction('kv').objectStore('kv').get('push'); q.onsuccess = () => ok(q.result || null); q.onerror = () => ok(null); } catch (e) { ok(null); } };
    r.onerror = () => ok(null);
  });
}
async function what() {
  const v = await kv();
  if (!v || !v.gas || !v.tokens || !v.tokens.length) return null;
  const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 8000);
  try {
    const res = await fetch(v.gas, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'pushWhat', tokens: v.tokens }), signal: ctl.signal });
    const out = await res.json(); return out && out.ok ? out : null;
  } catch (e) { return null; } finally { clearTimeout(tm); }
}
self.addEventListener('push', e => {
  e.waitUntil((async () => {
    const w = await what();
    await self.registration.showNotification(w ? w.title : '仕上げの時間です', {
      body: w ? w.body : 'インスタで曲をつけて投稿しましょう',
      icon: 'apple-touch-icon.png', badge: 'favicon.png', tag: 'mosa', renotify: true,
      data: { url: w && w.url || './?finish=1' } });
  })());
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope).href;
  e.waitUntil((async () => {
    const cs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (!url.startsWith(self.registration.scope)) { await self.clients.openWindow(url); return; }   // 調査隊の報告など、外のページ
    for (const c of cs) if (c.url.startsWith(self.registration.scope)) { await c.focus(); if (/finish=1/.test(url)) c.postMessage({ kind: 'finish' }); return; }
    await self.clients.openWindow(url);
  })());
});
