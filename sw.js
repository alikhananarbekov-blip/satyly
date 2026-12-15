// Service worker: сохраняет сайт на телефоне, чтобы он открывался при плохом интернете.
// Стратегия: сначала сеть (свежие данные); при ошибке или если сеть молчит > 3 с — сохранённая копия.
// При изменении файлов увеличьте версию.
// Файлы всегда сверяются с сервером (cache: 'no-cache' / 'reload'), иначе браузер мог взять
// новую страницу со старыми style.css и app.js из своего кэша — так кнопка темы ломалась на ПК.
const CACHE = 'satyly-v25';
const FILES = [
  './', 'index.html', 'style.css', 'app.js', 'config.js', 'manifest.json',
  'logic/match.js', 'logic/compare.js', 'logic/step0.js', 'logic/code.js', 'logic/text.js',
  'logic/sheet.js', 'logic/outbox.js', 'logic/sus.js', 'logic/stats.js', 'logic/transfer.js',
  'i18n/ru.json', 'i18n/kk.json',
  'data/ladders.json', 'data/cities.json', 'data/step0.json', 'data/meetings.json', 'data/answers.json', 'data/interests.json', 'data/facts.json', 'data/proof.json',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Медленный интернет: если сеть молчит дольше 3 с, а копия на телефоне есть — показываем копию,
// сеть докачивает свежий файл в фоне и обновляет кэш. Нет копии — ждём сеть, сколько нужно.
const NETWORK_WAIT_MS = 3000;

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  const network = fetch(request, { cache: 'no-cache' }).then((response) => {
    if (response.ok) {
      const copy = response.clone();
      caches.open(CACHE).then((cache) => cache.put(request, copy));
    }
    return response;
  });
  event.waitUntil(network.catch(() => {}));
  event.respondWith((async () => {
    const cached = await caches.match(request, { ignoreSearch: true });
    if (!cached) return network;
    const timeout = new Promise((resolve) => setTimeout(() => resolve(cached), NETWORK_WAIT_MS));
    return Promise.race([network.catch(() => cached), timeout]);
  })());
});
