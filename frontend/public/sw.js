const CACHE = 'nuztracker-assets-v1';
const STATIC_PREFIXES = ['/assets/', '/icon.svg', '/favicon.svg'];

function isCacheableImage(res) {
  if (!res || res.status !== 200 || res.type !== 'basic' || res.redirected) return false;
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  return ct.startsWith('image/') || ct.startsWith('application/javascript') || ct.startsWith('text/css');
}

async function cacheFirst(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (isCacheableImage(res)) await cache.put(req, res.clone());
  return res;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }
  if (url.origin !== self.location.origin) return;

  const path = url.pathname;
  // Cache offline sprite assets under /api/sprites/*, bypass ALL live run/sync/SSE API calls
  if (path.startsWith('/api/sprites/')) {
    event.respondWith(cacheFirst(req));
    return;
  }
  if (path.startsWith('/api/')) return;
  if (path === '/manifest.webmanifest' || path === '/sw.js') return;

  if (STATIC_PREFIXES.some((p) => path.startsWith(p))) {
    event.respondWith(cacheFirst(req));
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith('nuztracker-') && k !== CACHE).map((k) => caches.delete(k))),
    ).then(() => self.clients.claim()),
  );
});
