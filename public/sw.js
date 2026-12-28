'use strict';

/* عامل خدمة بسيط: تخزين الأصول الثابتة فقط — لا يُخزّن أي بيانات API أو صفحات محمية */

const CACHE = 'muthakir-static-v3';
const ASSETS = [
  '/css/tokens.css',
  '/css/style.css',
  '/css/pages.css',
  '/js/theme.js',
  '/js/motion.js',
  '/js/app.js',
  '/js/lesson-content.js',
  '/js/admin.js',
  '/js/auth.js',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()).catch(() => {}));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname === '/app' || url.pathname === '/admin' || url.pathname === '/') return;

  // الأصول الثابتة: الكاش أولًا ثم الشبكة
  e.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res && res.ok && /\.(css|js|png|svg|ico|woff2?)$/.test(url.pathname)) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
      }
      return res;
    }).catch(() => hit))
  );
});
