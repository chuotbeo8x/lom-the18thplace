// Shell cache: the offline page and its few static files.
const SHELL_CACHE = 'the18thplace-shell-v3';
// Runtime cache: scripts, styles, images and fonts fetched while using the app.
const ASSET_CACHE = 'the18thplace-assets-v1';
const KNOWN_CACHES = [SHELL_CACHE, ASSET_CACHE];
const OFFLINE_ASSETS = ['/offline.html', '/manifest.webmanifest', '/logo.svg'];
// Hashed build output is immutable; each deploy adds new files. Keep the newest
// entries only so old deploys do not accumulate on staff devices.
const MAX_ASSET_ENTRIES = 80;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(OFFLINE_ASSETS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => !KNOWN_CACHES.includes(key)).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

async function trimAssetCache(cache) {
  const keys = await cache.keys();
  // cache.keys() is in insertion order: drop the oldest entries first.
  await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_ASSET_ENTRIES)).map((key) => cache.delete(key)));
}

async function store(request, response) {
  const cache = await caches.open(ASSET_CACHE);
  await cache.put(request, response);
  await trimAssetCache(cache);
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('/offline.html')));
    return;
  }

  if (!['script', 'style', 'image', 'font'].includes(request.destination)) return;

  // Vite build output (/assets/name-hash.ext) never changes for a given URL:
  // serve it from cache without revalidating.
  const immutable = url.pathname.startsWith('/assets/');

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached && immutable) return cached;

      const network = fetch(request)
        .then((response) => {
          if (response.ok) event.waitUntil(store(request, response.clone()));
          return response;
        })
        .catch(() => cached);

      // Other static files: stale-while-revalidate.
      return cached || network;
    }),
  );
});
