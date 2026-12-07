// RABTO service worker — النسخة بتتولد من محتوى الملفات نفسها، مفيش رقم بيتعدل بإيد.
// القاعدة: اللي عنده نت دايمًا بياخد أحدث نسخة. الكاش للفتح من غير نت بس.
const VERSION = '__SW_VERSION__';
const CACHE = 'rabto-' + VERSION;
const SHELL = ['/app/', '/app/app.js', '/app/app.css', '/app/manifest.webmanifest', '/app/icon.svg', '/app/icon-192.png', '/app/icon-512.png', '/app/apple-touch-icon.png'];

self.addEventListener('install', (e) => {
    e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
    e.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
            .then(() => self.clients.claim())
            .then(() => self.clients.matchAll({ type: 'window' }))
            .then((clients) => clients.forEach((c) => c.postMessage({ type: 'rabto-updated', version: VERSION })))
    );
});

self.addEventListener('fetch', (e) => {
    const req = e.request;
    if (req.method !== 'GET') return;
    const url = new URL(req.url);
    if (url.origin !== self.location.origin) return;
    // الـ API مبيتخزنش أبدًا
    if (url.pathname.startsWith('/api/')) return;

    // الشبكة الأول دايمًا: اللي عنده نت بيشوف آخر نسخة فورًا، والكاش بديل وقت الانقطاع
    e.respondWith(
        fetch(req)
            .then((res) => {
                if (res && res.ok && (url.pathname.startsWith('/app/'))) {
                    const copy = res.clone();
                    caches.open(CACHE).then((c) => c.put(req, copy));
                }
                return res;
            })
            .catch(() => caches.match(req).then((hit) => hit || caches.match('/app/')))
    );
});
