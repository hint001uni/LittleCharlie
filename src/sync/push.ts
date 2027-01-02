import { Capacitor, registerPlugin } from '@capacitor/core';
import { getSupabaseClient } from '@/db/sync';
import type { PushPreferences } from '@/types/models';

interface NativePushPluginApi {
  getFcmToken(): Promise<{ token: string }>;
}

const NativeTimerNotification = registerPlugin<NativePushPluginApi>('TimerNotification');
const FCM_TOKEN_STORAGE_KEY = 'lc_fcm_token';

function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export function getStoredFcmEndpoint(): string | undefined {
  try {
    const token = localStorage.getItem(FCM_TOKEN_STORAGE_KEY);
    return token ? `fcm:${token}` : undefined;
  } catch {
    return undefined;
  }
}

export const DEFAULT_PUSH_PREFS: PushPreferences = {
  medsDue: true,
  nextNap: true,
  healthAlerts: true,
  priceDrops: false,
  partnerUpdates: true
};

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function isPushSupported(): boolean {
  if (isNativeAndroid()) return true;
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function isVapidConfigured(): boolean {
  if (isNativeAndroid()) return true;
  return Boolean(import.meta.env.VITE_VAPID_PUBLIC_KEY);
}

export async function getPushStatus(): Promise<{
  supported: boolean;
  vapidConfigured: boolean;
  permission: NotificationPermission | 'unsupported';
  subscribed: boolean;
}> {
  if (isNativeAndroid()) {
    const hasToken = Boolean(getStoredFcmEndpoint());
    return {
      supported: true,
      vapidConfigured: true,
      permission: hasToken ? 'granted' : 'default',
      subscribed: hasToken
    };
  }
  if (!isPushSupported()) {
    return { supported: false, vapidConfigured: isVapidConfigured(), permission: 'unsupported', subscribed: false };
  }
  let subscribed = false;
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    subscribed = Boolean(sub);
  } catch {
    subscribed = false;
  }
  return {
    supported: true,
    vapidConfigured: isVapidConfigured(),
    permission: Notification.permission,
    subscribed
  };
}

export async function subscribeToWebPush(params: {
  householdId: string;
  prefs: PushPreferences;
  quietStart: string;
  quietEnd: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (isNativeAndroid()) {
    const client = await getSupabaseClient();
    if (!client) return { ok: false, error: 'Cloud sync must be unlocked to register background push.' };
    const { data: sessionData } = await client.auth.getSession();
    if (!sessionData.session) return { ok: false, error: 'Sign in with your family passphrase first.' };

    try {
      const { token } = await NativeTimerNotification.getFcmToken();
      if (!token) return { ok: false, error: 'Could not obtain Android FCM token.' };
      const endpoint = `fcm:${token}`;
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Australia/Adelaide';
      const { error } = await client.from('push_subscriptions').upsert(
        {
          endpoint,
          household_id: params.householdId,
          p256dh: 'fcm',
          auth: 'fcm',
          prefs: params.prefs,
          timezone,
          quiet_start: params.quietStart,
          quiet_end: params.quietEnd,
          updated_at: new Date().toISOString()
        },
        { onConflict: 'endpoint' }
      );
      if (error) return { ok: false, error: error.message };
      try {
        localStorage.setItem(FCM_TOKEN_STORAGE_KEY, token);
      } catch {
        // Ignore storage errors
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Failed to enable Android push.' };
    }
  }

  if (!isPushSupported()) return { ok: false, error: 'Push notifications are not supported in this browser.' };
  const vapidPublicKey = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined;
  if (!vapidPublicKey) return { ok: false, error: 'Push notifications are not configured on this deployment yet.' };

  const client = await getSupabaseClient();
  if (!client) return { ok: false, error: 'Cloud sync must be unlocked to register background push.' };
  const { data: sessionData } = await client.auth.getSession();
  if (!sessionData.session) return { ok: false, error: 'Sign in with your family passphrase first.' };

  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return { ok: false, error: 'Notification permission was not granted.' };

  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidPublicKey)
      });
    }

    const json = sub.toJSON();

    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Australia/Adelaide';
    const { error } = await client.from('push_subscriptions').upsert(
      {
        endpoint: sub.endpoint,
        household_id: params.householdId,
        p256dh: json.keys?.p256dh ?? '',
        auth: json.keys?.auth ?? '',
        prefs: params.prefs,
        timezone,
        quiet_start: params.quietStart,
        quiet_end: params.quietEnd,
        updated_at: new Date().toISOString()
      },
      { onConflict: 'endpoint' }
    );
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to enable push.' };
  }
}

