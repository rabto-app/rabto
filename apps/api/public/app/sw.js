// تخزين هيكل التطبيق بس (مش بيانات) عشان يفتح بسرعة على الموبايل
const CACHE = 'rabto-app-v6';
const SHELL = ['/app/', '/app/app.js', '/app/app.css', '/app/manifest.webmanifest'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.pathname.startsWith('/api/')) return; // البيانات دايمًا من الشبكة
  e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request)));
});
