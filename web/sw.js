const V = '20270101o';
const CACHE_NAME = `pospodda-shell-v${V}`;
const CDN_CACHE = 'pospodda-cdn-v11.1.0';

const APP_SHELL = [
  '/app.html',
  `/app/app.css?v=${V}`,
  `/landing/styles.css?v=${V}`,
  `/app/router.js?v=${V}`,
  `/app/validation.js?v=${V}`,
  '/app/firebase.js',
  `/app/printing.js?v=${V}`,
  `/app/sharing.js?v=${V}`,
  `/app/pnl_accounting.js?v=${V}`,
  `/app/lankaqr.js?v=${V}`,
  `/app/ai_insights.js?v=${V}`,
  `/app/ai_copilot.js?v=${V}`,
  `/app/ai_actions.js?v=${V}`,
  `/app/i18n.js?v=${V}`,
  `/app/i18n_phrases.js?v=${V}`,
  `/app/shift_guard.js?v=${V}`,
  `/app/ui_dialogs.js?v=${V}`,
  `/app/barcode_utils.js?v=${V}`,
  `/app/tour.js?v=${V}`,
  '/app/service_utils.js',
  `/app/views/overview.js?v=${V}`,
  `/app/views/pos.js?v=${V}`,
  `/app/views/credit.js?v=${V}`,
  `/app/views/shifts.js?v=${V}`,
  `/app/views/inventory.js?v=${V}`,
  `/app/views/grn.js?v=${V}`,
  `/app/views/reports.js?v=${V}`,
  `/app/views/insights.js?v=${V}`,
  `/app/views/customer_display.js?v=${V}`,
  `/app/views/staff.js?v=${V}`,
  `/app/views/settings.js?v=${V}`,
  `/app/views/plans.js?v=${V}`,
  `/app/views/profile.js?v=${V}`,
  `/app/views/login.js?v=${V}`,
  `/app/views/setup.js?v=${V}`,
  `/app/views/verify.js?v=${V}`,
  '/manifest.json',
  '/icons/Icon-192.png',
  '/favicon.png'
];

const FIREBASE_CDN_URLS = [
  'https://www.gstatic.com/firebasejs/11.1.0/firebase-app.js',
  'https://www.gstatic.com/firebasejs/11.1.0/firebase-auth.js',
  'https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js',
  'https://www.gstatic.com/firebasejs/11.1.0/firebase-functions.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    Promise.all([
      caches.open(CACHE_NAME).then((cache) =>
        Promise.allSettled(APP_SHELL.map((u) => cache.add(u)))
      ),
      caches.open(CDN_CACHE).then((cache) =>
        Promise.allSettled(FIREBASE_CDN_URLS.map((u) => cache.add(new Request(u, { mode: 'cors' }))))
      )
    ])
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== CACHE_NAME && k !== CDN_CACHE)
          .map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if ((url.origin === 'https://www.gstatic.com' && url.pathname.startsWith('/firebasejs/11.1.0/')) ||
      url.origin === 'https://cdn.jsdelivr.net') {
    event.respondWith(
      caches.open(CDN_CACHE).then((cache) =>
        cache.match(req).then((cached) =>
          cached ||
          fetch(req).then((res) => {
            if (res && res.status === 200) cache.put(req, res.clone()).catch(() => {});
            return res;
          })
        )
      )
    );
    return;
  }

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
        .catch(() =>
          caches.match(req).then((cached) =>
            cached ||
            caches.match(req, { ignoreSearch: true }).then((fallback) =>
              fallback || new Response('Offline', { status: 503, statusText: 'Service Unavailable' })
            )
          )
        )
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
