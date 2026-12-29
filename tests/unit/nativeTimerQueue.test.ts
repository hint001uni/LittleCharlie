import { describe, it, expect } from 'vitest';
import { createPendingActionDrainer, type QueuedNativeAction } from '@/domain/timerNotifications';
import { isRecentlyWrittenLocally, markLocalWrite } from '@/db/sync';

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
});
