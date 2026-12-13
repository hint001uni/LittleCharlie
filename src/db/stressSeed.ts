import { db } from './database';
import { DEFAULT_SETTINGS } from './seedData';
import type {
  ChildProfile,
  FeedLog,
  FoodEntry,
  GrowthLog,
  NappyLog,
  RestockExpense,
  SicknessEpisode,
  SleepLog,
  TemperatureLog,
  TrackedItem,
  VaccineRecord
} from '@/types/models';

export async function seedFiveYearStressDataset(): Promise<number> {
  const birthMs = Date.parse('2021-12-13T00:00:00.000Z');
  const householdId = 'hh-sim-5y';
  const childId = 'child-sim-5y';
  const endIso = '2026-12-13T12:00:00.000Z';

  const child: ChildProfile = {
    id: childId,
    householdId,
    name: 'Maya (5y Stress)',
    dob: '2021-12-13',
    sex: 'female',
    auState: 'SA',
    updatedAt: endIso
  };

  const sleeps: SleepLog[] = [];
  const feeds: FeedLog[] = [];
  const nappies: NappyLog[] = [];
  const growths: GrowthLog[] = [];
  const sicknesses: SicknessEpisode[] = [];
  const temperatures: TemperatureLog[] = [];
  const foods: FoodEntry[] = [];
  const vaccines: VaccineRecord[] = [];
  const expenses: RestockExpense[] = [];

  const shopItems: TrackedItem[] = [
    {
      id: 'sim-sh-1',
      householdId,
      name: 'Huggies Ultra Dry (Bulk)',
      category: 'nappies',
      store: 'Chemist Warehouse',
      baselinePriceAud: 38.0,
      currentPriceAud: 34.0,
      stockCount: 2,
      lowStockThreshold: 2,
      updatedAt: endIso
    }
  ];

  for (let day = 0; day < 1825; day++) {
    const dayStartMs = birthMs + day * 86400000;
    const ageMonths = day / 30.4375;
    const isoDay = new Date(dayStartMs).toISOString().slice(0, 10);

    const nightStart = new Date(dayStartMs + 19 * 3600000).toISOString();
    const nightEnd = new Date(dayStartMs + 30 * 3600000).toISOString();
    sleeps.push({ id: `sim-sl-n-${day}`, childId, startUtc: nightStart, endUtc: nightEnd, kind: 'night', updatedAt: nightEnd });

    const napCount = ageMonths < 6 ? 3 : ageMonths < 14 ? 2 : ageMonths < 36 ? 1 : 0;
    for (let n = 0; n < napCount; n++) {
      const start = new Date(dayStartMs + (9 + n * 3.5) * 3600000).toISOString();
      const end = new Date(dayStartMs + (10.2 + n * 3.5) * 3600000).toISOString();
      sleeps.push({ id: `sim-sl-d-${day}-${n}`, childId, startUtc: start, endUtc: end, kind: 'nap', updatedAt: end });
    }

    const feedCount = ageMonths < 6 ? 7 : ageMonths < 12 ? 4 : ageMonths < 24 ? 2 : 0;
    for (let f = 0; f < feedCount; f++) {
      const start = new Date(dayStartMs + (6 + f * 2.5) * 3600000).toISOString();
      const end = new Date(dayStartMs + (6.3 + f * 2.5) * 3600000).toISOString();
      const isBreast = f % 2 === 0;
      feeds.push({
        id: `sim-fd-${day}-${f}`,
        childId,
        startUtc: start,
        endUtc: end,
        mode: isBreast ? 'breast' : 'formula',
        amountMl: isBreast ? undefined : 150,
        side: isBreast ? (f % 4 === 0 ? 'L' : 'R') : undefined,
        updatedAt: end
      });
    }

    const nappyCount = ageMonths < 12 ? 7 : ageMonths < 30 ? 5 : 0;
    for (let p = 0; p < nappyCount; p++) {
      const ts = new Date(dayStartMs + (7 + p * 2.2) * 3600000).toISOString();
      const hasPoop = p === 1;
      nappies.push({
        id: `sim-np-${day}-${p}`,
        childId,
        timestampUtc: ts,
        wet: 'normal',
        hasPoop,
        poopConsistency: hasPoop ? 'soft' : undefined,
        poopColor: hasPoop ? 'mustard' : undefined,
        poopSize: hasPoop ? 'medium' : undefined,
        updatedAt: ts
      });
    }

    if (day % 90 === 0) {
      growths.push({
        id: `sim-gr-${day}`,
        childId,
        date: isoDay,
        weightKg: Number((3.25 + ageMonths * 0.25).toFixed(2)),
        lengthCm: Number((49.2 + ageMonths * 1.0).toFixed(1)),
        headCm: Number((33.9 + Math.min(ageMonths, 24) * 0.55 + Math.max(0, ageMonths - 24) * 0.08).toFixed(1)),
        updatedAt: new Date(dayStartMs).toISOString()
      });
    }

    if (day > 0 && day % 150 === 0) {
      const epId = `sim-ep-${day}`;
      const ts = new Date(dayStartMs + 10 * 3600000).toISOString();
      sicknesses.push({ id: epId, childId, title: `Viral Episode #${Math.floor(day / 150)}`, startedAtUtc: ts, updatedAt: ts });
      temperatures.push({ id: `sim-tp-${day}`, childId, episodeId: epId, timestampUtc: ts, tempC: 38.4, site: 'axillary', updatedAt: ts });
    }

    if (day % 30 === 0) {
      expenses.push({
        id: `sim-ex-${day}`,
        householdId,
        itemId: 'sim-sh-1',
        itemName: 'Huggies Ultra Dry (Bulk)',
        category: 'nappies',
        date: isoDay,
        quantity: 2,
        unitPriceAud: 34.0,
        totalAud: 68.0,
        store: 'Chemist Warehouse',
        updatedAt: new Date(dayStartMs).toISOString()
      });
    }
  }

  for (let i = 0; i < 50; i++) {
    const triedDate = new Date(birthMs + (185 + i * 7) * 86400000).toISOString().slice(0, 10);
    foods.push({
      id: `sim-fo-${i}`,
      childId,
      foodName: `Food Item ${i + 1}`,
      dateTried: triedDate,
      rating: ((i % 5) + 1) as 1 | 2 | 3 | 4 | 5,
      reaction: i === 5 ? 'sensitivity' : i === 12 ? 'allergy' : 'none',
      updatedAt: `${triedDate}T00:00:00.000Z`
    });
  }

  const vKeys = [['birth', 0], ['2m', 60], ['4m', 120], ['6m', 180], ['12m', 365], ['18m', 545], ['4y', 1460]] as const;
  for (const [key, offsetDays] of vKeys) {
    const d = new Date(birthMs + offsetDays * 86400000).toISOString().slice(0, 10);
    vaccines.push({ id: `sim-vc-${key}`, childId, scheduleKey: key, completedDate: d, updatedAt: `${d}T00:00:00.000Z` });
  }

  await db.transaction('rw', db.tables, async () => {
    for (const t of db.tables) await t.clear();
    await db.settings.put({ ...DEFAULT_SETTINGS, activeChildId: childId, householdId });
    await db.children.put(child);
    await db.sleeps.bulkPut(sleeps);
    await db.feeds.bulkPut(feeds);
    await db.nappies.bulkPut(nappies);
    await db.growths.bulkPut(growths);
    await db.sicknesses.bulkPut(sicknesses);
    await db.temperatures.bulkPut(temperatures);
    await db.foods.bulkPut(foods);
    await db.vaccines.bulkPut(vaccines);
    await db.shopItems.bulkPut(shopItems);
    await db.expenses.bulkPut(expenses);
  });

  return sleeps.length + feeds.length + nappies.length + growths.length + foods.length + expenses.length;
}
