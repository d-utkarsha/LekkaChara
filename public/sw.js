const CACHE_NAME = 'lekkachara-pwa-v21';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        cache.addAll([
          './',
          './index.html',
          './manifest.webmanifest',
          './icon-192.png',
          './icon-512.png',
          './icon-maskable.png',
        ])
      )
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(event.request)
      .then((res) => {
        const clone = res.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        return res;
      })
      .catch(() => caches.match(event.request).then((cached) => cached || caches.match('./')))
  );
});

self.addEventListener('push', (event) => {
  const base = self.location.origin + self.location.pathname.replace(/sw\.js$/, '');
  let payload = {};
  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = parsed && typeof parsed === 'object' ? parsed : { body: String(parsed || '') };
    } catch {
      payload = { body: event.data.text() };
    }
  }
  const rawTitle = typeof payload.title === 'string' ? payload.title.trim() : '';
  const rawBody = typeof payload.body === 'string' ? payload.body.trim() : '';
  const title = rawTitle && rawTitle !== 'undefined' ? rawTitle : 'LekkaChara — Daily Expense Reminder';
  const body =
    rawBody && rawBody !== 'undefined'
      ? rawBody
      : "Did you add today's expenses? Tap to log quickly.";
  const options = {
    body,
    icon: new URL('./icon-192.png', base).href,
    badge: new URL('./icon-192.png', base).href,
    tag: payload.tag || 'lekkachara-daily-reminder',
    renotify: true,
    vibrate: [140, 60, 140],
    data: { url: payload.url || './?add=1' },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const relUrl = (event.notification.data && event.notification.data.url) || './?add=1';
  const targetUrl = new URL(relUrl, self.location.origin + self.location.pathname.replace(/sw\.js$/, '')).href;
  const isQuickAddOnly = relUrl.includes('add=1') && !relUrl.includes('tab=') && !relUrl.includes('report=');
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.postMessage(
            isQuickAddOnly
              ? { type: 'OPEN_QUICK_ADD' }
              : { type: 'OPEN_NOTIFICATION_URL', url: targetUrl }
          );
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
