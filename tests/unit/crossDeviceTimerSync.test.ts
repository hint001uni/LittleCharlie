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

    expect(pushSw).toContain('renotify: true');
    expect(pushSw).toContain("payload.action === 'timer_end' && payload.silent");
    expect(pushSw).toContain("payload.action === 'timer_start'");
  });
});
