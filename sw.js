const CACHE = 'kanji-fb-v3';
const FILES = [
  'grid.html',
  'radicals.html',
  'workspace.html',
  'index.html',
  'style.css',
  'grid.css',
  'radicals.css',
  'workspace.css',
  'shared.js',
  'grid.js',
  'radicals.js',
  'workspace.js',
  'app.js',
  'explorer.js',
  'kanji_jlpt.js',
  'radical_data.js',
  'kanji_examples.js',
  'kanji_meanings.js',
  'manifest.json',
  'icon-192.png',
  'icon-512.png',
  'firebase_config.js',
  'sync.js',
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE).then(cache => cache.addAll(FILES))
  );
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', e => {
  e.respondWith(
    caches.match(e.request).then(cached => cached || fetch(e.request))
  );
});