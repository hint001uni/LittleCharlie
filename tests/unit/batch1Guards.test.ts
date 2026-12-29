import { describe, expect, it, vi } from 'vitest';
import { predictSchedule } from '@/domain/predictions';
import { calculatePercentile, getReferenceCurve } from '@/domain/percentiles';
import { db, importAllDataJson } from '@/db/database';

describe('Batch 1 reliability & crash guards', () => {
  it('predictSchedule ignores malformed endUtc/startUtc without throwing RangeError', () => {
    const res = predictSchedule({
      ageMonths: 4,
      sleeps: [
        {
          id: 'sl-bad',
          childId: 'child-primary',
          kind: 'nap',
          startUtc: '2026-12-28T02:00:00.000Z',
          endUtc: 'not-a-date',
          pausedTotalSeconds: 0,
          updatedAt: '2026-12-28T03:00:00.000Z'
        }
      ],
      feeds: [
        {
          id: 'fd-bad',
          childId: 'child-primary',
          startUtc: 'bad-ts',
          mode: 'breast',
          updatedAt: '2026-12-28T03:00:00.000Z'
        }
      ],
      nowIso: '2026-12-29T05:00:00.000Z'
    });
    expect(Number.isFinite(Date.parse(res.nextNapUtc))).toBe(true);
    expect(Number.isFinite(Date.parse(res.nextFeedUtc))).toBe(true);
    expect(Number.isFinite(Date.parse(res.bedtimeUtc))).toBe(true);
  });

  it('calculatePercentile and getReferenceCurve handle negative, zero, NaN, and >60m safely', () => {
    const neg = calculatePercentile('weight', 'female', 6, -5);
    expect(Number.isFinite(neg.percentile)).toBe(true);
    expect(Number.isFinite(neg.zScore)).toBe(true);

    const nanAge = calculatePercentile('weight', 'male', Number.NaN, 7);
    expect(Number.isFinite(nanAge.percentile)).toBe(true);

    const curveNan = getReferenceCurve('weight', 'male', Number.NaN);
    expect(curveNan.length).toBeGreaterThan(0);

    const curveOver = getReferenceCurve('length', 'female', 84);
    expect(curveOver[curveOver.length - 1].ageMonths).toBeLessThanOrEqual(60);
  });

  it('importAllDataJson clears omitted tables instead of retaining stale local rows', async () => {
    vi.spyOn(db, 'transaction').mockImplementation((async (...args: unknown[]) => {
      const fn = args[args.length - 1] as () => Promise<void>;
      await fn();
    }) as unknown as typeof db.transaction);
    const clearedTables: string[] = [];
    vi.spyOn(db.syncQueue, 'clear').mockResolvedValue(undefined);
    for (const table of db.tables) {
      vi.spyOn(table, 'clear').mockImplementation((async () => {
        clearedTables.push(table.name);
      }) as never);
      if (table.name !== 'syncQueue') {
        vi.spyOn(table, 'bulkPut').mockResolvedValue('' as never);
      }
    }

    await importAllDataJson(
      JSON.stringify({
        version: 1,
        children: [{ id: 'child-primary', householdId: 'hh', name: 'Charlie', dob: '2026-06-01', sex: 'male', auState: 'SA', updatedAt: '2026-12-29T00:00:00.000Z' }]
      })
    );

    expect(clearedTables).toContain('sleeps');
    expect(clearedTables).toContain('temperatures');
    vi.restoreAllMocks();
  });
});
