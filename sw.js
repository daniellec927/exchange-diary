// ============================================================
//  sw.js — service worker (runs in the background, not the page)
//  Strategy: "network first, cache as backup" for our own files.
//  You always get the newest version when online, and the app
//  still opens when you're offline / on bad subway wifi.
//  Database requests (Supabase) are never cached: they go
//  straight to the network.
// ============================================================

const CACHE = 'exchange-diary-v1'; // bump the number to clear old caches
const SHELL = [
  './', './index.html', './css/style.css', './manifest.webmanifest',
  './js/app.js', './js/api.js', './js/config.js', './js/demo.js', './js/stats.js',
  './icons/icon-192.png', './icons/apple-touch-icon.png', './icons/icon.svg',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) =>
    Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // let it pass
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request).then((r) => r || caches.match('./index.html'))),
  );
});
