/* LittleCharlie background Web Push handler (imported by Workbox SW) */

let pushQueue = Promise.resolve();

self.addEventListener('push', (event) => {
  let payload = {
    title: 'LittleCharlie',
    body: 'New reminder',
    tag: 'lc-push',
    url: './'
  };

  try {
    if (event.data) {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    }
  } catch {
    if (event.data) {
      payload.body = event.data.text();
    }
  }

  const inferredTag = /^Sleep/i.test(payload.title)
    ? 'lc-active-sleep'
    : /^Nursing/i.test(payload.title)
      ? 'lc-active-feed'
      : payload.tag || 'lc-push';

  const iconUrl = new URL('icons/icon-192.png', self.registration.scope).href;
  const badgeUrl = new URL('icons/badge-96.png', self.registration.scope).href;

  const options = {
    body: payload.body,
    tag: inferredTag,
    renotify: false,
    icon: iconUrl,
    badge: badgeUrl,
    data: { url: payload.url || './' }
  };

  const task = pushQueue.then(async () => {
    const existing = await self.registration.getNotifications({ tag: inferredTag });
    if (existing.some((n) => n.title === payload.title && n.body === payload.body)) {
      return;
    }
    for (const n of existing) n.close();
    await self.registration.showNotification(payload.title, options);
  });
  pushQueue = task.catch(() => {});
  event.waitUntil(task);
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawUrl = (event.notification.data && event.notification.data.url) || './';
  let safeUrl = self.registration.scope;
  try {
    const resolved = new URL(rawUrl, self.registration.scope);
    if (resolved.origin === self.location.origin) {
      safeUrl = resolved.href;
    }
  } catch {
    safeUrl = self.registration.scope;
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url && client.url.startsWith(self.location.origin) && 'focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(safeUrl);
      }
      return undefined;
    })
  );
});
