import { formatLocalTime } from './time';

// Shows a static, always-accurate start-time notification on Android installed PWAs (never freezes like a ticking interval)
export async function showActiveTimerNotification(params: {
  tag: 'lc-active-sleep' | 'lc-active-feed';
  title: string;
  body: string;
}): Promise<void> {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.getNotifications({ tag: params.tag });
      for (const n of existing) n.close();
      const iconUrl = new URL('icons/icon-192.png', reg.scope).href;
      const badgeUrl = new URL('icons/badge-96.png', reg.scope).href;
      await reg.showNotification(params.title, {
        body: params.body,
        tag: params.tag,
        silent: true,
        requireInteraction: true,
        icon: iconUrl,
        badge: badgeUrl
      });
    }
  } catch {
    // Gracefully ignore on browsers that restrict persistent SW notifications
  }
}

export async function clearActiveTimerNotification(tag: 'lc-active-sleep' | 'lc-active-feed'): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.ready;
    const list = await reg.getNotifications({ tag });
    for (const n of list) n.close();
  } catch {
    // Ignore
  }
}

function formatElapsedHm(elapsedSeconds: number): string {
  const totalMins = Math.max(0, Math.floor(elapsedSeconds / 60));
  const hh = String(Math.floor(totalMins / 60)).padStart(2, '0');
  const mm = String(totalMins % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function notifySleepStarted(_childName: string, startUtc: string, elapsedSeconds = 0) {
  const started = formatLocalTime(startUtc);
  const hm = formatElapsedHm(elapsedSeconds);
  void showActiveTimerNotification({
    tag: 'lc-active-sleep',
    title: `Sleeping ${hm} · since ${started}`,
    body: `Started ${started} · ${hm} elapsed`
  });
}

export function notifyNursingStarted(_childName: string, side: 'L' | 'R', startUtc: string, elapsedSeconds = 0) {
  const started = formatLocalTime(startUtc);
  const hm = formatElapsedHm(elapsedSeconds);
  void showActiveTimerNotification({
    tag: 'lc-active-feed',
    title: `Nursing (${side}) ${hm} · since ${started}`,
    body: `Started ${started} · ${hm} elapsed`
  });
}
