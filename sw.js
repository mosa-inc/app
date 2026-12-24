/* MOSA の通知（12/24 まなさん）
 * 受付係から中身なしの通知が来たら、「何の知らせか」を受付係に聞いて、スマホに出す。
 * 画面のファイルはおぼえない（いつも新しい版を読む）。 */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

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
    for (const c of cs) if (c.url.startsWith(self.registration.scope)) { await c.focus(); if (/finish=1/.test(url)) c.postMessage({ kind: 'finish' }); return; }
    await self.clients.openWindow(url);
  })());
});
