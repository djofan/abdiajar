/* Only public assets belong in this cache. Account data always uses the server. */
const CACHE_PREFIX = 'abdiajar-public-';
const CACHE_NAME = CACHE_PREFIX + 'v3';
const OFFLINE_URL = '/offline.html';
const PUBLIC_ASSETS = new Set([
  OFFLINE_URL, '/styles.css', '/mobile.css', '/operations.css', '/polish.css', '/shadcn-mobile.css', '/tryout.css', '/favicon.svg',
  '/logo-original.png', '/learning.svg', '/manifest.webmanifest',
  '/icons/icon-192.png', '/icons/icon-512.png', '/icons/maskable-512.png',
  '/icons/apple-touch-icon.png',
]);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll([...PUBLIC_ASSETS])));
  // Updates wait for an explicit user action. Never reload an ongoing tryout.
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data?.type === 'APPLY_UPDATE' && event.source?.url && new URL(event.source.url).origin === self.location.origin) {
    event.waitUntil(self.skipWaiting());
  }
});

async function publicAsset(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request);
    if (response.ok && response.type !== 'opaque') await cache.put(request, response.clone());
    return response;
  } catch (error) {
    const cached = await cache.match(request);
    if (cached) return cached;
    throw error;
  }
}

self.addEventListener('fetch', event => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname === '/api' || url.pathname.startsWith('/api/')) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(async () => {
      return await (await caches.open(CACHE_NAME)).match(OFFLINE_URL) || new Response('Koneksi terputus. Sambungkan internet lalu muat ulang Abdiajar.', {
        status: 503, headers: {'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store'},
      });
    }));
  } else if (PUBLIC_ASSETS.has(url.pathname) && !url.search) {
    event.respondWith(publicAsset(request));
  }
});
