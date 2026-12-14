/* Skip Smart – service worker: lets the installed app open and work without a connection.
   server.js fills in __VERSION__ and __ASSETS__ when it starts, so every deploy gets a fresh cache.
   Account and attendance requests (/api/…) are never cached. */
const CACHE = 'ss-shell-__VERSION__', ASSETS = __ASSETS__;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('ss-shell-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

/* Pages: newest from the network; the saved copy if the network is down, failing or slower than 3 seconds. */
async function page(req, path) {
  const cache = await caches.open(CACHE), saved = await cache.match(path);
  const net = fetch(req);
  try {
    if (!saved) return await net;
    const res = await Promise.race([net, new Promise((_, no) => setTimeout(no, 3000))]);
    return res.status >= 500 ? saved : res;
  } catch (err) {
    net.catch(() => {});
    return saved || (await cache.match('/offline')) || Response.error();
  }
}

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  if (e.request.mode === 'navigate') return e.respondWith(page(e.request, url.pathname === '/index.html' ? '/' : url.pathname));
  if (ASSETS.includes(url.pathname + url.search)) e.respondWith(caches.open(CACHE).then(c => c.match(e.request)).then(r => r || fetch(e.request)));
});
