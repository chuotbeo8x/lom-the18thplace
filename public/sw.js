// Shell cache: the offline page and its few static files.
const SHELL_CACHE = 'the18thplace-shell-v3';
// Runtime cache: scripts, styles, images and fonts fetched while using the app.
// v2: drops entries saved by v1, which could hold an HTML page under a script URL.
const ASSET_CACHE = 'the18thplace-assets-v2';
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

// A missing build file can come back as the app's HTML page (status 200). Saving
// that under a script or style URL would break the screen until the cache is
// cleared, so only responses of the expected kind are kept.
function isCacheable(request, response) {
  if (!response.ok) return false;
  const type = (response.headers.get('content-type') || '').toLowerCase();
  if (type.includes('text/html')) return false;
  if (request.destination === 'script') return type.includes('javascript');
  if (request.destination === 'style') return type.includes('css');
  return true;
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
      if (cached && immutable && isCacheable(request, cached)) return cached;

      const network = fetch(request)
        .then((response) => {
          if (isCacheable(request, response)) event.waitUntil(store(request, response.clone()));
          return response;
        })
        .catch(() => (cached && isCacheable(request, cached) ? cached : Response.error()));

      // Other static files: stale-while-revalidate.
      return cached && isCacheable(request, cached) ? cached : network;
    }),
  );
});

self.addEventListener('push', (event) => {
  let data = {};
  if (event.data) {
    try {
      data = event.data.json() || {};
    } catch {
      try {
        data = { body: event.data.text() };
      } catch {
        data = {};
      }
    }
  }

  const title = typeof data.title === 'string' && data.title.trim() ? data.title.trim() : 'The 18th Place';
  const body = typeof data.body === 'string' ? data.body : '';
  const rawUrl = typeof data.url === 'string' ? data.url : '/';
  const safePath = rawUrl.startsWith('/') && !rawUrl.startsWith('//') ? rawUrl : '/';
  const tag = typeof data.tag === 'string' && data.tag.trim() ? data.tag.trim() : 'lom-notification';
  const priority = data.priority === 'high' ? 'high' : 'normal';

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/pwa-192x192.png',
      badge: '/favicon.png',
      tag,
      renotify: true,
      requireInteraction: priority === 'high',
      data: { url: safePath },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawUrl = event.notification && event.notification.data ? event.notification.data.url : '/';
  const safePath =
    typeof rawUrl === 'string' && rawUrl.startsWith('/') && !rawUrl.startsWith('//')
      ? rawUrl
      : '/';
  const targetUrl = new URL(safePath, self.location.origin).toString();

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientsList) => {
      for (const client of clientsList) {
        if (client.url.startsWith(self.location.origin)) {
          if (typeof client.navigate === 'function' && client.url !== targetUrl) {
            return client.navigate(targetUrl).then((navigated) => (navigated || client).focus());
          }
          return client.focus();
        }
      }
      return self.clients.openWindow(targetUrl);
    }),
  );
});
