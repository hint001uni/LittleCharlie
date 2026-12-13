import { describe, expect, it } from 'vitest';
import { calculatePercentile } from '@/domain/percentiles';
import { evaluateAbnormalityAlerts, getFoodRevisitRecommendations, getMedicationSpacing } from '@/domain/alerts';
import { predictSchedule } from '@/domain/predictions';
import { searchHealthArticles } from '@/domain/healthSearch';
import { diffMinutesUtc, getChildAgeInfo } from '@/domain/time';
import { getScheduleForState } from '@/domain/vaccines';
import type { AlertRuleConfig, CustomRoutine, FoodEntry, NappyLog, RoutineLog } from '@/types/models';

const DEFAULT_RULES: AlertRuleConfig = {
  minWetNappies12h: 4,
  maxFeedGapHours: 4.5,
  minSleepHours24h: 11,
  feverThresholdC: 38.0,
  quietHoursStart: '22:00',
  quietHoursEnd: '07:00'
};

describe('WHO / CDC growth percentiles', () => {
  it('computes ~50th percentile at WHO median weight for 6m female', () => {
    const res = calculatePercentile('weight', 'female', 6, 7.297);
    expect(res.standard).toBe('WHO');
    expect(res.percentile).toBeGreaterThan(48);
    expect(res.percentile).toBeLessThan(52);
  });

  it('switches to CDC standard above 24 months', () => {
    const res = calculatePercentile('length', 'male', 36, 96.1);
    expect(res.standard).toBe('CDC');
    expect(res.percentile).toBeGreaterThan(48);
    expect(res.percentile).toBeLessThan(52);
  });

  it('supports head circumference percentile', () => {
    const res = calculatePercentile('head', 'female', 6, 42.2);
    expect(res.percentile).toBeGreaterThan(48);
    expect(res.percentile).toBeLessThan(52);
  });
});

describe('Abnormality alerts & medication spacing', () => {
  it('flags low wet nappies and pale poop colour', () => {
    const now = '2026-12-13T12:00:00.000Z';
    const nappies: NappyLog[] = [
      { id: '0', childId: 'c1', timestampUtc: '2026-12-12T22:00:00.000Z', wet: 'normal', hasPoop: false, updatedAt: now },
      { id: '1', childId: 'c1', timestampUtc: '2026-12-13T08:00:00.000Z', wet: 'normal', hasPoop: true, poopColor: 'pale', poopConsistency: 'soft', updatedAt: now }
    ];
    const alerts = evaluateAbnormalityAlerts({
      nappies,
      feeds: [],
      sleeps: [],
      temps: [],
      rules: DEFAULT_RULES,
      nowIso: now
    });
    expect(alerts.some((a) => a.id === 'alert-wet-drought')).toBe(true);
    expect(alerts.some((a) => a.title.includes('Poop Colour'))).toBe(true);
  });

  it('calculates safe medication spacing countdown accurately', () => {
    const routine: CustomRoutine = {
      id: 'rt-1',
      childId: 'c1',
      name: 'Baby Panadol',
      category: 'medication',
      dose: '2.4 mL',
      minIntervalHours: 4,
      startDate: '2026-12-10',
      active: true,
      updatedAt: '2026-12-13T00:00:00.000Z'
    };
    const logs: RoutineLog[] = [
      { id: 'rl-1', childId: 'c1', routineId: 'rt-1', timestampUtc: '2026-12-13T06:30:00.000Z', updatedAt: '2026-12-13T06:30:00.000Z' }
    ];
    const spacing = getMedicationSpacing(routine, logs, '2026-12-13T10:10:00.000Z');
    expect(spacing.isEligibleNow).toBe(false);
    expect(spacing.minsUntilEligible).toBe(20);
  });

  it('recommends revisiting low-rated non-allergic foods after 7 days', () => {
    const entries: FoodEntry[] = [
      { id: 'f1', childId: 'c1', foodName: 'Banana', dateTried: '2026-12-01', rating: 2, reaction: 'none', updatedAt: '' },
      { id: 'f2', childId: 'c1', foodName: 'Peanut', dateTried: '2026-12-01', rating: 2, reaction: 'allergy', updatedAt: '' }
    ];
    const recs = getFoodRevisitRecommendations(entries, '2026-12-13');
    expect(recs.map((r) => r.foodName)).toEqual(['Banana']);
  });
});

describe('Time, corrected age, predictions, vaccines, and offline Q&A', () => {
  it('computes UTC duration accurately', () => {
    expect(diffMinutesUtc('2026-10-03T15:30:00.000Z', '2026-10-03T17:00:00.000Z')).toBe(90);
  });

  it('applies corrected age when born >= 3 weeks early', () => {
    const info = getChildAgeInfo({ dob: '2026-06-01', dueDate: '2026-07-01' }, new Date('2026-12-01T00:00:00Z'));
    expect(info.isPretermCorrected).toBe(true);
    expect(info.correctedMonths).toBeLessThan(info.actualMonths);
  });

  it('returns blended sleep/feed predictions', () => {
    const pred = predictSchedule({ ageMonths: 5, sleeps: [], feeds: [], nowIso: '2026-12-13T09:00:00.000Z' });
    expect(pred.blendedWakeWindowMins).toBe(120);
    expect(Date.parse(pred.nextNapUtc)).toBeGreaterThan(Date.parse('2026-12-13T09:00:00.000Z'));
  });

  it('includes SA-funded Bexsero notes for South Australia', () => {
    const sa = getScheduleForState('SA');
    expect(sa.some((v) => v.stateNote?.includes('Bexsero'))).toBe(true);
  });

  it('finds relevant offline AU health articles for fever', () => {
    const results = searchHealthArticles('fever 38 panadol');
    expect(results.length).toBeGreaterThan(0);
    expect(results[0].id).toBe('sa-fever-babies');
  });
});
