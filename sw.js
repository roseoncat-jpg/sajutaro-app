/*!
 * sw.js — 오프라인에서도 화면이 열리도록 앱 껍데기(HTML·CSS·JS·아이콘)를 저장합니다.
 * AI 답변은 저장하지 않습니다. (API 요청은 캐시하지 않고 그대로 서버로 보냅니다)
 * 앱을 고친 뒤에는 아래 VERSION 글자를 바꿔 주세요. 그래야 새 파일로 바뀝니다.
 */
const VERSION = 'sajutaro-v2.3.31';
const SHELL = [
  './',
  './index.html',
  './styles.css',
  './saju.js',
  './tarot.js',
  './prompts.js',
  './report-text.js',
  './report.js',
  './brand.js',
  './promo.js',
  './landing.js',
  './app.js',
  './vendor/html2canvas.min.js',
  './vendor/jspdf.umd.min.js',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './assets/landing/peony.webp',
  './assets/landing/hanok.webp',
  './assets/landing/tarot.webp',
  './assets/landing/plum.webp',
  './assets/landing/moon.webp',
  './assets/covers/plum_ivory.webp',
  './assets/covers/peony_gold.webp',
  './assets/covers/navy_astrolabe.webp',
  './assets/covers/mint_cranes.webp',
];

self.addEventListener('install', (event) => {
  // HTTP 캐시에 남은 옛 파일을 쓰지 않고, 지금 서버에 있는 파일로 새로 채운다
  event.waitUntil(
    caches.open(VERSION)
      .then((cache) => Promise.all(SHELL.map((url) =>
        fetch(new Request(url, { cache: 'reload' }))
          .then((res) => { if (res && res.ok) return cache.put(url, res); })
          .catch(() => {})
      )))
      .then(() => self.skipWaiting())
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
      fetch(req, { cache: 'no-cache' })
        .then((res) => {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put('./index.html', copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match('./index.html').then((r) => r || caches.match('./')))
    );
    return;
  }

  // 나머지 파일도 새 것을 먼저(온라인이면) — 저장된 것은 네트워크가 안 될 때만 쓴다.
  // (v2.3.31: 저장된 것을 먼저 주면 새 화면(HTML)과 옛 코드(app.js)가 섞여 새 단추가
  //  안 먹는 순간이 생겨서, 온라인일 때는 늘 새 파일을 받는다. 오프라인은 저장본으로 연다)
  event.respondWith(
    fetch(req, { cache: 'no-cache' })
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req))
  );
});
