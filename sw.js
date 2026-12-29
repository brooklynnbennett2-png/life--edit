const CACHE = 'life-edit-v10'; // raise the number when you change files
const SHELL = ['./', 'index.html', 'styles.css', 'app.js', 'store.js', 'cloud.js', 'config.js', 'dates.js', 'manifest.webmanifest', 'icon-192.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(k => Promise.all(k.filter(n => n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  const own = u.origin === location.origin;
  const library = (u.host === 'www.gstatic.com' && u.pathname.startsWith('/firebasejs/')) || u.host.startsWith('fonts.');
  if (e.request.method !== 'GET' || !(own || library)) return; // never touch sign-in or database traffic
  const save = r => { if (r.ok || r.type === 'opaque') { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); } return r; };
  e.respondWith(library
    ? caches.match(e.request).then(hit => hit || fetch(e.request).then(save))
    : fetch(e.request).then(save).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
