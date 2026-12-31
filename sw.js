const CACHE_NAME = 'xiushen-maoxuan-pwa-v25';
const CORPUS_CACHE_NAME = 'xiushen-maoxuan-corpus-v1';
const VALID_CACHES = [CACHE_NAME, CORPUS_CACHE_NAME];

const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './favicon.ico',
  './apple-touch-icon.png',
  './assets/icons/favicon-32.png',
  './assets/icons/favicon-64.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-maskable-192.png',
  './assets/icons/icon-maskable-512.png',
  './css/hub.css',
  './css/layout.css',
  './css/responsive.css',
  './css/rike.css',
  './css/study.css',
  './css/tokens.css',
  './js/ai.js',
  './js/cmdk.js',
  './js/constants.js',
  './js/corpus.js',
  './js/dialog.js',
  './js/export.js',
  './js/hub.js',
  './js/icons.js',
  './js/main.js',
  './js/rike.js',
  './js/state.js',
  './js/study.js',
  './js/sync.js',
  './js/utils.js',
  './data/books.json'
];

const CORPUS_ASSETS = [
  './assets/books/zxgm/p027_fig1.jpg',
  './assets/books/zxgm/p066_fig1.jpg',
  './assets/books/zxgm/p067_fig1.jpg',
  './assets/books/zxgm/p068_fig1.png',
  './assets/books/zxgm/p069_fig1.png',
  './assets/books/zxgm/p071_fig1.png',
  './assets/books/zxgm/p072_fig1.png',
  './assets/books/zxgm/p075_fig1.png',
  './assets/books/zxgm/p077_fig1.jpg',
  './assets/books/zxgm/p091_fig1.png',
  './assets/books/zxgm/p276_fig1.jpg',
  './assets/books/zxgm/p276_fig2.jpg',
  './assets/books/zxgm/p277_fig1.png',
  './assets/books/zxgm/p292_fig1.jpg',
  './data/maoxuan_corpus_387.json.gz',
  './data/zxgm_corpus.json.gz'
];

async function precacheFresh(cacheName, urls) {
  const cache = await caches.open(cacheName);
  await Promise.all(
    urls.map(async (url) => {
      const req = new Request(url, { cache: 'reload' });
      const resp = await fetch(req);
      if (!resp || !resp.ok) {
        throw new Error(`Failed to precache ${url}: ${resp ? resp.status : 'network'}`);
      }
      await cache.put(url, resp);
    })
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    Promise.all([
      precacheFresh(CACHE_NAME, APP_SHELL),
      caches.open(CORPUS_CACHE_NAME).then((cache) =>
        Promise.all(
          CORPUS_ASSETS.map(async (url) => {
            const existing = await cache.match(url);
            if (!existing) {
              const resp = await fetch(url);
              if (resp && resp.ok) await cache.put(url, resp);
            }
          })
        )
      )
    ]).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => !VALID_CACHES.includes(k))
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // Skip cross-origin API requests (GitHub REST API, Gemini/OpenAI API, etc.)
  if (url.origin !== self.location.origin) return;

  // Immutable compressed book corpora (*.json.gz) & book illustrations (/assets/books/):
  // Cache-First for instant offline/online boot without re-downloading on app shell updates
  if (/\/data\/[^/]+\.json\.gz$/.test(url.pathname) || url.pathname.includes('/assets/books/')) {
    event.respondWith(
      caches.open(CORPUS_CACHE_NAME).then((cache) =>
        cache.match(req, { ignoreSearch: true }).then((cached) => {
          if (cached) return cached;
          return fetch(req).then((resp) => {
            if (resp && resp.status === 200) {
              cache.put(req, resp.clone());
            }
            return resp;
          });
        })
      )
    );
    return;
  }

  // App shell (HTML/CSS/JS/icons/manifest):
  // Network-First with conditional HTTP revalidation (cache: 'no-cache') so GitHub Pages'
  // 10-minute max-age never serves stale CSS/JS mixed with fresh HTML, plus offline cache fallback.
  event.respondWith(
    fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' })
      .then((resp) => {
        if (resp && resp.status === 200) {
          const clone = resp.clone();
          const cleanUrl = url.origin + url.pathname;
          caches.open(CACHE_NAME).then((cache) => cache.put(cleanUrl, clone));
        }
        return resp;
      })
      .catch(() =>
        caches.match(req, { ignoreSearch: true }).then((cached) => {
          if (cached) return cached;
          if (req.mode === 'navigate') {
            return caches.match('./index.html');
          }
          return Response.error();
        })
      )
  );
});
