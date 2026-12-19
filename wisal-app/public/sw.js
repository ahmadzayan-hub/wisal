// Service worker لتطبيق وصال: الشبكة أولاً ثم النسخة المخزّنة عند انقطاع الاتصال.
// لا يلمس أي طلب خارج /app ولا أي طلب لمزوّدي الذكاء الاصطناعي.
const CACHE = 'wisal-app-v2';
// عند التثبيت نخزّن الصفحة وملفاتها فوراً، حتى يعمل التطبيق بدون اتصال بعد أول زيارة مباشرة.
self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(CACHE);
      const res = await fetch('/app', { cache: 'reload' });
      if (!res.ok) return;
      const html = await res.clone().text();
      const urls = new Set(['/app/manifest.webmanifest', '/app/icon.svg', '/app/icon-192.png']);
      for (const m of html.matchAll(/(?:src|href)="(\/app\/[^"]+)"/g)) urls.add(m[1]);
      // الخط داخل ملف الـ CSS، فنقرأ الـ CSS ونخزّن ملف الخط معه.
      for (const u of [...urls].filter((x) => x.endsWith('.css'))) {
        try {
          const css = await (await fetch(u)).text();
          for (const f of css.matchAll(/url\((\/app\/[^)]+\.woff2)\)/g)) urls.add(f[1]);
        } catch (e) { /* ignore */ }
      }
      await cache.put('/app', res);
      await Promise.all([...urls].map((u) => cache.add(u).catch(() => {})));
    } catch (e) { /* فشل التخزين المسبق لا يمنع التثبيت */ }
  })());
});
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
  // فتح التطبيق بنص مشارَك (?text=...): لا نرسل النص إلى الخادم ولا نخزّنه.
  // نجلب الصفحة بدون الاستعلام، والصفحة تقرأ النص من شريط العنوان ثم تمسحه.
  if (request.mode === 'navigate' && url.search) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const response = await fetch('/app');
        if (!response.ok || response.type !== 'basic') throw new Error('shell');
        cache.put('/app', response.clone());
        // رد التنقل لا يُقبل إن كان ناتجاً عن إعادة توجيه، فنعيد بناءه.
        return response.redirected
          ? new Response(response.body, { status: response.status, statusText: response.statusText, headers: response.headers })
          : response;
      } catch (error) {
        return (await cache.match('/app')) || (await cache.match('/app/')) || Response.error();
      }
    })());
    return;
  }
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const response = await fetch(request);
      // لا نخزّن أي طلب يحمل استعلاماً، حتى لا يبقى نص في الكاش.
      if (response.ok && response.type === 'basic' && !url.search) cache.put(request, response.clone());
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
