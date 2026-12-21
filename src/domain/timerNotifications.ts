import { Capacitor, registerPlugin } from '@capacitor/core';
import { formatLocalTime } from './time';

interface TimerNotificationPluginApi {
  showTimer(options: { tag: string; title: string; body: string; startMs: number }): Promise<void>;
  clearTimer(options: { tag: string }): Promise<void>;
  updateWidgetSummary(options: { summary: string }): Promise<void>;
  isIgnoringBatteryOptimizations(): Promise<{ ignoring: boolean }>;
  requestIgnoreBatteryOptimizations(): Promise<void>;
  consumePendingActions(): Promise<{ actions?: Array<{ action: string; timestampMs?: number }> }>;
  addListener(
    eventName: 'timerAction',
    listenerFunc: (data: { action: string; timestampMs?: number }) => void
  ): Promise<{ remove: () => Promise<void> }>;
}

export type NativeTimerAction = 'start_sleep' | 'stop_sleep' | 'start_feed' | 'stop_feed' | 'switch_feed';

export interface NativeTimerActionEvent {
  action: NativeTimerAction;
  timestampMs?: number;
}

export function updateNativeWidgetSummary(summary: string): void {
  if (!Capacitor.isNativePlatform()) return;
  void NativeTimerNotification.updateWidgetSummary({ summary }).catch(() => {});
}

export async function isIgnoringBatteryOptimizations(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return true;
  try {
    const res = await NativeTimerNotification.isIgnoringBatteryOptimizations();
    return Boolean(res?.ignoring);
  } catch {
    return true;
  }
}

export async function requestIgnoreBatteryOptimizations(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await NativeTimerNotification.requestIgnoreBatteryOptimizations();
  } catch {
    // Ignore
  }
}

export function subscribeNativeTimerActions(
  onAction: (event: NativeTimerActionEvent) => Promise<void> | void
): () => void {
  if (!Capacitor.isNativePlatform()) return () => {};
  let disposed = false;
  let removeHandle: (() => Promise<void>) | null = null;
  let chain = Promise.resolve();

  const enqueue = (ev: NativeTimerActionEvent) => {
    chain = chain.then(async () => {
      if (!disposed) {
        await onAction(ev);
      }
    }).catch(() => {});
  };

  const drainPending = () => {
    void NativeTimerNotification.consumePendingActions()
      .then(({ actions }) => {
        if (disposed || !Array.isArray(actions)) return;
        for (const item of actions) {
          if (item?.action) {
            enqueue({
              action: item.action as NativeTimerAction,
              timestampMs: typeof item.timestampMs === 'number' ? item.timestampMs : undefined
            });
          }
        }
      })
      .catch(() => {});
  };

  drainPending();

  const onVisibility = () => {
    if (document.visibilityState === 'visible') {
      drainPending();
    }
  };
  document.addEventListener('visibilitychange', onVisibility);

  void NativeTimerNotification.addListener('timerAction', (data) => {
    if (!disposed && data?.action) {
      enqueue({
        action: data.action as NativeTimerAction,
        timestampMs: typeof data.timestampMs === 'number' ? data.timestampMs : undefined
      });
    }
  })
    .then((handle) => {
      if (disposed) {
        void handle.remove();
      } else {
        removeHandle = handle.remove;
      }
    })
    .catch(() => {});

  return () => {
    disposed = true;
    document.removeEventListener('visibilitychange', onVisibility);
    if (removeHandle) void removeHandle();
  };
}

const NativeTimerNotification = registerPlugin<TimerNotificationPluginApi>('TimerNotification');

type TimerTag = 'lc-active-sleep' | 'lc-active-feed';

const lastShownByTag: Partial<Record<TimerTag, string>> = {};
const tagQueues: Partial<Record<TimerTag, Promise<void>>> = {};

function enqueueForTag(tag: TimerTag, fn: () => Promise<void>): Promise<void> {
  const prev = tagQueues[tag] ?? Promise.resolve();
  const next = prev.then(fn, fn);
  tagQueues[tag] = next;
  return next;
}

// Shows a static, always-accurate start-time notification on Android/iOS installed PWAs
// (mobile OS suspends PWA JS timers in the background, so a ticking HH:MM counter freezes)
export function showActiveTimerNotification(params: {
  tag: TimerTag;
  title: string;
  body: string;
  timestampMs?: number;
}): Promise<void> {
  const key = `${params.title}|${params.body}`;
  if (lastShownByTag[params.tag] === key) return Promise.resolve();
  lastShownByTag[params.tag] = key;

  return enqueueForTag(params.tag, async () => {
    if (Capacitor.isNativePlatform()) {
      try {
        await NativeTimerNotification.showTimer({
          tag: params.tag,
          title: params.title,
          body: params.body,
          startMs: params.timestampMs && Number.isFinite(params.timestampMs) ? params.timestampMs : Date.now()
        });
      } catch {
        // Ignore native notification errors
      }
      return;
    }

    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.ready;
        const existing = await reg.getNotifications({ tag: params.tag });
        if (existing.some((n) => n.title === params.title && n.body === params.body)) {
          return;
        }
        for (const n of existing) n.close();
        const iconUrl = new URL('icons/icon-192.png', reg.scope).href;
        const badgeUrl = new URL('icons/badge-96.png', reg.scope).href;
        const options: NotificationOptions & { timestamp?: number } = {
          body: params.body,
          tag: params.tag,
          silent: true,
          requireInteraction: true,
          icon: iconUrl,
          badge: badgeUrl,
          ...(params.timestampMs && Number.isFinite(params.timestampMs) ? { timestamp: params.timestampMs } : {})
        };
        await reg.showNotification(params.title, options);
      }
    } catch {
      // Gracefully ignore on browsers that restrict persistent SW notifications
    }
  });
}

export function clearActiveTimerNotification(tag: TimerTag): Promise<void> {
  delete lastShownByTag[tag];
  return enqueueForTag(tag, async () => {
    if (Capacitor.isNativePlatform()) {
      try {
        await NativeTimerNotification.clearTimer({ tag });
      } catch {
        // Ignore
      }
      return;
    }
    if (!('serviceWorker' in navigator)) return;
    try {
      const reg = await navigator.serviceWorker.ready;
      const list = await reg.getNotifications({ tag });
      for (const n of list) n.close();
    } catch {
      // Ignore
    }
  });
}

export function notifySleepStarted(_childName: string, startUtc: string) {
  const started = formatLocalTime(startUtc);
  void showActiveTimerNotification({
    tag: 'lc-active-sleep',
    title: `Sleeping · since ${started}`,
    body: 'Tap to open timer',
    timestampMs: Date.parse(startUtc)
  });
}

export function notifyNursingStarted(_childName: string, side: 'L' | 'R', startUtc: string) {
  const started = formatLocalTime(startUtc);
  void showActiveTimerNotification({
    tag: 'lc-active-feed',
    title: `Nursing (${side}) · since ${started}`,
    body: 'Tap to open timer',
    timestampMs: Date.parse(startUtc)
  });
}
