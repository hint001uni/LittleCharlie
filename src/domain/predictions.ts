import type { FeedLog, SleepLog } from '@/types/models';
import { diffMinutesUtc } from './time';

export interface AgePlanBaseline {
  ageRangeLabel: string;
  wakeWindowMins: number;
  feedIntervalMins: number;
  napsPerDay: string;
  totalSleepHours: string;
  suggestedPlan: string;
  milestones: string[];
  activities: string[];
}

export function getAgeBaseline(ageMonths: number): AgePlanBaseline {
  if (ageMonths < 2) {
    return {
      ageRangeLabel: '0 to 2 months',
      wakeWindowMins: 60,
      feedIntervalMins: 165,
      napsPerDay: '4 to 6 short naps',
      totalSleepHours: '14 to 17h',
      suggestedPlan: 'Feed on demand every 2.5 to 3 hours; short 45 to 60 minute wake windows.',
      milestones: ['Focuses on faces 20 to 30 cm away', 'Lifts head briefly during tummy time', 'Social smiles starting around 6 weeks'],
      activities: ['High-contrast black and white cards', 'Gentle skin-to-skin and talking', '2 to 5 min supervised tummy time']
    };
  }
  if (ageMonths < 4) {
    return {
      ageRangeLabel: '2 to 4 months',
      wakeWindowMins: 95,
      feedIntervalMins: 195,
      napsPerDay: '4 naps',
      totalSleepHours: '14 to 16h',
      suggestedPlan: '4 daytime naps with 75 to 110 min wake windows; feeds every 3 to 3.5 hours.',
      milestones: ['Holds head steady at 45 degrees', 'Tracks moving toys smoothly', 'Coos and babbles back when spoken to'],
      activities: ['Rattle tracking side-to-side', 'Playmat reaching with soft dangling toys', 'Singing and face-to-face imitation']
    };
  }
  if (ageMonths < 7) {
    return {
      ageRangeLabel: '4 to 6 months',
      wakeWindowMins: 120,
      feedIntervalMins: 210,
      napsPerDay: '3 naps',
      totalSleepHours: '13 to 15h',
      suggestedPlan: '3 naps/day with ~2h wake windows; 5 to 6 milk feeds/day; watch for solids readiness around 6m.',
      milestones: ['Rolls tummy to back (and back to tummy)', 'Reaches and transfers objects between hands', 'Sits with support and holds head steady'],
      activities: ['Tummy-time reach toys', 'Unbreakable mirror play', 'Reading board books aloud and naming objects']
    };
  }
  if (ageMonths < 12) {
    return {
      ageRangeLabel: '7 to 12 months',
      wakeWindowMins: 180,
      feedIntervalMins: 240,
      napsPerDay: '2 naps',
      totalSleepHours: '12 to 14h',
      suggestedPlan: '2 solid naps/day (2.5 to 3.5h wake windows); 3 to 4 milk feeds plus 2 to 3 iron-rich solid meals.',
      milestones: ['Sits independently and begins crawling', 'Pincer grasp for finger foods', 'Responds to own name and waves'],
      activities: ['Peek-a-boo object permanence games', 'Stacking cups and safe finger-food exploration', 'Cruising along safe low furniture']
    };
  }
  return {
    ageRangeLabel: '12 months to 5 years',
    wakeWindowMins: 300,
    feedIntervalMins: 270,
    napsPerDay: '1 nap (transitioning to 0 by 3 to 4y)',
    totalSleepHours: '11 to 13h',
    suggestedPlan: '1 midday nap after lunch; 3 family meals + 2 nutritious snacks; consistent 7:00 to 7:30 PM bedtime.',
    milestones: ['Walking, climbing, and building vocabulary', 'Follows simple 1 to 2 step directions', 'Imaginative play and self-feeding'],
    activities: ['Outdoor park walks and ball rolling', 'Sorting colours/shapes and reading together', 'Simple helping tasks around the house']
  };
}

export interface PredictedSchedule {
  nextNapUtc: string;
  nextFeedUtc: string;
  bedtimeUtc: string;
  blendedWakeWindowMins: number;
  blendedFeedIntervalMins: number;
}