export async function unsubscribeFromWebPush(): Promise<void> {
  if (isNativeAndroid()) {
    const endpoint = getStoredFcmEndpoint();
    try {
      localStorage.removeItem(FCM_TOKEN_STORAGE_KEY);
    } catch {
      // Ignore
    }
    if (endpoint) {
      try {
        const client = await getSupabaseClient();
        if (client) {
          await client.from('push_subscriptions').delete().eq('endpoint', endpoint);
        }
      } catch {
        // Ignore
      }
    }
    return;
  }
  if (!isPushSupported()) return;
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (!sub) return;
    const endpoint = sub.endpoint;
    await sub.unsubscribe();
    const client = await getSupabaseClient();
    if (client) {
      await client.from('push_subscriptions').delete().eq('endpoint', endpoint);
    }
  } catch {
    // Ignore cleanup errors
  }
}

export async function syncNativeFcmTokenIfChanged(params: {
  householdId: string;
  prefs: PushPreferences;
  quietStart: string;
  quietEnd: string;
}): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    const client = await getSupabaseClient();
    if (!client) return;
    const { data: sessionData } = await client.auth.getSession();
    if (!sessionData.session) return;
    const { token } = await NativeTimerNotification.getFcmToken();
    if (!token) return;
    const prevEndpoint = getStoredFcmEndpoint();
    const nextEndpoint = `fcm:${token}`;
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Australia/Adelaide';
    const { error } = await client.from('push_subscriptions').upsert(
      {
        endpoint: nextEndpoint,
        household_id: params.householdId,
        p256dh: 'fcm',
        auth: 'fcm',
        prefs: params.prefs,
        timezone,
        quiet_start: params.quietStart,
        quiet_end: params.quietEnd,
        updated_at: new Date().toISOString()
      },
      { onConflict: 'endpoint' }
    );
    if (!error) {
      if (prevEndpoint && prevEndpoint !== nextEndpoint) {
        await client.from('push_subscriptions').delete().eq('endpoint', prevEndpoint);
      }
      try {
        localStorage.setItem(FCM_TOKEN_STORAGE_KEY, token);
      } catch {
        // Ignore storage errors
      }
    }
  } catch {
    // Best effort
  }
}

export async function syncWebPushSubscriptionIfGranted(params: {
  householdId: string;
  prefs: PushPreferences;
  quietStart: string;
  quietEnd: string;
}): Promise<boolean> {
  if (isNativeAndroid()) return false;
  if (!isPushSupported() || !isVapidConfigured()) return false;
  if (Notification.permission !== 'granted') return false;

  const vapidPublicKey = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined;
  if (!vapidPublicKey) return false;

  try {
    const client = await getSupabaseClient();
    if (!client) return false;
    const { data: sessionData } = await client.auth.getSession();
    if (!sessionData.session) return false;

    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidPublicKey)
      });
    }
    const json = sub.toJSON();
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Australia/Adelaide';
    const { error } = await client.from('push_subscriptions').upsert(
      {
        endpoint: sub.endpoint,
        household_id: params.householdId,
        p256dh: json.keys?.p256dh ?? '',
        auth: json.keys?.auth ?? '',
        prefs: params.prefs,
        timezone,
        quiet_start: params.quietStart,
        quiet_end: params.quietEnd,
        updated_at: new Date().toISOString()
      },
      { onConflict: 'endpoint' }
    );
    return !error;
  } catch {
    return false;
  }
}

export async function syncPushPreferences(params: {
  householdId: string;
  prefs: PushPreferences;
  quietStart: string;
  quietEnd: string;
}): Promise<void> {
  if (isNativeAndroid()) {
    const endpoint = getStoredFcmEndpoint();
    if (!endpoint) return;
    try {
      const client = await getSupabaseClient();
      if (!client) return;
      await client
        .from('push_subscriptions')
        .update({
          prefs: params.prefs,
          quiet_start: params.quietStart,
          quiet_end: params.quietEnd,
          updated_at: new Date().toISOString()
        })
        .eq('endpoint', endpoint)
        .eq('household_id', params.householdId);
    } catch {
      // Best effort
    }
    return;
  }
  if (!isPushSupported()) return;
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (!sub) return;
    const client = await getSupabaseClient();
    if (!client) return;
    await client
      .from('push_subscriptions')
      .update({
        prefs: params.prefs,
        quiet_start: params.quietStart,
        quiet_end: params.quietEnd,
        updated_at: new Date().toISOString()
      })
      .eq('endpoint', sub.endpoint)
      .eq('household_id', params.householdId);
  } catch {
    // Best effort
  }
}

