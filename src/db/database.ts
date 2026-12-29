import Dexie, { type Table } from 'dexie';
import { blobToDataUrl } from '@/domain/photoCompression';
import type {
  AppSettings,
  ChildProfile,
  CustomRoutine,
  FeedLog,
  FoodEntry,
  GrowthLog,
  NappyLog,
  PumpingLog,
  RestockExpense,
  RoutineLog,
  SicknessEpisode,
  SicknessPhoto,
  SleepLog,
  SyncQueueItem,
  TemperatureLog,
  TrackedItem,
  VaccineRecord
} from '@/types/models';

export class BabyTrackerDB extends Dexie {
  children!: Table<ChildProfile, string>;
  sleeps!: Table<SleepLog, string>;
  feeds!: Table<FeedLog, string>;
  pumpings!: Table<PumpingLog, string>;
  nappies!: Table<NappyLog, string>;
  growths!: Table<GrowthLog, string>;
  sicknesses!: Table<SicknessEpisode, string>;
  temperatures!: Table<TemperatureLog, string>;
  photos!: Table<SicknessPhoto, string>;
  routines!: Table<CustomRoutine, string>;
  routineLogs!: Table<RoutineLog, string>;
  foods!: Table<FoodEntry, string>;
  shopItems!: Table<TrackedItem, string>;
  expenses!: Table<RestockExpense, string>;
  vaccines!: Table<VaccineRecord, string>;
  settings!: Table<AppSettings, string>;
  syncQueue!: Table<SyncQueueItem, number>;

  constructor() {
    super('BabyTrackerDB');
    this.version(1).stores({
      children: 'id, householdId, updatedAt',
      sleeps: 'id, childId, startUtc, endUtc, updatedAt',
      feeds: 'id, childId, startUtc, endUtc, updatedAt',
      pumpings: 'id, childId, timestampUtc, updatedAt',
      nappies: 'id, childId, timestampUtc, updatedAt',
      growths: 'id, childId, date, updatedAt',
      sicknesses: 'id, childId, startedAtUtc, updatedAt',
      temperatures: 'id, childId, episodeId, timestampUtc, updatedAt',
      photos: 'id, childId, episodeId, timestampUtc, updatedAt',
      routines: 'id, childId, active, updatedAt',
      routineLogs: 'id, childId, routineId, timestampUtc, updatedAt',
      foods: 'id, childId, dateTried, rating, updatedAt',
      shopItems: 'id, householdId, category, updatedAt',
      expenses: 'id, householdId, itemId, date, updatedAt',
      vaccines: 'id, childId, scheduleKey, updatedAt',
      settings: 'id',
      syncQueue: '++id, table, recordId, createdAtUtc'
    });
    // v2: compound indexes for fast date-windowed queries over 5+ years of logs
    this.version(2).stores({
      sleeps: 'id, childId, [childId+startUtc], startUtc, endUtc, updatedAt',
      feeds: 'id, childId, [childId+startUtc], startUtc, endUtc, updatedAt',
      pumpings: 'id, childId, [childId+timestampUtc], timestampUtc, updatedAt',
      nappies: 'id, childId, [childId+timestampUtc], timestampUtc, updatedAt',
      growths: 'id, childId, [childId+date], date, updatedAt',
      sicknesses: 'id, childId, [childId+startedAtUtc], startedAtUtc, updatedAt',
      temperatures: 'id, childId, [childId+timestampUtc], episodeId, timestampUtc, updatedAt',
      photos: 'id, childId, [childId+episodeId], episodeId, timestampUtc, updatedAt',
      routineLogs: 'id, childId, [childId+timestampUtc], routineId, timestampUtc, updatedAt'
    });
  }
}

export const db = new BabyTrackerDB();

export async function queueSync(table: string, recordId: string, operation: 'upsert' | 'delete', payload?: unknown) {
  await db.syncQueue.add({
    table,
    recordId,
    operation,
    payload,
    createdAtUtc: new Date().toISOString()
  });
}

export async function getPhotosForEpisode(episodeId: string): Promise<SicknessPhoto[]> {
  return db.photos.where('episodeId').equals(episodeId).reverse().sortBy('timestampUtc');
}

