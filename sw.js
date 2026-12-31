const CACHE_NAME = 'xiushen-maoxuan-pwa-v7';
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
  './css/tokens.css',
  './css/layout.css',
  './css/study.css',
  './css/hub.css',
  './css/rike.css',
  './css/responsive.css',
  './js/constants.js',
  './js/utils.js',
  './js/corpus.js',
  './js/state.js',
  './js/export.js',
  './js/sync.js',
  './js/ai.js',
  './js/study.js',
  './js/hub.js',
  './js/rike.js',
  './js/main.js'
];

const CORPUS_ASSETS = [
  './data/maoxuan_corpus_387.json.gz'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    Promise.all([
      caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)),
      caches.open(CORPUS_CACHE_NAME).then((cache) => cache.addAll(CORPUS_ASSETS))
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

  // Immutable compressed corpus: Cache-First for instant offline/online boot
  if (url.pathname.endsWith('/data/maoxuan_corpus_387.json.gz')) {
    event.respondWith(
      caches.open(CORPUS_CACHE_NAME).then((cache) =>
        cache.match(req).then((cached) => {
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

  // App shell (HTML/CSS/JS/icons/manifest): Network-First with offline cache fallback
  event.respondWith(
    fetch(req)
      .then((resp) => {
        if (resp && resp.status === 200) {
          const clone = resp.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
        }
        return resp;
      })
      .catch(() =>
        caches.match(req).then((cached) => {
          if (cached) return cached;
          if (req.mode === 'navigate') {
            return caches.match('./index.html');
          }
          return Response.error();
        })
      )
  );
});
