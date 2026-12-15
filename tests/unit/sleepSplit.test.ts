import { describe, it, expect } from 'vitest';
import { splitSleepByLocalDate } from '@/domain/sleepSplit';
import type { SleepLog } from '@/types/models';

describe('splitSleepByLocalDate', () => {
  it('splits an overnight sleep cleanly across local midnight', () => {
    const start = new Date(2026, 11, 14, 21, 0, 0); // 9:00 PM local
    const end = new Date(2026, 11, 15, 6, 0, 0);    // 6:00 AM next day local
    const sleep: SleepLog = {
      id: 'sl-overnight',
      childId: 'c1',
      kind: 'night',
      startUtc: start.toISOString(),
      endUtc: end.toISOString(),
      updatedAt: end.toISOString()
    };

    const segs = splitSleepByLocalDate(sleep);
    expect(segs).toHaveLength(2);
    expect(segs[0].durationMins).toBe(180); // 3h on Day 1
    expect(segs[0].endMin).toBe(1440);
    expect(segs[1].durationMins).toBe(360); // 6h on Day 2
    expect(segs[1].startMin).toBe(0);
    expect(segs[1].endMin).toBe(360);
  });

  it('keeps a same-day nap as a single segment', () => {
    const start = new Date(2026, 11, 14, 13, 0, 0);
    const end = new Date(2026, 11, 14, 14, 30, 0);
    const sleep: SleepLog = {
      id: 'sl-nap',
      childId: 'c1',
      kind: 'nap',
      startUtc: start.toISOString(),
      endUtc: end.toISOString(),
      updatedAt: end.toISOString()
    };

    const segs = splitSleepByLocalDate(sleep);
    expect(segs).toHaveLength(1);
    expect(segs[0].durationMins).toBe(90);
  });
});