export function predictSchedule(params: {
  ageMonths: number;
  sleeps: SleepLog[];
  feeds: FeedLog[];
  nowIso?: string;
}): PredictedSchedule {
  const nowIso = params.nowIso ?? new Date().toISOString();
  const parsedNow = Date.parse(nowIso);
  const nowMs = Number.isFinite(parsedNow) ? parsedNow : Date.now();
  const sevenDaysAgo = nowMs - 7 * 86400 * 1000;
  const baseline = getAgeBaseline(params.ageMonths);

  // Compute rolling 7-day average wake window between completed daytime sleeps
  const recentCompletedSleeps = params.sleeps
    .filter((s) => {
      if (!s.endUtc) return false;
      const startMs = Date.parse(s.startUtc);
      const endMs = Date.parse(s.endUtc);
      return Number.isFinite(startMs) && Number.isFinite(endMs) && startMs >= sevenDaysAgo;
    })
    .sort((a, b) => Date.parse(a.startUtc) - Date.parse(b.startUtc));

  const wakeWindows: number[] = [];
  for (let i = 1; i < recentCompletedSleeps.length; i++) {
    const prevEnd = recentCompletedSleeps[i - 1].endUtc!;
    const nextStart = recentCompletedSleeps[i].startUtc;
    const gap = diffMinutesUtc(prevEnd, nextStart);
    if (gap >= 30 && gap <= 420) {
      wakeWindows.push(gap);
    }
  }

  const avgWake = wakeWindows.length >= 2
    ? wakeWindows.reduce((a, b) => a + b, 0) / wakeWindows.length
    : baseline.wakeWindowMins;
  // Blend 60% child's rolling 7-day trend + 40% age baseline
  const blendedWakeWindowMins = Math.round(avgWake * 0.6 + baseline.wakeWindowMins * 0.4);

  // Compute rolling 7-day average feed interval
  const recentFeeds = params.feeds
    .filter((f) => {
      const startMs = Date.parse(f.startUtc);
      return Number.isFinite(startMs) && startMs >= sevenDaysAgo;
    })
    .sort((a, b) => Date.parse(a.startUtc) - Date.parse(b.startUtc));

  const feedGaps: number[] = [];
  for (let i = 1; i < recentFeeds.length; i++) {
    const gap = diffMinutesUtc(recentFeeds[i - 1].startUtc, recentFeeds[i].startUtc);
    if (gap >= 60 && gap <= 420) {
      feedGaps.push(gap);
    }
  }
  const avgFeedGap = feedGaps.length >= 2
    ? feedGaps.reduce((a, b) => a + b, 0) / feedGaps.length
    : baseline.feedIntervalMins;
  const blendedFeedIntervalMins = Math.round(avgFeedGap * 0.6 + baseline.feedIntervalMins * 0.4);

  const lastSleepEndMs = recentCompletedSleeps.length > 0
    ? Date.parse(recentCompletedSleeps[recentCompletedSleeps.length - 1].endUtc!)
    : nowMs - 60 * 60000;
  const nextNapMs = Math.max(nowMs + 15 * 60000, lastSleepEndMs + blendedWakeWindowMins * 60000);

  const lastFeedStartMs = recentFeeds.length > 0
    ? Date.parse(recentFeeds[recentFeeds.length - 1].startUtc)
    : nowMs - 90 * 60000;
  const nextFeedMs = Math.max(nowMs + 15 * 60000, lastFeedStartMs + blendedFeedIntervalMins * 60000);

  // Bedtime: today at 19:15 local
  const bedtime = new Date(nowMs);
  bedtime.setHours(19, 15, 0, 0);
  if (bedtime.getTime() < nowMs) {
    bedtime.setDate(bedtime.getDate() + 1);
  }

  return {
    nextNapUtc: new Date(nextNapMs).toISOString(),
    nextFeedUtc: new Date(nextFeedMs).toISOString(),
    bedtimeUtc: bedtime.toISOString(),
    blendedWakeWindowMins,
    blendedFeedIntervalMins
  };
}
