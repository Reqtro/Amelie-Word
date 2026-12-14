// =============================================================
//  Service Worker do Amelie's World: funciona offline (cache do app)
//  Ao publicar uma nova versão, aumente o número de VERSION.
// =============================================================
const VERSION = 'amelies-world-v3.0.0';
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/style.css',
  './lib/three.min.js',
  './js/main.js',
  './js/game.js',
  './js/world.js',
  './js/worker.js',
  './js/worldgen.js',
  './js/mesher.js',
  './js/blocks.js',
  './js/noise.js',
  './js/textures.js',
  './js/render.js',
  './js/player.js',
  './js/input.js',
  './js/ui.js',
  './js/audio.js',
  './js/settings.js',
  './js/storage.js',
  './js/pwa.js',
  './js/redstone.js',
  './js/mobs.js',
  './js/weather.js',
  './js/perf.js',
  './js/items.js',
  './js/inventory.js',
  './js/survival.js',
  './js/invui.js',
  './fonts/pixelify-sans-latin-400-normal.woff2',
  './fonts/pixelify-sans-latin-ext-400-normal.woff2',
  './fonts/pixelify-sans-latin-600-normal.woff2',
  './fonts/press-start-2p-latin-400-normal.woff2',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION).then((cache) => cache.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' }))))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== VERSION && k.startsWith('amelies-world-') || k.startsWith('blocraft-')).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

// Cache primeiro (rápido e offline); páginas: tenta a rede e cai no cache
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(req);
        const cache = await caches.open(VERSION);
        cache.put('./index.html', fresh.clone());
        return fresh;
      } catch (e) {
        return (await caches.match('./index.html')) || (await caches.match('./')) || Response.error();
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cached = await caches.match(req, { ignoreSearch: true });
    if (cached) return cached;
    try {
      const res = await fetch(req);
      if (res.ok && res.type === 'basic') {
        const cache = await caches.open(VERSION);
        cache.put(req, res.clone());
      }
      return res;
    } catch (e) {
      return Response.error();
    }
  })());
});
