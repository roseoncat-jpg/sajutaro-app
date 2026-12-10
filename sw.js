/*!
 * sw.js — 오프라인에서도 화면이 열리도록 앱 껍데기(HTML·CSS·JS·아이콘)를 저장합니다.
 * AI 답변은 저장하지 않습니다. (API 요청은 캐시하지 않고 그대로 서버로 보냅니다)
 * 앱을 고친 뒤에는 아래 VERSION 글자를 바꿔 주세요. 그래야 새 파일로 바뀝니다.
 */
const VERSION = 'sajutaro-v1.0.2';
const SHELL = [
  './',
  './index.html',
  './styles.css',
  './saju.js',
  './tarot.js',
  './prompts.js',
  './app.js',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function isApi(url) {
  return /(^|\.)api\.openai\.com$/.test(url.hostname) ||
    /(^|\.)anthropic\.com$/.test(url.hostname) ||
    /(^|\.)generativelanguage\.googleapis\.com$/.test(url.hostname);
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin && isApi(url)) return; // AI 호출은 손대지 않는다
  if (url.origin !== location.origin) return;

  // 화면(HTML)은 새 것을 먼저, 없으면 저장된 것
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put('./index.html', copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match('./index.html').then((r) => r || caches.match('./')))
    );
    return;
  }

  // 나머지 파일은 저장된 것 먼저, 뒤에서 새 것으로 갱신
  event.respondWith(
    caches.match(req).then((cached) => {
      const network = fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
