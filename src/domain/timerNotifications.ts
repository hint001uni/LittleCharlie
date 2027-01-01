import { Capacitor, registerPlugin } from '@capacitor/core';
import { formatLocalTime } from './time';

interface TimerNotificationPluginApi {
  showTimer(options: {
    tag: string;
    title: string;
    body: string;
    startMs: number;
    recordId?: string;
    leftSeconds?: number;
    rightSeconds?: number;
    activeSideStartedMs?: number;
    pausedTotalSeconds?: number;
  }): Promise<void>;
  clearTimer(options: { tag: string }): Promise<void>;
  updateWidgetSummary(options: { summary: string; lastSleep?: string; lastFeed?: string }): Promise<void>;
  configureWidgetSync(options: {
    supabaseUrl: string;
    supabaseAnonKey: string;
    householdId: string;
    activeChildId: string;
    authStorageKey: string;
    fcmEndpoint?: string;
  }): Promise<void>;
  clearWidgetSync(): Promise<void>;
  getAuthStorageItem(options: { key: string }): Promise<{ value?: string | null }>;
  setAuthStorageItem(options: { key: string; value: string }): Promise<void>;
  removeAuthStorageItem(options: { key: string }): Promise<void>;
  isIgnoringBatteryOptimizations(): Promise<{ ignoring: boolean }>;
  requestIgnoreBatteryOptimizations(): Promise<void>;
  peekPendingActions(): Promise<{ actions?: QueuedNativeAction[] }>;
  ackPendingActions(options: { ids: string[] }): Promise<void>;
  addListener(
    eventName: 'timerAction',
    listenerFunc: (data: { pending?: boolean; action?: string; timestampMs?: number }) => void
  ): Promise<{ remove: () => Promise<void> }>;
}

export type NativeTimerAction = 'start_sleep' | 'stop_sleep' | 'start_feed' | 'stop_feed' | 'switch_feed';

export interface NativeTimerActionEvent {
  action: NativeTimerAction;
  timestampMs?: number;
  recordId?: string;
  cloudSynced?: boolean;
}

export interface QueuedNativeAction {
  id?: string;
  action: string;
  timestampMs?: number;
  recordId?: string;
  cloudSynced?: boolean;
}

export function configureNativeWidgetSync(options: {
  supabaseUrl: string;
  supabaseAnonKey: string;
  householdId: string;
  activeChildId: string;
  authStorageKey: string;
  fcmEndpoint?: string;
}): void {
  if (!Capacitor.isNativePlatform()) return;
  void NativeTimerNotification.configureWidgetSync(options).catch(() => {});
}

export function clearNativeWidgetSync(): void {
  if (!Capacitor.isNativePlatform()) return;
  void NativeTimerNotification.clearWidgetSync().catch(() => {});
}

export async function getNativeAuthStorageItem(key: string): Promise<string | null> {
  if (!Capacitor.isNativePlatform()) return null;
  try {
    const res = await NativeTimerNotification.getAuthStorageItem({ key });
    return typeof res?.value === 'string' ? res.value : null;
  } catch {
    return null;
  }
}

export async function setNativeAuthStorageItem(key: string, value: string): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await NativeTimerNotification.setAuthStorageItem({ key, value });
  } catch {
    // Ignore
  }
}

export async function removeNativeAuthStorageItem(key: string): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await NativeTimerNotification.removeAuthStorageItem({ key });
  } catch {
    // Ignore
  }
}

