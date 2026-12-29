import { describe, it, expect } from 'vitest';
import { createPendingActionDrainer, type QueuedNativeAction } from '@/domain/timerNotifications';
import {
  compactSyncQueue,
  isRecentlyWrittenLocally,
  markLocalWrite,
  mergeRemoteSettingsPreservingLocal
} from '@/db/sync';

describe('createPendingActionDrainer', () => {
  it('replays overnight start_sleep and stop_sleep sequentially and acks only after completion', async () => {
    const startMs = Date.parse('2026-12-28T13:00:00.000Z'); // 11:30 pm ACDT
    const stopMs = Date.parse('2026-12-28T22:00:00.000Z'); // 8:30 am ACDT next day (9h overnight)
    let queue: QueuedNativeAction[] = [
      { id: 'a1', action: 'start_sleep', timestampMs: startMs },
      { id: 'a2', action: 'stop_sleep', timestampMs: stopMs }
    ];

    const log: string[] = [];
    const drainer = createPendingActionDrainer({
      peek: async () => [...queue],
      ack: async (ids) => {
        log.push(`ack:${ids.join(',')}`);
        queue = queue.filter((item) => !ids.includes(item.id ?? ''));
      },
      onAction: async (ev) => {
        log.push(`run:${ev.action}:${ev.timestampMs}`);
      }
    });

    // Fire two concurrent drains (e.g. timerAction event + visibilitychange)
    await Promise.all([drainer.drain(), drainer.drain()]);

    expect(log).toEqual([
      `run:start_sleep:${startMs}`,
      'ack:a1',
      `run:stop_sleep:${stopMs}`,
      'ack:a2'
    ]);
    expect(queue).toEqual([]);
  });

  it('keeps action unacknowledged and retries on next drain if handler throws', async () => {
    let queue: QueuedNativeAction[] = [
      { id: 'a1', action: 'stop_sleep', timestampMs: 1_700_000_000_000 }
    ];
    let attempts = 0;

    const drainer = createPendingActionDrainer({
      peek: async () => [...queue],
      ack: async (ids) => {
        queue = queue.filter((item) => !ids.includes(item.id ?? ''));
      },
      onAction: async () => {
        attempts += 1;
        if (attempts === 1) throw new Error('IndexedDB busy');
      }
    });

    await drainer.drain();
    expect(attempts).toBe(1);
    expect(queue).toHaveLength(1);

    await drainer.drain();
    expect(attempts).toBe(2);
    expect(queue).toHaveLength(0);
  });
});

describe('markLocalWrite immunity window', () => {
  it('protects recently written local records for 15s and expires cleanly', () => {
    const t0 = 1_700_000_000_000;
    markLocalWrite('sleeps', 'sl-99', t0);
    expect(isRecentlyWrittenLocally('sleeps:sl-99', t0 + 5_000)).toBe(true);
    expect(isRecentlyWrittenLocally('sleeps:sl-99', t0 + 16_000)).toBe(false);
  });

  it('compacts duplicate queued writes for the same record keeping the latest', () => {
    const compacted = compactSyncQueue([
      { id: 1, table: 'sleeps', recordId: 'sl-1', operation: 'upsert', payload: { endUtc: undefined }, createdAtUtc: '2026-12-28T13:00:00Z' },
      { id: 2, table: 'sleeps', recordId: 'sl-1', operation: 'upsert', payload: { endUtc: '2026-12-28T22:00:00Z' }, createdAtUtc: '2026-12-28T22:00:00Z' }
    ]);
    expect(compacted).toHaveLength(1);
    expect(compacted[0].id).toBe(2);
  });

  it('preserves device-local theme and UI prefs when merging remote settings', () => {
    const merged = mergeRemoteSettingsPreservingLocal(
      { id: 'default', theme: 'dark', predictionDisplay: 'countdown', pumpingEnabled: false, completedMilestones: [] },
      { id: 'default', theme: 'light', predictionDisplay: 'clock', pumpingEnabled: true, completedMilestones: ['m1'] }
    );
    expect(merged.theme).toBe('dark');
    expect(merged.predictionDisplay).toBe('countdown');
    expect(merged.pumpingEnabled).toBe(false);
    expect(merged.completedMilestones).toEqual(['m1']);
  });
});
