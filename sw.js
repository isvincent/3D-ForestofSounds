/* =========================================================================
 * 森林自然聲景保護區 3D — Service Worker
 * 策略：
 *   1. 本站檔案（App Shell）：安裝時預先快取；之後 stale-while-revalidate
 *   2. 頁面導覽：network-first，離線時回退到快取的 index.html
 *   3. CDN 函式庫（Three.js / Tone.js / Tailwind / Google Fonts）：
 *      版本已鎖定，採 cache-first；安裝時盡力預抓，讓「第一次開過」即可離線
 * 發佈新版時請遞增 VERSION，舊快取會在 activate 時自動清除。
 * ========================================================================= */
const VERSION = 'v1.0.0';
const SHELL_CACHE = `forest-shell-${VERSION}`;
const CDN_CACHE = `forest-cdn-${VERSION}`;

const SHELL_ASSETS = [
  './',
  './index.html',
  './css/style.css',
  './js/app.js',
  './js/pwa.js',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-512.png',
  './icons/apple-touch-icon.png'
];

const CDN_ASSETS = [
  'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js',
  'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/controls/OrbitControls.js',
  'https://cdn.jsdelivr.net/npm/tone@14.8.49/build/Tone.js',
  'https://cdn.tailwindcss.com/3.4.17',
  'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Noto+Sans+TC:wght@400;500;700&display=swap'
];

const CDN_HOSTS = ['cdn.jsdelivr.net', 'cdn.tailwindcss.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const shell = await caches.open(SHELL_CACHE);
    await shell.addAll(SHELL_ASSETS);
    // CDN 預抓失敗不影響安裝（例如使用者當下網路不穩）
    const cdn = await caches.open(CDN_CACHE);
    await Promise.allSettled(CDN_ASSETS.map(async (url) => {
      const isScriptTag = url.includes('tailwindcss') || url.includes('tone@');
      const req = new Request(url, { mode: isScriptTag ? 'no-cors' : 'cors', credentials: 'omit' });
      const res = await fetch(req);
      if (res.ok || res.type === 'opaque') await cdn.put(url, res);
    }));
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((k) => k.startsWith('forest-') && k !== SHELL_CACHE && k !== CDN_CACHE)
      .map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

// 頁面要求立即套用新版本
self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // 1) 頁面導覽：network-first
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(req);
        const cache = await caches.open(SHELL_CACHE);
        cache.put('./index.html', fresh.clone());
        return fresh;
      } catch {
        return (await caches.match('./index.html')) || (await caches.match('./')) ||
          new Response('<h1>目前離線</h1><p>請連線後重新整理。</p>', { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
      }
    })());
    return;
  }

  // 2) CDN 資源：cache-first（URL 皆含固定版本號，內容不會變）
  if (CDN_HOSTS.includes(url.hostname)) {
    event.respondWith((async () => {
      const cached = await caches.match(req, { ignoreVary: true });
      if (cached) return cached;
      try {
        const res = await fetch(req);
        if (res.ok || res.type === 'opaque') {
          const cache = await caches.open(CDN_CACHE);
          cache.put(req, res.clone());
        }
        return res;
      } catch {
        return cached || Response.error();
      }
    })());
    return;
  }

  // 3) 本站靜態檔：stale-while-revalidate
  if (url.origin === self.location.origin) {
    event.respondWith((async () => {
      const cache = await caches.open(SHELL_CACHE);
      const cached = await cache.match(req, { ignoreSearch: true });
      const network = fetch(req).then((res) => {
        if (res.ok) cache.put(req, res.clone());
        return res;
      }).catch(() => cached);
      return cached || network;
    })());
  }
});
