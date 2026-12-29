import type {
  AlertRuleConfig,
  CustomRoutine,
  FeedLog,
  FoodEntry,
  NappyLog,
  RoutineLog,
  SleepLog,
  TemperatureLog
} from '@/types/models';
import { diffMinutesUtc } from './time';

export interface ActiveAlert {
  id: string;
  severity: 'urgent' | 'watch';
  title: string;
  detail: string;
  category: 'nappy' | 'feed' | 'sleep' | 'temp';
}

export function evaluateAbnormalityAlerts(params: {
  nappies: NappyLog[];
  feeds: FeedLog[];
  sleeps: SleepLog[];
  temps: TemperatureLog[];
  rules: AlertRuleConfig;
  ageMonths?: number;
  nowIso?: string;
}): ActiveAlert[] {
  const nowIso = params.nowIso ?? new Date().toISOString();
  const nowMs = Date.parse(nowIso);
  const ageMonths = params.ageMonths ?? 6;
  const alerts: ActiveAlert[] = [];

  // 1. Wet nappy count in last 12h (skip for toilet-trained 30m+ and skip if < 12h of tracking history)
  const twelveHoursAgo = nowMs - 12 * 3600 * 1000;
  const has12hNappyHistory = params.nappies.some((n) => Date.parse(n.timestampUtc) <= twelveHoursAgo);
  if (ageMonths < 30 && params.nappies.length > 0 && has12hNappyHistory) {
    const recentNappies12h = params.nappies.filter((n) => Date.parse(n.timestampUtc) >= twelveHoursAgo);
    const wetCount12h = recentNappies12h.filter((n) => n.wet !== 'none').length;
    if (wetCount12h < params.rules.minWetNappies12h) {
      alerts.push({
        id: 'alert-wet-drought',
        severity: 'urgent',
        category: 'nappy',
        title: 'Low Wet Nappy Count',
        detail: `${wetCount12h} wet nappies in the last 12h (threshold: ${params.rules.minWetNappies12h}+).`
      });
    }
  }

  // 2. Red-flag poop colour in last 24h
  const twentyFourHoursAgo = nowMs - 24 * 3600 * 1000;
  const flaggedPoop = params.nappies.find(
    (n) =>
      n.hasPoop &&
      Date.parse(n.timestampUtc) >= twentyFourHoursAgo &&
      (n.poopColor === 'pale' || n.poopColor === 'red' || n.poopColor === 'dark')
  );
  if (flaggedPoop) {
    alerts.push({
      id: `alert-poop-color-${flaggedPoop.id}`,
      severity: 'urgent',
      category: 'nappy',
      title: 'Unusual Poop Colour Logged',
      detail: `Logged ${flaggedPoop.poopColor} poop (${flaggedPoop.poopConsistency ?? 'unspecified'}) within the last 24h.`
    });
  }

  // 3. Long gap since last milk feed (applies under 18 months)
  if (ageMonths < 18 && params.feeds.length > 0) {
    let latestFeed: FeedLog | undefined;
    let latestMs = -Infinity;
    for (const f of params.feeds) {
      const ms = Date.parse(f.startUtc);
      if (ms > latestMs) {
        latestMs = ms;
        latestFeed = f;
      }
    }
    if (latestFeed && latestFeed.endUtc) {
      const gapMins = diffMinutesUtc(latestFeed.endUtc, nowIso);
      if (gapMins >= params.rules.maxFeedGapHours * 60) {
        const hrs = (gapMins / 60).toFixed(1);
        alerts.push({
          id: 'alert-feed-gap',
          severity: 'watch',
          category: 'feed',
          title: 'Long Gap Since Last Feed',
          detail: `${hrs}h since last feed ended (threshold: ${params.rules.maxFeedGapHours}h).`
        });
      }
    }
  }

  // 4. Elevated temperature in last 12h (AU RCH: <3 months with >= 38.0°C is always urgent)
  const effectiveFeverThreshold =
    ageMonths < 3 ? Math.min(params.rules.feverThresholdC, 38.0) : params.rules.feverThresholdC;
  let recentFever: TemperatureLog | undefined;
  let recentFeverMs = -Infinity;
  for (const t of params.temps) {
    const ms = Date.parse(t.timestampUtc);
    if (ms >= twelveHoursAgo && t.tempC >= effectiveFeverThreshold && ms > recentFeverMs) {
      recentFeverMs = ms;
      recentFever = t;
    }
  }
  if (recentFever) {
    alerts.push({
      id: `alert-fever-${recentFever.id}`,
      severity: 'urgent',
      category: 'temp',
      title: `Elevated Temperature (${recentFever.tempC.toFixed(1)}°C)`,
      detail:
        ageMonths < 3
          ? `Baby is under 3 months with temp >= ${effectiveFeverThreshold.toFixed(1)}°C. Seek urgent medical assessment (000 / ED / Healthdirect 1800 022 222).`
          : `Logged at threshold >= ${effectiveFeverThreshold.toFixed(1)}°C within the last 12h.`
    });
  }

  // 5. Low total sleep in last 24h (scaled by age, excluding paused time, requiring >=24h history)
  const sleepMins24h = params.sleeps.reduce((acc, s) => {
    const rawStart = Date.parse(s.startUtc);
    const rawEnd = Date.parse(s.endUtc ?? s.pausedAtUtc ?? nowIso);
    if (Number.isNaN(rawStart) || Number.isNaN(rawEnd)) return acc;
    const clampedEnd = Math.min(rawEnd, nowMs);
    if (clampedEnd <= twentyFourHoursAgo || clampedEnd <= rawStart) return acc;
    const totalWallMs = clampedEnd - rawStart;
    const pausedMs = Math.max(0, Math.min(totalWallMs, (s.pausedTotalSeconds ?? 0) * 1000));
    const activeRatio = (totalWallMs - pausedMs) / totalWallMs;
    const winStart = Math.max(rawStart, twentyFourHoursAgo);
    return acc + Math.max(0, Math.round(((clampedEnd - winStart) * activeRatio) / 60000));
  }, 0);
  const ageMinSleepHours =
    ageMonths >= 36 ? Math.min(params.rules.minSleepHours24h, 9)
    : ageMonths >= 12 ? Math.min(params.rules.minSleepHours24h, 10)
    : params.rules.minSleepHours24h;
  const has24hSleepHistory = params.sleeps.some((s) => {
    const ms = Date.parse(s.startUtc);
    return !Number.isNaN(ms) && ms <= twentyFourHoursAgo;
  });
  if (params.sleeps.length > 0 && has24hSleepHistory && sleepMins24h < ageMinSleepHours * 60) {
    alerts.push({
      id: 'alert-low-sleep',
      severity: 'watch',
      category: 'sleep',
      title: 'Low 24h Sleep Total',
      detail: `${(sleepMins24h / 60).toFixed(1)}h logged in last 24h (threshold: ${ageMinSleepHours}h).`
    });
  }

  return alerts;
}

