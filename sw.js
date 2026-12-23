const CACHE = 'babies-ask-v10';
const ASSETS = ['./', './index.html', './manifest.webmanifest', './baby-192.png', './baby-512.png', './apple-touch-icon.png', './badge-96.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS.map(u => new Request(u, {cache: 'reload'})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== 'babies-ask-data').map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Network first so updates arrive; fall back to cache when offline.
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  if (new URL(req.url).pathname.endsWith('/version.json')) return; // always live
  const nav = req.mode === 'navigate';
  // Skip the browser's HTTP cache for the page itself, or an update can lag 10 minutes.
  const net = nav ? fetch(req.url, {cache: 'no-store'}) : fetch(req);
  e.respondWith(
    net.then(r => {
      if (r.ok || r.type === 'opaque') {
        const copy = r.clone();
        e.waitUntil(caches.open(CACHE).then(c => c.put(nav ? './index.html' : req, copy)).catch(() => {}));
      }
      // Site down or missing: open the saved copy instead of an error page.
      if (nav && !r.ok) return caches.match('./index.html').then(c => c || r);
      return r;
    }).catch(() => caches.match(nav ? './index.html' : req).then(r => r || Response.error()))
  );
});
// Background check (Chrome on Android wakes this up now and then): notify about newly due alerts.
self.addEventListener('periodicsync', e => {
  if (e.tag === 'alerts') e.waitUntil(notifyDue());
});
async function notifyDue() {
  const h = new Date().getHours();
  if (h < 7 || h >= 21) return; // no notifications at night
  const c = await caches.open('babies-ask-data');
  const read = async k => { const r = await c.match(k); return r ? r.json() : []; };
  const shown = await read('shown');
  const due = (await read('schedule')).filter(i => i.at <= Date.now() && !shown.includes(i.key));
  for (const i of due.slice(0, 5)) {
    await self.registration.showNotification(i.title, {body: i.text, tag: i.key, icon: 'baby-192.png', badge: 'badge-96.png'});
    shown.push(i.key);
  }
  if (due.length) await c.put('shown', new Response(JSON.stringify(shown.slice(-200))));
}
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({type: 'window', includeUncontrolled: true}).then(l => {
    if (l.length) { l[0].postMessage('open-alerts'); return l[0].focus(); }
    return self.clients.openWindow('./#alerts');
  }));
});
