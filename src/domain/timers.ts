import type { FeedLog, SleepLog } from '@/types/models';
import { formatLocalTime } from './time';

export function inferSleepKindByTime(utcIso: string = new Date().toISOString()): 'nap' | 'night' {
  const d = new Date(utcIso);
  if (Number.isNaN(d.getTime())) return 'nap';
  const hour = d.getHours() + d.getMinutes() / 60;
  return hour >= 18.5 || hour < 6 ? 'night' : 'nap';
}

export function getSleepElapsedSeconds(log: SleepLog, nowMs: number = Date.now()): number {
  const startMs = Date.parse(log.startUtc);
  if (Number.isNaN(startMs)) return 0;
  const endMs = log.endUtc
    ? Date.parse(log.endUtc)
    : log.pausedAtUtc
      ? Date.parse(log.pausedAtUtc)
      : nowMs;
  const rawSec = Math.max(0, Math.floor((endMs - startMs) / 1000));
  const pausedSec = Math.max(0, Math.floor(log.pausedTotalSeconds ?? 0));
  return Math.max(0, rawSec - pausedSec);
}

export function getNursingSideSeconds(log: FeedLog, side: 'L' | 'R', nowMs: number = Date.now()): number {
  const base = side === 'L' ? (log.leftSeconds ?? 0) : (log.rightSeconds ?? 0);
  if (!log.endUtc && log.activeSide === side && log.activeSideStartedUtc) {
    const startMs = Date.parse(log.activeSideStartedUtc);
    if (!Number.isNaN(startMs)) {
      return base + Math.max(0, Math.floor((nowMs - startMs) / 1000));
    }
  }
  return base;
}

export function getNursingTotalSeconds(log: FeedLog, nowMs: number = Date.now()): number {
  if (log.leftSeconds !== undefined || log.rightSeconds !== undefined || log.activeSide !== undefined) {
    return getNursingSideSeconds(log, 'L', nowMs) + getNursingSideSeconds(log, 'R', nowMs);
  }
  const startMs = Date.parse(log.startUtc);
  const endMs = log.endUtc ? Date.parse(log.endUtc) : nowMs;
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) return 0;
  return Math.max(0, Math.floor((endMs - startMs) / 1000));
}

export function formatPredictionLabel(
  targetUtc: string,
  display: 'clock' | 'countdown' = 'clock',
  nowMs: number = Date.now()
): string {
  if (display === 'clock') {
    return formatLocalTime(targetUtc);
  }
  const diffMins = Math.round((Date.parse(targetUtc) - nowMs) / 60000);
  if (diffMins <= 1) return 'now';
  if (diffMins < 60) return `in ${diffMins}m`;
  const h = Math.floor(diffMins / 60);
  const m = diffMins % 60;
  return m > 0 ? `in ${h}h ${m}m` : `in ${h}h`;
}

export function toLocalDateTimeInput(utcIso: string): string {
  const d = new Date(utcIso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromLocalDateTimeInput(localValue: string): string | null {
  if (!localValue) return null;
  const parsed = new Date(localValue);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

/** Preserve exact second-level original ISO when a datetime-local input was not edited by the user. */
export function resolveEditedTimestamp(inputValue: string, originalIso: string, fallbackIso: string = originalIso): string {
  if (inputValue === toLocalDateTimeInput(originalIso)) return originalIso;
  return fromLocalDateTimeInput(inputValue) ?? fallbackIso;
}

export function isAlertDismissed(
  alertId: string,
  dismissedAlerts?: Record<string, string>,
  nowMs: number = Date.now()
): boolean {
  const ts = dismissedAlerts?.[alertId];
  if (!ts) return false;
  const dismissedMs = Date.parse(ts);
  if (Number.isNaN(dismissedMs)) return false;
  // Static recurring alerts expire after 12h so genuine new episodes resurface; record-scoped alerts stay dismissed
  const isStatic = alertId === 'alert-wet-drought' || alertId === 'alert-feed-gap' || alertId === 'alert-low-sleep';
  if (isStatic) {
    return nowMs - dismissedMs < 12 * 3600 * 1000;
  }
  return true;
}
