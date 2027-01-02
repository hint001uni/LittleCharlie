import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { createPendingActionDrainer, type QueuedNativeAction } from '@/domain/timerNotifications';

const root = resolve(process.cwd());

describe('Cross-device timer sync & push regression guards', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('forwards recordId and cloudSynced through createPendingActionDrainer', async () => {
    const startMs = Date.parse('2027-01-01T10:00:00.000Z');
    let queue: QueuedNativeAction[] = [
      { id: 'q1', action: 'start_sleep', timestampMs: startMs, recordId: 'sl-widget-1', cloudSynced: true }
    ];
    const received: Array<{ action: string; recordId?: string; cloudSynced?: boolean }> = [];

    const drainer = createPendingActionDrainer({
      peek: async () => [...queue],
      ack: async (ids) => {
        queue = queue.filter((q) => !ids.includes(q.id ?? ''));
      },
      onAction: async (ev) => {
        received.push({ action: ev.action, recordId: ev.recordId, cloudSynced: ev.cloudSynced });
      }
    });

    await drainer.drain();
    expect(received).toEqual([{ action: 'start_sleep', recordId: 'sl-widget-1', cloudSynced: true }]);
    expect(queue).toEqual([]);
  });

  it('sendPartnerTimerPush shifts due_at into the past, passes reminderId/recordId/silent, and awaits send-push', async () => {
    const upsertedReminders: Array<Record<string, unknown>> = [];
    const invokeCalls: Array<{ name: string; body: Record<string, unknown> }> = [];

    vi.doMock('@/db/sync', () => ({
      getSupabaseClient: vi.fn(async () => ({
        auth: {
          getSession: vi.fn(async () => ({ data: { session: { access_token: 'tok' } } }))
        },
        from: vi.fn(() => ({
          upsert: vi.fn(async (row: Record<string, unknown>) => {
            upsertedReminders.push(row);
            return { error: null };
          })
        })),
        functions: {
          invoke: vi.fn(async (name: string, opts: { body: Record<string, unknown> }) => {
            invokeCalls.push({ name, body: opts.body });
            return { data: { ok: true }, error: null };
          })
        }
      }))
    }));

    const { sendPartnerTimerPush } = await import('@/sync/push');
    const beforeMs = Date.now();
    await sendPartnerTimerPush({
      householdId: 'hh-1',
      id: 'sleep-end-pause-sl-42',
      title: 'Sleep paused',
      body: 'Paused at 12:12 am',
      recordId: 'sl-42',
      silent: true
    });

    expect(upsertedReminders).toHaveLength(1);
    const dueMs = Date.parse(String(upsertedReminders[0].due_at));
    expect(dueMs).toBeLessThan(beforeMs);

    expect(invokeCalls).toHaveLength(1);
    expect(invokeCalls[0].name).toBe('send-push');
    expect(invokeCalls[0].body).toMatchObject({
      mode: 'cron',
      householdId: 'hh-1',
      reminderId: 'sleep-end-pause-sl-42',
      recordId: 'sl-42',
      silent: true
    });
  });

  it('Android native widget sync uses goAsync(), HTTPS check, shared auth storage, and FCM timer_end silent handling', () => {
    const widgetCloudSync = readFileSync(
      resolve(root, 'android/app/src/main/java/au/littlecharlie/app/WidgetCloudSync.java'),
      'utf8'
    );
    const receiver = readFileSync(
      resolve(root, 'android/app/src/main/java/au/littlecharlie/app/TimerActionReceiver.java'),
      'utf8'
    );
    const messaging = readFileSync(
      resolve(root, 'android/app/src/main/java/au/littlecharlie/app/LittleCharlieMessagingService.java'),
      'utf8'
    );
    const plugin = readFileSync(
      resolve(root, 'android/app/src/main/java/au/littlecharlie/app/TimerNotificationPlugin.java'),
      'utf8'
    );

    expect(widgetCloudSync).toContain('https://');
    expect(widgetCloudSync).toContain('grant_type=refresh_token');
    expect(widgetCloudSync).toContain('REFRESH_LOCK');
    expect(widgetCloudSync).toContain('RECEIVER_DEADLINE_MS');
    expect(widgetCloudSync).toContain('household_id=eq.');
    expect(widgetCloudSync).toContain('/rest/v1/sync_records?on_conflict=id');
    expect(widgetCloudSync).toContain('/functions/v1/send-push');
    expect(widgetCloudSync).toContain('markPendingActionCloudSynced');

    expect(receiver).toContain('goAsync()');
    expect(receiver).toContain('WidgetCloudSync.dispatchFromReceiver');
    expect(receiver).toContain('"sl-" + UUID.randomUUID()');

    expect(messaging).toContain('data.get("recordId")');
    expect(messaging).toContain('data.get("leftSeconds")');
    expect(messaging).toContain('data.get("rightSeconds")');
    expect(messaging).toContain('"true".equals(data.get("silent"))');
    expect(messaging).toContain('TimerNotificationPlugin.clearActiveTimerNotification(this, tag)');

    expect(plugin).toContain('configureWidgetSync');
    expect(plugin).toContain('getAuthStorageItem');
    expect(plugin).toContain('setAuthStorageItem');
  });

  it('send-push Edge Function and push-sw support reminderId, high-urgency Web Push, silent timer_end, and renotify', () => {
    const sendPush = readFileSync(resolve(root, 'supabase/functions/send-push/index.ts'), 'utf8');
    const pushSw = readFileSync(resolve(root, 'public/push-sw.js'), 'utf8');

    expect(sendPush).toContain('body.reminderId && body.householdId');
    expect(sendPush).toContain("urgency: payload.urgent ? 'high' : 'normal'");
    expect(sendPush).toContain('recordId: matchedRecordId');
    expect(sendPush).toContain("silent: 'true'");
    expect(sendPush).toContain('pause|reset|del|switch');
    expect(sendPush).toContain('if (payload.silent)');

    expect(pushSw).toContain('renotify: true');
    expect(pushSw).toContain("payload.action === 'timer_start'");
  });

  it('cancelPushReminder scopes delete by household_id when provided', async () => {
    const eqCalls: Array<[string, string]> = [];
    const chain = {
      eq: vi.fn((col: string, val: string) => {
        eqCalls.push([col, val]);
        return chain;
      })
    };

    vi.doMock('@/db/sync', () => ({
      getSupabaseClient: vi.fn(async () => ({
        auth: {
          getSession: vi.fn(async () => ({ data: { session: { access_token: 'tok' } } }))
        },
        from: vi.fn(() => ({
          delete: vi.fn(() => chain)
        }))
      }))
    }));

    const { cancelPushReminder } = await import('@/sync/push');
    await cancelPushReminder('nap-child-primary', 'hh-family-1');

    expect(eqCalls).toEqual([
      ['id', 'nap-child-primary'],
      ['household_id', 'hh-family-1']
    ]);
  });

  it('syncWebPushSubscriptionIfGranted auto-registers granted iOS/Web PWA subscriptions without prompting', async () => {
    vi.stubEnv('VITE_VAPID_PUBLIC_KEY', 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U');

    const upsertedSubs: Array<Record<string, unknown>> = [];
    const fakeSub = {
      endpoint: 'https://web.push.apple.com/Q12345',
      toJSON: () => ({ keys: { p256dh: 'p256-key', auth: 'auth-key' } })
    };
    const subscribeMock = vi.fn(async () => fakeSub);

    vi.stubGlobal('Notification', { permission: 'granted' });
    vi.stubGlobal('PushManager', function PushManager() {});
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        ready: Promise.resolve({
          pushManager: {
            getSubscription: vi.fn(async () => null),
            subscribe: subscribeMock
          }
        })
      }
    });

    vi.doMock('@/db/sync', () => ({
      getSupabaseClient: vi.fn(async () => ({
        auth: {
          getSession: vi.fn(async () => ({ data: { session: { access_token: 'tok' } } }))
        },
        from: vi.fn(() => ({
          upsert: vi.fn(async (row: Record<string, unknown>) => {
            upsertedSubs.push(row);
            return { error: null };
          })
        }))
      }))
    }));

    const { syncWebPushSubscriptionIfGranted, DEFAULT_PUSH_PREFS } = await import('@/sync/push');
    const ok = await syncWebPushSubscriptionIfGranted({
      householdId: 'hh-1',
      prefs: DEFAULT_PUSH_PREFS,
      quietStart: '22:00',
      quietEnd: '07:00'
    });

    expect(ok).toBe(true);
    expect(subscribeMock).toHaveBeenCalledTimes(1);
    expect(upsertedSubs).toHaveLength(1);
    expect(upsertedSubs[0]).toMatchObject({
      endpoint: 'https://web.push.apple.com/Q12345',
      household_id: 'hh-1',
      p256dh: 'p256-key',
      auth: 'auth-key'
    });

    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('replays an offline widget start -> switch -> stop sequence strictly in order without losing recordIds', async () => {
    const t0 = Date.parse('2027-01-01T13:00:00.000Z');
    const t1 = t0 + 60_000;
    const t2 = t0 + 300_000;
    let queue: QueuedNativeAction[] = [
      { id: 'q1', action: 'start_feed', timestampMs: t0, recordId: 'fd-offline-1', cloudSynced: false },
      { id: 'q2', action: 'switch_feed', timestampMs: t1, recordId: 'fd-offline-1', cloudSynced: false },
      { id: 'q3', action: 'stop_feed', timestampMs: t2, recordId: 'fd-offline-1', cloudSynced: false }
    ];
    const trace: string[] = [];

    const drainer = createPendingActionDrainer({
      peek: async () => [...queue],
      ack: async (ids) => {
        queue = queue.filter((item) => !ids.includes(item.id ?? ''));
      },
      onAction: async (ev) => {
        trace.push(`${ev.action}:${ev.recordId}:${ev.timestampMs}:${ev.cloudSynced}`);
      }
    });

    await drainer.drain();
    expect(trace).toEqual([
      `start_feed:fd-offline-1:${t0}:false`,
      `switch_feed:fd-offline-1:${t1}:false`,
      `stop_feed:fd-offline-1:${t2}:false`
    ]);
    expect(queue).toEqual([]);
  });
});
