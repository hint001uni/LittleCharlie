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

  const targetTag = payload.tag || 'lc-push';
  const safeTitle = payload.title || 'LittleCharlie';

  const iconUrl = new URL('icons/icon-192.png', self.registration.scope).href;
  const badgeUrl = new URL('icons/badge-96.png', self.registration.scope).href;

  const options = {
    body: payload.body || '',
    tag: targetTag,
    renotify: true,
    icon: iconUrl,
    badge: badgeUrl,
    data: { url: payload.url || './' }
  };

  const task = pushQueue.then(async () => {
    const existing = await self.registration.getNotifications({ tag: targetTag });
    for (const n of existing) n.close();
    if (payload.action === 'timer_start') {
      const oppositeTag =
        targetTag === 'lc-active-sleep'
          ? 'lc-active-feed'
          : targetTag === 'lc-active-feed'
            ? 'lc-active-sleep'
            : null;
      if (oppositeTag) {
        const opp = await self.registration.getNotifications({ tag: oppositeTag });
        for (const n of opp) n.close();
      }
    }
    // Always show a visible notification on Web Push so iOS Safari never revokes the subscription
    await self.registration.showNotification(safeTitle, options);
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
