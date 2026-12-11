/* Traveller service worker: makes the app installable, opens it when the network drops, and shows push alerts.
   It keeps only the app's own static files. Account data, /api answers (sign-in, Stripe checkout and webhooks, Claude,
   places), Supabase and other sites always go straight to the network and are never stored.
   VERSION is filled in by deploy/build.js on every deploy; a new version waits until the traveller taps Refresh. */
const VERSION = '__VERSION__';
const CACHE = 'traveller-' + VERSION;
const SHELL = ['/', '/land.js', '/places.js', '/config.js', '/airports.js', '/logic.js', '/styleicons.js', '/lang.js', '/notices.js', '/report.js', '/avatar.js', '/pwa.js', '/offline.js', '/app.js', '/db.js',
  '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/badge-96.png'];
const STATIC = /^\/(?:(?!admin|sw)[a-z]+\.js|manifest\.webmanifest|icons\/[a-z0-9-]+\.png)$/;

// The cache key for a request this worker may keep, or null to leave it to the network untouched.
function cacheKey(url, method, origin) {
  if (method !== 'GET' || url.origin !== origin) return null;
  const p = url.pathname;
  if (p === '/' || p === '/index.html') return '/';
  return STATIC.test(p) ? p : null;
}

// A push message as plain text, with a link that can only open a page on this site.
function readPush(text) {
  let d = {}; try { d = JSON.parse(text) || {}; } catch (e) { d = {}; }
  const s = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
  const url = s(d.url, 200);
  return { title: s(d.title, 60) || 'Traveller', body: s(d.body, 200), tag: s(d.tag, 30), url: /^\/(?!\/)[\w#/?=&.-]*$/.test(url) ? url : '/' };
}

if (typeof module !== 'undefined') module.exports = { VERSION, SHELL, cacheKey, readPush };
else {
  self.addEventListener('install', e => {
    e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(p => new Request(p, { cache: 'reload' })))));
  });
  self.addEventListener('activate', e => {
    e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('traveller-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
  });
  self.addEventListener('message', e => { if (e.data === 'skip-waiting') self.skipWaiting(); });
  // Network first, so travellers always get the latest files when online; the stored copy is only for when they're offline.
  self.addEventListener('fetch', e => {
    const key = cacheKey(new URL(e.request.url), e.request.method, self.location.origin);
    if (!key) return;
    e.respondWith(fetch(e.request).then(r => {
      if (r.ok && r.type === 'basic') { const copy = r.clone(); caches.open(CACHE).then(c => c.put(key, copy)); }
      return r;
    }).catch(() => caches.match(key, { cacheName: CACHE }).then(r => r || caches.match(key)).then(r => r || Response.error())));
  });
  self.addEventListener('push', e => {
    const m = readPush(e.data ? e.data.text() : '');
    e.waitUntil(self.registration.showNotification(m.title, { body: m.body, tag: m.tag || undefined, icon: '/icons/icon-192.png', badge: '/icons/badge-96.png', data: { url: m.url } }));
  });
  self.addEventListener('notificationclick', e => {
    e.notification.close();
    const url = new URL(readPush(JSON.stringify({ url: (e.notification.data || {}).url })).url, self.location.origin).href;
    e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
      const c = cs.find(x => new URL(x.url).origin === self.location.origin);
      return c ? c.focus().then(w => (w || c).navigate(url)) : self.clients.openWindow(url);
    }));
  });
}
