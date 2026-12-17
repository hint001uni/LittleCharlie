/* LittleCharlie background Web Push handler (imported by Workbox SW) */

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

  const inferredTag =
    payload.tag && payload.tag !== 'lc-push'
      ? payload.tag
      : /^Sleeping/i.test(payload.title)
        ? 'lc-active-sleep'
        : /^Nursing/i.test(payload.title)
          ? 'lc-active-feed'
          : 'lc-push';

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

  event.waitUntil(
    self.registration.getNotifications({ tag: inferredTag }).then((existing) => {
      for (const n of existing) n.close();
      return self.registration.showNotification(payload.title, options);
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || './';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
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