export interface MedSpacingStatus {
  routine: CustomRoutine;
  lastGivenUtc?: string;
  minsSinceLast?: number;
  minsUntilEligible: number;
  nextEligibleUtc?: string;
  isEligibleNow: boolean;
  progressPct: number;
}

export function getMedicationSpacing(
  routine: CustomRoutine,
  logs: RoutineLog[],
  nowIso: string = new Date().toISOString()
): MedSpacingStatus {
  const matching = logs
    .filter((l) => l.routineId === routine.id)
    .sort((a, b) => Date.parse(b.timestampUtc) - Date.parse(a.timestampUtc));

  const latest = matching[0];
  const intervalMins = (routine.minIntervalHours ?? 0) * 60;

  const latestMs = latest ? Date.parse(latest.timestampUtc) : NaN;
  if (!latest || intervalMins <= 0 || !Number.isFinite(latestMs)) {
    return {
      routine,
      minsUntilEligible: 0,
      isEligibleNow: true,
      progressPct: 100
    };
  }

  const minsSinceLast = diffMinutesUtc(latest.timestampUtc, nowIso);
  const minsUntilEligible = Math.max(0, intervalMins - minsSinceLast);
  const nextEligibleUtc = new Date(latestMs + intervalMins * 60000).toISOString();
  const progressPct = Math.min(100, Math.round((minsSinceLast / intervalMins) * 100));

  return {
    routine,
    lastGivenUtc: latest.timestampUtc,
    minsSinceLast,
    minsUntilEligible,
    nextEligibleUtc,
    isEligibleNow: minsUntilEligible === 0,
    progressPct
  };
}

export function getFoodRevisitRecommendations(entries: FoodEntry[], todayIsoDate: string): FoodEntry[] {
  const todayMs = Date.parse(`${todayIsoDate}T00:00:00Z`);
  return entries.filter((e) => {
    if (e.reaction === 'allergy') return false;
    const revisitDays = e.revisitAfterDays ?? (e.rating <= 3 ? 7 : 0);
    if (revisitDays <= 0) return false;
    const triedMs = Date.parse(`${e.dateTried}T00:00:00Z`);
    const daysElapsed = Math.floor((todayMs - triedMs) / 86400000);
    return daysElapsed >= revisitDays;
  });
}
