import { db } from './database';
import type { AppSettings } from '@/types/models';

const HOUSEHOLD_ID = 'hh-demo-001';
const CHILD_ID = 'child-maya';

function hoursAgo(h: number): string {
  return new Date(Date.now() - h * 3600 * 1000).toISOString();
}

function daysAgoDate(d: number): string {
  return new Date(Date.now() - d * 86400 * 1000).toISOString().slice(0, 10);
}

export const DEFAULT_SETTINGS: AppSettings = {
  id: 'default',
  theme: 'dark',
  activeChildId: CHILD_ID,
  pumpingEnabled: false,
  sicknessTileEnabled: true,
  predictionDisplay: 'clock',
  dismissedAlerts: {},
  householdId: HOUSEHOLD_ID,
  householdInviteCode: 'K8M-4P2',
  alertRules: {
    minWetNappies12h: 4,
    maxFeedGapHours: 4.5,
    minSleepHours24h: 11,
    feverThresholdC: 38.0,
    quietHoursStart: '22:00',
    quietHoursEnd: '07:00'
  }
};

export async function seedDemoData(force = false): Promise<void> {
  const existing = await db.children.count();
  if (existing > 0 && !force) return;

  const now = new Date().toISOString();
  const dob = daysAgoDate(168); // ~5m 2w old

  await db.transaction('rw', db.tables, async () => {
    if (force) {
      for (const t of db.tables) await t.clear();
    }

    await db.settings.put(DEFAULT_SETTINGS);

    await db.children.bulkPut([
      {
        id: CHILD_ID,
        householdId: HOUSEHOLD_ID,
        name: 'Maya',
        dob,
        dueDate: daysAgoDate(171),
        sex: 'female',
        auState: 'SA',
        updatedAt: now
      }
    ]);

    // 7 days of realistic sleep logs
    const sleeps = [];
    for (let d = 6; d >= 1; d--) {
      sleeps.push({
        id: `sl-night-${d}`,
        childId: CHILD_ID,
        startUtc: hoursAgo(d * 24 + 10),
        endUtc: hoursAgo(d * 24 - 1),
        kind: 'night' as const,
        updatedAt: now
      });
      sleeps.push({
        id: `sl-nap1-${d}`,
        childId: CHILD_ID,
        startUtc: hoursAgo(d * 24 - 3),
        endUtc: hoursAgo(d * 24 - 4.5),
        kind: 'nap' as const,
        updatedAt: now
      });
      sleeps.push({
        id: `sl-nap2-${d}`,
        childId: CHILD_ID,
        startUtc: hoursAgo(d * 24 - 6.5),
        endUtc: hoursAgo(d * 24 - 8),
        kind: 'nap' as const,
        updatedAt: now
      });
    }
    sleeps.push(
      { id: 'sl-today-night', childId: CHILD_ID, startUtc: hoursAgo(13), endUtc: hoursAgo(4.5), kind: 'night' as const, updatedAt: now },
      { id: 'sl-today-nap1', childId: CHILD_ID, startUtc: hoursAgo(2.75), endUtc: hoursAgo(1.75), kind: 'nap' as const, notes: 'Settled easily', updatedAt: now }
    );
    await db.sleeps.bulkPut(sleeps);

    await db.feeds.bulkPut([
      { id: 'fd-1', childId: CHILD_ID, startUtc: hoursAgo(10), endUtc: hoursAgo(9.75), mode: 'formula', amountMl: 150, updatedAt: now },
      { id: 'fd-2', childId: CHILD_ID, startUtc: hoursAgo(6.5), endUtc: hoursAgo(6.25), mode: 'breast', side: 'L', updatedAt: now },
      { id: 'fd-3', childId: CHILD_ID, startUtc: hoursAgo(3.8), endUtc: hoursAgo(3.55), mode: 'formula', amountMl: 150, updatedAt: now },
      { id: 'fd-4', childId: CHILD_ID, startUtc: hoursAgo(2.2), endUtc: hoursAgo(2.0), mode: 'breast', side: 'R', updatedAt: now }
    ]);

    await db.nappies.bulkPut([
      { id: 'np-1', childId: CHILD_ID, timestampUtc: hoursAgo(14), wet: 'heavy', hasPoop: false, updatedAt: now },
      { id: 'np-2', childId: CHILD_ID, timestampUtc: hoursAgo(8), wet: 'normal', hasPoop: true, poopConsistency: 'soft', poopColor: 'mustard', poopSize: 'medium', updatedAt: now },
      { id: 'np-3', childId: CHILD_ID, timestampUtc: hoursAgo(1), wet: 'normal', hasPoop: true, poopConsistency: 'soft', poopColor: 'yellow', poopSize: 'small', updatedAt: now }
    ]);

    await db.growths.bulkPut([
      { id: 'gr-1', childId: CHILD_ID, date: daysAgoDate(168), weightKg: 3.3, lengthCm: 49.5, headCm: 34.0, notes: 'Birth', updatedAt: now },
      { id: 'gr-2', childId: CHILD_ID, date: daysAgoDate(120), weightKg: 4.8, lengthCm: 55.8, headCm: 37.6, notes: 'CAFHS 6-week check', updatedAt: now },
      { id: 'gr-3', childId: CHILD_ID, date: daysAgoDate(60), weightKg: 6.3, lengthCm: 61.5, headCm: 40.4, notes: 'CAFHS 3.5m check', updatedAt: now },
      { id: 'gr-4', childId: CHILD_ID, date: daysAgoDate(7), weightKg: 7.4, lengthCm: 65.2, headCm: 42.5, notes: 'Home weigh-in', updatedAt: now }
    ]);

    const epId = 'ep-viral-1';
    await db.sicknesses.bulkPut([
      { id: epId, childId: CHILD_ID, title: 'Mild Viral Fever & Torso Rash', startedAtUtc: hoursAgo(28), notes: 'Blanches on glass test; drinking well.', updatedAt: now }
    ]);

    await db.temperatures.bulkPut([
      { id: 'tp-1', childId: CHILD_ID, episodeId: epId, timestampUtc: hoursAgo(16), tempC: 38.3, site: 'axillary', updatedAt: now },
      { id: 'tp-2', childId: CHILD_ID, episodeId: epId, timestampUtc: hoursAgo(4), tempC: 37.6, site: 'axillary', updatedAt: now }
    ]);

    await db.routines.bulkPut([
      { id: 'rt-panadol', childId: CHILD_ID, name: 'Baby Panadol', category: 'medication', dose: '2.4 mL', minIntervalHours: 4, startDate: daysAgoDate(2), active: true, updatedAt: now },
      { id: 'rt-vitd', childId: CHILD_ID, name: 'Vitamin D Drops', category: 'supplement', dose: '1 drop (400 IU)', minIntervalHours: 24, startDate: daysAgoDate(60), active: true, updatedAt: now }
    ]);

    await db.routineLogs.bulkPut([
      { id: 'rl-1', childId: CHILD_ID, routineId: 'rt-panadol', timestampUtc: hoursAgo(3.6), doseGiven: '2.4 mL', updatedAt: now },
      { id: 'rl-2', childId: CHILD_ID, routineId: 'rt-vitd', timestampUtc: hoursAgo(5), doseGiven: '1 drop', updatedAt: now }
    ]);

    await db.foods.bulkPut([
      { id: 'fo-1', childId: CHILD_ID, foodName: 'Avocado (mashed)', dateTried: daysAgoDate(5), rating: 5, reaction: 'none', updatedAt: now },
      { id: 'fo-2', childId: CHILD_ID, foodName: 'Sweet Potato', dateTried: daysAgoDate(4), rating: 4, reaction: 'none', updatedAt: now },
      { id: 'fo-3', childId: CHILD_ID, foodName: 'Banana', dateTried: daysAgoDate(10), rating: 2, reaction: 'none', revisitAfterDays: 7, notes: 'Made funny face, try again', updatedAt: now },
      { id: 'fo-4', childId: CHILD_ID, foodName: 'Egg (well-cooked)', dateTried: daysAgoDate(3), rating: 3, reaction: 'sensitivity', notes: 'Mild cheek redness for 20m', updatedAt: now }
    ]);

    await db.vaccines.bulkPut([
      { id: 'vc-birth', childId: CHILD_ID, scheduleKey: 'birth', completedDate: dob, updatedAt: now },
      { id: 'vc-2m', childId: CHILD_ID, scheduleKey: '2m', completedDate: daysAgoDate(112), updatedAt: now },
      { id: 'vc-4m', childId: CHILD_ID, scheduleKey: '4m', completedDate: daysAgoDate(52), updatedAt: now }
    ]);

    await db.shopItems.bulkPut([
      {
        id: 'sh-1',
        householdId: HOUSEHOLD_ID,
        name: 'Huggies Ultra Dry Size 3 (108pk)',
        category: 'nappies',
        store: 'Chemist Warehouse',
        productUrl: 'https://www.chemistwarehouse.com.au/',
        packUnits: 108,
        listings: [
          { id: 'ls-1a', store: 'Chemist Warehouse', productUrl: 'https://www.chemistwarehouse.com.au/', currentPriceAud: 34.0, lastCheckedUtc: hoursAgo(3) },
          { id: 'ls-1b', store: 'Big W', productUrl: 'https://www.bigw.com.au/', currentPriceAud: 36.0, lastCheckedUtc: hoursAgo(3) },
          { id: 'ls-1c', store: 'Woolworths', productUrl: 'https://www.woolworths.com.au/', currentPriceAud: 38.0, lastCheckedUtc: hoursAgo(3) }
        ],
        baselinePriceAud: 38.0,
        currentPriceAud: 34.0,
        stockCount: 1,
        lowStockThreshold: 2,
        lastCheckedUtc: hoursAgo(3),
        updatedAt: now
      },
      {
        id: 'sh-2',
        householdId: HOUSEHOLD_ID,
        name: 'Aptamil Gold+ Stage 1 (900g)',
        category: 'formula',
        store: 'Chemist Warehouse',
        productUrl: 'https://www.chemistwarehouse.com.au/',
        listings: [
          { id: 'ls-2a', store: 'Chemist Warehouse', productUrl: 'https://www.chemistwarehouse.com.au/', currentPriceAud: 28.99, lastCheckedUtc: hoursAgo(3) },
          { id: 'ls-2b', store: 'Woolworths', productUrl: 'https://www.woolworths.com.au/', currentPriceAud: 29.5, lastCheckedUtc: hoursAgo(3) },
          { id: 'ls-2c', store: 'Coles', productUrl: 'https://www.coles.com.au/', currentPriceAud: 30.0, lastCheckedUtc: hoursAgo(3) }
        ],
        baselinePriceAud: 28.0,
        currentPriceAud: 28.99,
        stockCount: 3,
        lowStockThreshold: 2,
        lastCheckedUtc: hoursAgo(3),
        updatedAt: now
      },
      {
        id: 'sh-3',
        householdId: HOUSEHOLD_ID,
        name: 'WaterWipes Bulk Box (12 x 60)',
        category: 'wipes',
        store: 'Amazon AU',
        productUrl: 'https://www.amazon.com.au/',
        packUnits: 720,
        listings: [
          { id: 'ls-3a', store: 'Amazon AU', productUrl: 'https://www.amazon.com.au/', currentPriceAud: 46.0, lastCheckedUtc: hoursAgo(3) },
          { id: 'ls-3b', store: 'Baby Bunting', productUrl: 'https://www.babybunting.com.au/', currentPriceAud: 52.0, lastCheckedUtc: hoursAgo(3) }
        ],
        baselinePriceAud: 50.0,
        currentPriceAud: 46.0,
        stockCount: 2,
        lowStockThreshold: 1,
        lastCheckedUtc: hoursAgo(3),
        updatedAt: now
      }
    ]);

    await db.expenses.bulkPut([
      { id: 'ex-1', householdId: HOUSEHOLD_ID, itemId: 'sh-1', itemName: 'Huggies Ultra Dry Size 3 (108pk)', category: 'nappies', date: daysAgoDate(8), quantity: 2, unitPriceAud: 36.0, totalAud: 72.0, store: 'Chemist Warehouse', updatedAt: now },
      { id: 'ex-2', householdId: HOUSEHOLD_ID, itemId: 'sh-2', itemName: 'Aptamil Gold+ Stage 1 (900g)', category: 'formula', date: daysAgoDate(6), quantity: 3, unitPriceAud: 29.5, totalAud: 88.5, store: 'Woolworths', updatedAt: now },
      { id: 'ex-3', householdId: HOUSEHOLD_ID, itemId: 'sh-3', itemName: 'WaterWipes Bulk Box (12 x 60)', category: 'wipes', date: daysAgoDate(3), quantity: 1, unitPriceAud: 46.0, totalAud: 46.0, store: 'Amazon AU', updatedAt: now }
    ]);
  });
}
