import { describe, expect, it } from 'vitest';
import { generateFiveYearDataset } from '../simulation/fiveYearGenerator';
import { calculatePercentile } from '@/domain/percentiles';
import { evaluateAbnormalityAlerts } from '@/domain/alerts';
import { predictSchedule } from '@/domain/predictions';
import { getChildAgeInfo, getLocalDateKey } from '@/domain/time';
import type { AlertRuleConfig } from '@/types/models';

const RULES: AlertRuleConfig = {
  minWetNappies12h: 4,
  maxFeedGapHours: 4.5,
  minSleepHours24h: 11,
  feverThresholdC: 38.0,
  quietHoursStart: '22:00',
  quietHoursEnd: '07:00'
};

describe('5-Year Lifecycle Simulation (0 to 60 months, ~15,000+ logs)', () => {
  const ds = generateFiveYearDataset('2021-12-13');
  const endOfYear5Iso = '2026-12-13T12:00:00.000Z';

  it('generates realistic 5-year volume across all modules', () => {
    const total = ds.sleeps.length + ds.feeds.length + ds.nappies.length + ds.growths.length + ds.foods.length + ds.expenses.length;
    expect(total).toBeGreaterThan(10000);
    expect(ds.growths.length).toBeGreaterThanOrEqual(20);
    expect(ds.vaccines.length).toBe(7);
    expect(ds.expenses.length).toBeGreaterThanOrEqual(60);
  });

  it('computes historical growth percentiles at measurement date without drifting at age 5', () => {
    const birthCheck = ds.growths[0];
    const ageAtBirth = getChildAgeInfo(ds.child, new Date(`${birthCheck.date}T00:00:00Z`)).correctedMonths;
    const pctAtBirth = calculatePercentile('weight', ds.child.sex, ageAtBirth, birthCheck.weightKg!);
    expect(pctAtBirth.standard).toBe('WHO');
    expect(pctAtBirth.percentile).toBeGreaterThan(40);
    expect(pctAtBirth.percentile).toBeLessThan(65);

    const age5Check = ds.growths[ds.growths.length - 1];
    const ageAt5 = getChildAgeInfo(ds.child, new Date(`${age5Check.date}T00:00:00Z`)).correctedMonths;
    const pctAt5 = calculatePercentile('weight', ds.child.sex, ageAt5, age5Check.weightKg!);
    expect(pctAt5.standard).toBe('CDC');
    expect(pctAt5.percentile).toBeGreaterThan(20);
    expect(pctAt5.percentile).toBeLessThan(80);
  });

  it('does not trigger false nappy/bottle alerts for a toilet-trained 5-year-old', () => {
    const alerts = evaluateAbnormalityAlerts({
      nappies: ds.nappies,
      feeds: ds.feeds,
      sleeps: ds.sleeps,
      temps: ds.temperatures,
      rules: RULES,
      ageMonths: 60,
      nowIso: endOfYear5Iso
    });
    expect(alerts.some((a) => a.id === 'alert-wet-drought')).toBe(false);
    expect(alerts.some((a) => a.id === 'alert-feed-gap')).toBe(false);
  });

  it('does not trigger false wet-nappy drought on Day 1 after the very first nappy', () => {
    const firstNappy = ds.nappies[0];
    const alerts = evaluateAbnormalityAlerts({
      nappies: [firstNappy],
      feeds: [],
      sleeps: [],
      temps: [],
      rules: RULES,
      ageMonths: 0.1,
      nowIso: firstNappy.timestampUtc
    });
    expect(alerts.some((a) => a.id === 'alert-wet-drought')).toBe(false);
  });

  it('evaluates alerts and predictions in under 50ms even with 5 years of logs', () => {
    const t0 = performance.now();
    evaluateAbnormalityAlerts({
      nappies: ds.nappies,
      feeds: ds.feeds,
      sleeps: ds.sleeps,
      temps: ds.temperatures,
      rules: RULES,
      ageMonths: 60,
      nowIso: endOfYear5Iso
    });
    predictSchedule({
      ageMonths: 60,
      sleeps: ds.sleeps,
      feeds: ds.feeds,
      nowIso: endOfYear5Iso
    });
    const elapsed = performance.now() - t0;
    expect(elapsed).toBeLessThan(50);
  });

  it('buckets Adelaide local dates accurately instead of slicing UTC ISO strings', () => {
    // 2026-12-12T15:00:00Z is 2026-12-13 01:30 AM in Adelaide (ACDT UTC+10:30)
    const adelaideKey = getLocalDateKey('2026-12-12T15:00:00.000Z', 'Australia/Adelaide');
    expect(adelaideKey).toBe('2026-12-13');
  });
});
