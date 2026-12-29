import type { ChildProfile } from '@/types/models';

export function nowUtc(): string {
  return new Date().toISOString();
}

export function diffMinutesUtc(startUtc: string, endUtc: string = nowUtc()): number {
  const start = Date.parse(startUtc);
  const end = Date.parse(endUtc);
  if (Number.isNaN(start) || Number.isNaN(end)) return 0;
  return Math.max(0, Math.round((end - start) / 60000));
}

export function diffSecondsUtc(startUtc: string, endUtc: string = nowUtc()): number {
  const start = Date.parse(startUtc);
  const end = Date.parse(endUtc);
  if (Number.isNaN(start) || Number.isNaN(end)) return 0;
  return Math.max(0, Math.floor((end - start) / 1000));
}

export function formatDurationMinutes(mins: number): string {
  const safe = Math.max(0, Math.round(mins));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function formatClockSeconds(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function splitClockSeconds(totalSec: number): { hh: string; mm: string; ss: string } {
  const safe = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return {
    hh: String(h).padStart(2, '0'),
    mm: String(m).padStart(2, '0'),
    ss: String(s).padStart(2, '0')
  };
}

const dateKeyFormatterCache = new Map<string, Intl.DateTimeFormat>();
const localTimeFormatter = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', hour12: true });

export function formatLocalTime(utcIso: string): string {
  const d = new Date(utcIso);
  if (Number.isNaN(d.getTime())) return '';
  return localTimeFormatter.format(d);
}

export function getLocalDateKey(input: string | Date = new Date(), timeZone?: string): string {
  const d = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return '';
  const cacheKey = timeZone ?? '__local__';
  let fmt = dateKeyFormatterCache.get(cacheKey);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-CA', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      ...(timeZone ? { timeZone } : {})
    });
    dateKeyFormatterCache.set(cacheKey, fmt);
  }
  return fmt.format(d);
}

export function getLocalMonthKey(input: string | Date = new Date(), timeZone?: string): string {
  return getLocalDateKey(input, timeZone).slice(0, 7);
}

export function getChildAgeInfo(child: Pick<ChildProfile, 'dob' | 'dueDate'>, referenceDate: Date = new Date()) {
  const dobMs = Date.parse(`${child.dob}T00:00:00Z`);
  const refMs = referenceDate.getTime();
  const actualDays = Math.max(0, Math.floor((refMs - dobMs) / 86400000));
  const actualMonths = actualDays / 30.4375;

  let correctedDays = actualDays;
  let isPretermCorrected = false;

  if (child.dueDate) {
    const dueMs = Date.parse(`${child.dueDate}T00:00:00Z`);
    const daysEarly = Math.round((dueMs - dobMs) / 86400000);
    // Australian guidelines apply corrected age for preterm (< 37 weeks, i.e., >= 21 days early) up to 24 months
    if (daysEarly >= 21 && actualMonths < 24) {
      correctedDays = Math.max(0, Math.floor((refMs - dueMs) / 86400000));
      isPretermCorrected = true;
    }
  }

  const correctedMonths = correctedDays / 30.4375;

  function formatLabel(days: number): string {
    if (days < 28) return `${days}d`;
    const months = Math.floor(days / 30.4375);
    if (months < 24) {
      const remWeeks = Math.floor((days - months * 30.4375) / 7);
      return remWeeks > 0 ? `${months}m ${remWeeks}w` : `${months}m`;
    }
    const years = Math.floor(months / 12);
    const remMonths = months % 12;
    return remMonths > 0 ? `${years}y ${remMonths}m` : `${years}y`;
  }

  return {
    actualDays,
    actualMonths,
    correctedDays,
    correctedMonths,
    isPretermCorrected,
    label: formatLabel(actualDays),
    correctedLabel: formatLabel(correctedDays)
  };
}
