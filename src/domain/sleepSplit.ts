import { getLocalDateKey } from './time';
import type { SleepLog } from '@/types/models';

export interface SleepDaySegment {
  sleep: SleepLog;
  dateKey: string;
  startMin: number; // 0..1440
  endMin: number;   // 0..1440
  durationMins: number;
}

/**
 * Splits a completed (or active) sleep across local midnight boundaries
 * so overnight sleeps (e.g. 9 PM to 6 AM) render cleanly on both Day 1 and Day 2
 * without overflowing the 24-hour Day timeline or skewing daily totals.
 */
export function splitSleepByLocalDate(sleep: SleepLog, fallbackEndIso?: string): SleepDaySegment[] {
  const startMs = Date.parse(sleep.startUtc);
  const endMs = Date.parse(sleep.endUtc ?? sleep.pausedAtUtc ?? fallbackEndIso ?? new Date().toISOString());
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
    return [];
  }

  const totalWallMs = endMs - startMs;
  const pausedMs = Math.max(0, Math.min(totalWallMs, (sleep.pausedTotalSeconds ?? 0) * 1000));
  const activeRatio = totalWallMs > 0 ? (totalWallMs - pausedMs) / totalWallMs : 1;

  const segments: SleepDaySegment[] = [];
  let cursorMs = startMs;
  let guard = 0;

  while (cursorMs < endMs && guard < 14) {
    guard++;
    const cur = new Date(cursorMs);
    const nextMidnight = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() + 1, 0, 0, 0, 0).getTime();
    const segEndMs = Math.min(endMs, nextMidnight);

    const startMin = cur.getHours() * 60 + cur.getMinutes() + cur.getSeconds() / 60;
    const endMin = segEndMs === nextMidnight
      ? 1440
      : (() => {
          const e = new Date(segEndMs);
          return e.getHours() * 60 + e.getMinutes() + e.getSeconds() / 60;
        })();

    const durationMins = Math.max(0, Math.round(((segEndMs - cursorMs) * activeRatio) / 60000));
    segments.push({
      sleep,
      dateKey: getLocalDateKey(new Date(cursorMs).toISOString()),
      startMin: Math.max(0, Math.min(1440, startMin)),
      endMin: Math.max(0, Math.min(1440, endMin)),
      durationMins
    });

    cursorMs = segEndMs;
  }

  return segments;
}
