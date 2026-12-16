/* Qeemat PWA shell service worker.
 *
 * Caches the static app shell and hashed build assets so an installed web app
 * can reopen offline. Live retailer requests still go through /__qeemat/proxy
 * and are deliberately never cached here: price data is handled by the app's
 * own AsyncStorage caches and snapshot visibility rules.
 */
const CACHE_PREFIX = 'qeemat-shell-v';
const CACHE_NAME = `${CACHE_PREFIX}2`;
const HOME = '/';
const APP_SHELL = [
  HOME,
  '/manifest.webmanifest',
  '/icons/icon-32.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && /^\d+$/.test(key.slice(CACHE_PREFIX.length)) && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') {
    return;
  }
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/__qeemat/proxy')) {
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(navigate(request, url));
    return;
  }

  event.respondWith(staticAsset(request, url));
});

async function matchShell(key) {
  try {
    const cache = await caches.open(CACHE_NAME);
    return await cache.match(key);
  } catch {
    return undefined;
  }
}

async function saveToShell(key, response) {
  try {
    const copy = response.clone();
    const cache = await caches.open(CACHE_NAME);
    await cache.put(key, copy);
  } catch {
    // A cache write failure should not prevent use of the network response.
  }
}

async function navigate(request, url) {
  let response;
  try {
    response = await fetch(request);
  } catch {
    return (await matchShell(HOME)) || Response.error();
  }

  // Keep the last working home page. Other routes, redirects and server
  // error pages must not replace the canonical offline entry.
  if (url.pathname === HOME && !url.search &&
      response.status === 200 && !response.redirected &&
      /^text\/html(?:\s*;|$)/i.test(response.headers.get('content-type') || '')) {
    await saveToShell(HOME, response);
  }
  return response;
}

async function staticAsset(request, url) {
  const cached = await matchShell(request);
  if (cached) {
    return cached;
  }

  let response;
  try {
    response = await fetch(request);
  } catch {
    return Response.error();
  }

  if (response.ok && (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/'))) {
    await saveToShell(request, response);
  }
  return response;
}