export async function getStorageQuotaInfo(): Promise<{ usedMb: number; quotaMb: number; pct: number } | null> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) return null;
  try {
    const est = await navigator.storage.estimate();
    const usedMb = Math.round(((est.usage ?? 0) / (1024 * 1024)) * 10) / 10;
    const quotaMb = Math.round(((est.quota ?? 0) / (1024 * 1024)) * 10) / 10;
    const pct = quotaMb > 0 ? Math.min(100, Math.round((usedMb / quotaMb) * 100)) : 0;
    return { usedMb, quotaMb, pct };
  } catch {
    return null;
  }
}

export async function exportAllDataJson(): Promise<string> {
  const [
    children, sleeps, feeds, pumpings, nappies, growths,
    sicknesses, temperatures, photos, routines, routineLogs,
    foods, shopItems, expenses, vaccines, settings
  ] = await Promise.all([
    db.children.toArray(),
    db.sleeps.toArray(),
    db.feeds.toArray(),
    db.pumpings.toArray(),
    db.nappies.toArray(),
    db.growths.toArray(),
    db.sicknesses.toArray(),
    db.temperatures.toArray(),
    db.photos.toArray(),
    db.routines.toArray(),
    db.routineLogs.toArray(),
    db.foods.toArray(),
    db.shopItems.toArray(),
    db.expenses.toArray(),
    db.vaccines.toArray(),
    db.settings.toArray()
  ]);

  // Encode binary Blob photos to base64 dataUrl so JSON backups preserve all doctor-visit photos
  const serializedPhotos = await Promise.all(
    photos.map(async (p) => {
      if (p.blob && !p.dataUrl) {
        const dataUrl = await blobToDataUrl(p.blob);
        return { ...p, blob: undefined, dataUrl };
      }
      return { ...p, blob: undefined };
    })
  );

  return JSON.stringify(
    {
      exportedAtUtc: new Date().toISOString(),
      version: 1,
      children,
      sleeps,
      feeds,
      pumpings,
      nappies,
      growths,
      sicknesses,
      temperatures,
      photos: serializedPhotos,
      routines,
      routineLogs,
      foods,
      shopItems,
      expenses,
      vaccines,
      settings
    },
    null,
    2
  );
}

const SAFE_PHOTO_DATA_URL_RE = /^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/;

export async function importAllDataJson(jsonText: string): Promise<void> {
  const data = JSON.parse(jsonText, (key, value) => {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      return undefined;
    }
    return value;
  });
  if (!data || typeof data !== 'object' || Array.isArray(data) || !Array.isArray(data.children)) {
    throw new Error('Invalid Baby Tracker backup JSON: missing children array.');
  }
  if (data.version !== undefined && data.version !== 1) {
    throw new Error(`Unsupported backup version: ${String(data.version)}`);
  }

  const validTableEntries: Array<{ table: (typeof db.tables)[number]; rows: Record<string, unknown>[] }> = [];
  for (const table of db.tables) {
    if (table.name === 'syncQueue') continue;
    if (data[table.name] === undefined) continue;
    if (!Array.isArray(data[table.name])) {
      throw new Error(`Invalid Baby Tracker backup JSON: ${table.name} must be an array.`);
    }
    const sanitizedRows: Record<string, unknown>[] = [];
    for (const row of data[table.name] as unknown[]) {
      if (!row || typeof row !== 'object' || Array.isArray(row)) {
        throw new Error(`Invalid record in ${table.name} backup table.`);
      }
      const rec = { ...(row as Record<string, unknown>) };
      if (typeof rec.id !== 'string' || !rec.id.trim()) {
        throw new Error(`Missing record id in ${table.name} backup table.`);
      }
      if (table.name === 'photos' && typeof rec.dataUrl === 'string' && rec.dataUrl.length > 0) {
        if (!SAFE_PHOTO_DATA_URL_RE.test(rec.dataUrl)) {
          delete rec.dataUrl;
        }
      }
      sanitizedRows.push(rec);
    }
    validTableEntries.push({ table, rows: sanitizedRows });
  }

  await db.transaction('rw', db.tables, async () => {
    await db.syncQueue.clear();
    for (const table of db.tables) {
      if (table.name === 'syncQueue') continue;
      await table.clear();
    }
    for (const { table, rows } of validTableEntries) {
      if (rows.length > 0) {
        await table.bulkPut(rows);
      }
    }
  });
}
