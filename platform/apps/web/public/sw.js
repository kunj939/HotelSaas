// Lets the restaurant app (/app) open without internet. It never stores API answers.
const CACHE = 'tb-app-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

// The first visit loads its files before this worker is in charge, so the page sends the list.
self.addEventListener('message', (e) => {
  if (!Array.isArray(e.data?.files)) return;
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE), wanted = new Set(e.data.files);
    if (!(await cache.match('/app'))) await cache.add('/app');
    await Promise.all(e.data.files.map(async (f) => (await cache.match(f)) || cache.add(f)));
    // Reached only when everything above is stored; files of older versions can go.
    for (const r of await cache.keys()) { const u = new URL(r.url); if (u.pathname.startsWith('/_next/') && !wanted.has(u.pathname + u.search)) await cache.delete(r); }
    e.source?.postMessage({ offlineReady: true });
  })());
});

self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (e.request.mode === 'navigate' && u.pathname === '/app') {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const r = await fetch(e.request);
        if (r.ok) { await cache.put('/app', r.clone()); return r; }
        return (await cache.match('/app')) ?? r;
      } catch (err) { const saved = await cache.match('/app'); if (saved) return saved; throw err; }
    })());
  } else if (u.pathname.startsWith('/_next/static/')) {
    e.respondWith(caches.open(CACHE).then(async (c) => (await c.match(e.request)) ?? fetch(e.request)));
  }
});
