/* 손길콜 AI — 오프라인에서도 열리게 하는 캐시 (서버 없이 기기에서만 동작) */
const VERSION = 'songilcall-v1.2.0';
const ASSETS = [
  './',
  './index.html',
  './terms.html',
  './privacy.html',
  './manifest.webmanifest',
  './icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './screenshots/home.png',
  './screenshots/call.png',
  './screenshots/note.png',
  './screenshots/quiz.png',
  './screenshots/scam.png',
  './assets/style.css?v=20261214b',
  './assets/data.js?v=20261214b',
  './assets/app.js?v=20261214b',
  './assets/scam/rules.js?v=20261214b',
  './assets/scam/engine.js?v=20261214b',
  './assets/scam/content.js?v=20261214b',
  './assets/scam/tests.js?v=20261214b',
  './assets/audio/home.mp3',
  './assets/audio/info.mp3',
  './assets/audio/note.mp3',
  './assets/audio/scam_warn.mp3',
  './assets/audio/scam_info.mp3',
  './assets/audio/about.mp3'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION).then((cache) =>
      Promise.all(ASSETS.map((url) => cache.add(url).catch(() => null)))
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // 외부 누리집 링크는 그대로 둡니다

  event.respondWith(
    caches.match(req, { ignoreSearch: false }).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const copy = res.clone();
          caches.open(VERSION).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      }).catch(() =>
        caches.match('./index.html').then((fallback) => fallback || Response.error())
      );
    })
  );
});