export function updateNativeWidgetSummary(summary: string, lastSleep?: string, lastFeed?: string): void {
  if (!Capacitor.isNativePlatform()) return;
  void NativeTimerNotification.updateWidgetSummary({ summary, lastSleep, lastFeed }).catch(() => {});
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

export function createPendingActionDrainer(deps: {
  peek: () => Promise<QueuedNativeAction[]>;
  ack: (ids: string[]) => Promise<void>;
  onAction: (event: NativeTimerActionEvent) => Promise<void> | void;
}) {
  let disposed = false;
  let chain = Promise.resolve();
  const seenIds = new Set<string>();

  const drain = (): Promise<void> => {
    chain = chain
      .then(async () => {
        if (disposed) return;
        const actions = await deps.peek();
        if (disposed || !Array.isArray(actions) || actions.length === 0) return;
        for (const item of actions) {
          if (disposed || !item?.action) continue;
          const id = typeof item.id === 'string' && item.id.length > 0 ? item.id : undefined;
          if (id && seenIds.has(id)) continue;
          if (id) seenIds.add(id);
          try {
            await deps.onAction({
              action: item.action as NativeTimerAction,
              timestampMs: typeof item.timestampMs === 'number' ? item.timestampMs : undefined,
              recordId: typeof item.recordId === 'string' && item.recordId.length > 0 ? item.recordId : undefined,
              cloudSynced: Boolean(item.cloudSynced)
            });
            if (id) {
              await deps.ack([id]);
            }
          } catch {
            // Release id so a later drain retries if DB/handler failed before committing
            if (id) seenIds.delete(id);
          }
        }
      })
      .catch(() => {});
    return chain;
  };

  return {
    drain,
    dispose: () => {
      disposed = true;
    }
  };
}

export function subscribeNativeTimerActions(
  onAction: (event: NativeTimerActionEvent) => Promise<void> | void,
  onInitialDrainComplete?: () => void
): () => void {
  if (!Capacitor.isNativePlatform()) {
    onInitialDrainComplete?.();
    return () => {};
  }
  let disposed = false;
  let removeHandle: (() => Promise<void>) | null = null;

  const drainer = createPendingActionDrainer({
    peek: async () => {
      const res = await NativeTimerNotification.peekPendingActions();
      return Array.isArray(res?.actions) ? res.actions : [];
    },
    ack: async (ids) => {
      await NativeTimerNotification.ackPendingActions({ ids });
    },
    onAction
  });

  void drainer.drain().finally(() => {
    if (!disposed) onInitialDrainComplete?.();
  });

  const onVisibility = () => {
    if (document.visibilityState === 'visible') {
      void drainer.drain();
    }
  };
  const onFocus = () => {
    void drainer.drain();
  };
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('focus', onFocus);

  void NativeTimerNotification.addListener('timerAction', () => {
    if (!disposed) {
      void drainer.drain();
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
    drainer.dispose();
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('focus', onFocus);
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
  recordId?: string;
  leftSeconds?: number;
  rightSeconds?: number;
  activeSideStartedMs?: number;
  pausedTotalSeconds?: number;
}): Promise<void> {
  const key = [
    params.title,
    params.body,
    params.recordId ?? '',
    params.timestampMs ?? '',
    params.leftSeconds ?? '',
    params.rightSeconds ?? '',
    params.activeSideStartedMs ?? '',
    params.pausedTotalSeconds ?? ''
  ].join('|');
  if (lastShownByTag[params.tag] === key) return Promise.resolve();
  lastShownByTag[params.tag] = key;

  return enqueueForTag(params.tag, async () => {
    if (Capacitor.isNativePlatform()) {
      try {
        await NativeTimerNotification.showTimer({
          tag: params.tag,
          title: params.title,
          body: params.body,
          startMs: params.timestampMs && Number.isFinite(params.timestampMs) ? params.timestampMs : Date.now(),
          ...(params.recordId ? { recordId: params.recordId } : {}),
          ...(typeof params.leftSeconds === 'number' ? { leftSeconds: params.leftSeconds } : {}),
          ...(typeof params.rightSeconds === 'number' ? { rightSeconds: params.rightSeconds } : {}),
          ...(typeof params.activeSideStartedMs === 'number' && Number.isFinite(params.activeSideStartedMs)
            ? { activeSideStartedMs: params.activeSideStartedMs }
            : {}),
          ...(typeof params.pausedTotalSeconds === 'number' ? { pausedTotalSeconds: params.pausedTotalSeconds } : {})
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

export function notifySleepStarted(
  _childName: string,
  startUtc: string,
  recordId?: string,
  pausedTotalSeconds?: number
) {
  const started = formatLocalTime(startUtc);
  void showActiveTimerNotification({
    tag: 'lc-active-sleep',
    title: `Sleeping · since ${started}`,
    body: 'Tap to open timer',
    timestampMs: Date.parse(startUtc),
    recordId,
    pausedTotalSeconds
  });
}

export function notifyNursingStarted(
  _childName: string,
  side: 'L' | 'R',
  startUtc: string,
  recordId?: string,
  sideCounters?: { leftSeconds?: number; rightSeconds?: number; activeSideStartedMs?: number }
) {
  const started = formatLocalTime(startUtc);
  void showActiveTimerNotification({
    tag: 'lc-active-feed',
    title: `Nursing (${side}) · since ${started}`,
    body: 'Tap to open timer',
    timestampMs: Date.parse(startUtc),
    recordId,
    leftSeconds: sideCounters?.leftSeconds,
    rightSeconds: sideCounters?.rightSeconds,
    activeSideStartedMs: sideCounters?.activeSideStartedMs
  });
}
