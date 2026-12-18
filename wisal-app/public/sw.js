// Service worker لتطبيق وصال: الشبكة أولاً ثم النسخة المخزّنة عند انقطاع الاتصال.
// لا يلمس أي طلب خارج /app ولا أي طلب لمزوّدي الذكاء الاصطناعي.
const CACHE = 'wisal-app-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('wisal-app-') && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  const inApp = url.pathname === '/app' || url.pathname.startsWith('/app/');
  if (request.method !== 'GET' || url.origin !== self.location.origin || !inApp) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const response = await fetch(request);
      if (response.ok && response.type === 'basic') cache.put(request, response.clone());
      return response;
    } catch (error) {
      const cached = await cache.match(request);
      if (cached) return cached;
      if (request.mode === 'navigate') {
        const shell = (await cache.match('/app')) || (await cache.match('/app/'));
        if (shell) return shell;
      }
      return Response.error();
    }
  })());
});
