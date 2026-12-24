const CACHE_NAME = 'pospodda-shell-v20261224b';
const APP_SHELL = [
  '/app.html',
  '/app/app.css?v=20261224b',
  '/landing/styles.css?v=20261224b',
  '/app/router.js?v=20261224b',
  '/app/validation.js?v=20261224b',
  '/app/firebase.js',
  '/app/printing.js?v=20261224b',
  '/app/sharing.js?v=20261224b',
  '/app/service_utils.js',
  '/manifest.json',
  '/icons/Icon-192.png',
  '/favicon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith('/app') || url.pathname === '/manifest.json' || url.pathname.startsWith('/landing/')) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req).then((r) => r || new Response('Offline', { status: 503, statusText: 'Service Unavailable' })))
    );
    return;
  }

  if (url.pathname.startsWith('/icons/') || url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(req).then((cached) =>
        cached ||
        fetch(req).then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
      )
    );
  }
});