export async function schedulePushReminder(params: {
  id: string;
  householdId: string;
  category: 'medsDue' | 'nextNap' | 'healthAlerts' | 'priceDrops' | 'partnerUpdates';
  urgent: boolean;
  dueAtUtc: string;
  title: string;
  body: string;
}): Promise<void> {
  try {
    const client = await getSupabaseClient();
    if (!client) return;
    const { data: sessionData } = await client.auth.getSession();
    if (!sessionData.session) return;
    await client.from('push_reminders').upsert(
      {
        id: params.id,
        household_id: params.householdId,
        category: params.category,
        urgent: params.urgent,
        due_at: params.dueAtUtc,
        title: params.title,
        body: params.body,
        sent_at: null,
        updated_at: new Date().toISOString()
      },
      { onConflict: 'id' }
    );
  } catch {
    // Offline-first: never block local logging if push scheduling fails
  }
}

export async function cancelPushReminder(id: string, householdId?: string): Promise<void> {
  try {
    const client = await getSupabaseClient();
    if (!client) return;
    const { data: sessionData } = await client.auth.getSession();
    if (!sessionData.session) return;
    let query = client.from('push_reminders').delete().eq('id', id);
    if (householdId) {
      query = query.eq('household_id', householdId);
    }
    await query;
  } catch {
    // Best effort
  }
}

export async function sendPartnerTimerPush(params: {
  householdId: string;
  id: string;
  title: string;
  body: string;
  startMs?: number;
  recordId?: string;
  silent?: boolean;
  leftSeconds?: number;
  rightSeconds?: number;
  activeSideStartedMs?: number;
}): Promise<void> {
  try {
    const client = await getSupabaseClient();
    if (!client) return;
    const { data: sessionData } = await client.auth.getSession();
    if (!sessionData.session) return;
    // Shift due_at 5s into the past so client-ahead clock skew never causes immediate dispatch to miss the row
    await schedulePushReminder({
      id: params.id,
      householdId: params.householdId,
      category: 'partnerUpdates',
      urgent: true,
      dueAtUtc: new Date(Date.now() - 5000).toISOString(),
      title: params.title,
      body: params.body
    });
    let excludeEndpoint: string | undefined;
    if (isNativeAndroid()) {
      excludeEndpoint = getStoredFcmEndpoint();
    } else if (isPushSupported()) {
      try {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        excludeEndpoint = sub?.endpoint;
      } catch {
        // Ignore if SW subscription lookup fails
      }
    }
    // Await immediate delivery to partner devices (excluding this originating phone)
    // so iOS Safari does not cancel the request when the app is immediately backgrounded.
    await client.functions.invoke('send-push', {
      body: {
        mode: 'cron',
        householdId: params.householdId,
        reminderId: params.id,
        ...(excludeEndpoint ? { excludeEndpoint } : {}),
        ...(typeof params.startMs === 'number' && Number.isFinite(params.startMs) ? { startMs: params.startMs } : {}),
        ...(params.recordId ? { recordId: params.recordId } : {}),
        ...(params.silent ? { silent: true } : {}),
        ...(typeof params.leftSeconds === 'number' ? { leftSeconds: params.leftSeconds } : {}),
        ...(typeof params.rightSeconds === 'number' ? { rightSeconds: params.rightSeconds } : {}),
        ...(typeof params.activeSideStartedMs === 'number' && Number.isFinite(params.activeSideStartedMs)
          ? { activeSideStartedMs: params.activeSideStartedMs }
          : {})
      }
    });
  } catch {
    // Offline-first: never block local logging
  }
}

export async function sendTestPush(
  householdId: string
): Promise<{ ok: boolean; sent?: number; total?: number; summary?: string; error?: string }> {
  try {
    const client = await getSupabaseClient();
    if (!client) return { ok: false, error: 'Cloud sync is not configured.' };
    const { data: sessionData } = await client.auth.getSession();
    if (!sessionData.session) return { ok: false, error: 'Sign in with your family passphrase first.' };

    const { data, error } = await client.functions.invoke('send-push', {
      body: { mode: 'test', householdId }
    });
    if (error) return { ok: false, error: error.message };
    const res = (data ?? {}) as {
      sent?: number;
      total?: number;
      details?: Array<{ channel: string; ok: boolean; status?: number; error?: string }>;
    };
    const sent = typeof res.sent === 'number' ? res.sent : 0;
    const total = typeof res.total === 'number' ? res.total : sent;
    const failed = (res.details ?? []).filter((d) => !d.ok);
    if (total === 0) {
      return { ok: false, sent: 0, total: 0, error: 'No phones registered for push yet. Tap Enable first.' };
    }
    if (failed.length > 0) {
      const reasons = failed.map((f) => `${f.channel}${f.status ? ` ${f.status}` : ''}${f.error ? `: ${f.error}` : ''}`).join('; ');
      return {
        ok: sent > 0,
        sent,
        total,
        summary: `Sent to ${sent}/${total} phones (${reasons})`,
        ...(sent === 0 ? { error: `Push failed (${reasons})` } : {})
      };
    }
    return { ok: true, sent, total, summary: `Test push sent to ${sent}/${total} phone${total === 1 ? '' : 's'}!` };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Test push failed.' };
  }
}
