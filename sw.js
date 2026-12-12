// Service worker: сохраняет сайт на телефоне, чтобы он открывался при плохом интернете.
// Стратегия: сначала сеть (свежие данные), при ошибке — сохранённая копия.
// При изменении файлов увеличьте версию.
const CACHE = 'satyly-v10';
const FILES = [
  './', 'index.html', 'style.css', 'app.js', 'config.js', 'manifest.json',
  'logic/match.js', 'logic/compare.js', 'logic/step0.js', 'logic/code.js', 'logic/text.js',
  'logic/sheet.js', 'logic/outbox.js', 'logic/sus.js', 'logic/stats.js', 'logic/transfer.js',
  'i18n/ru.json', 'i18n/kk.json',
  'data/ladders.json', 'data/cities.json', 'data/step0.json', 'data/meetings.json', 'data/answers.json', 'data/interests.json', 'data/facts.json',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    fetch(request)
      .then((response) => {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(request, copy));
        return response;
      })
      .catch(() => caches.match(request, { ignoreSearch: true })),
  );
});
