import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { db, exportAllDataJson, getPhotosForEpisode, getStorageQuotaInfo, importAllDataJson, queueSync } from '@/db/database';
import { DEFAULT_SETTINGS, seedDemoData } from '@/db/seedData';
import {
  flushSyncQueue,
  getCloudAuthState,
  pullFromSupabase,
  signInWithFamilyPassphrase,
  signOutFamily,
  subscribeToHouseholdRealtime
} from '@/db/sync';
import { getLocalDateKey } from '@/domain/time';
import type {
  AppSettings,
  BreastSide,
  ChildProfile,
  CustomRoutine,
  FeedLog,
  FeedMode,
  FoodEntry,
  GrowthLog,
  NappyLog,
  PumpingLog,
  RestockExpense,
  RoutineLog,
  SicknessEpisode,
  SicknessPhoto,
  SleepLog,
  TemperatureLog,
  ThemeMode,
  TrackedItem,
  VaccineRecord
} from '@/types/models';

function uid(prefix: string): string {
  return `${prefix}-${crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`}`;
}

interface ToastState {
  message: string;
  onUndo?: () => Promise<void>;
}

interface AppContextValue {
  ready: boolean;
  settings: AppSettings;
  childrenList: ChildProfile[];
  activeChild: ChildProfile | null;
  sleeps: SleepLog[];
  feeds: FeedLog[];
  pumpings: PumpingLog[];
  nappies: NappyLog[];
  growths: GrowthLog[];
  sicknesses: SicknessEpisode[];
  temperatures: TemperatureLog[];
  routines: CustomRoutine[];
  routineLogs: RoutineLog[];
  foods: FoodEntry[];
  shopItems: TrackedItem[];
  expenses: RestockExpense[];
  vaccines: VaccineRecord[];
  pendingSyncCount: number;
  storageQuota: { usedMb: number; quotaMb: number; pct: number } | null;
  cloudAuth: { configured: boolean; signedIn: boolean; email?: string };
  refreshStorageQuota: () => Promise<void>;
  loadEpisodePhotos: (episodeId: string) => Promise<SicknessPhoto[]>;
  unlockFamilySync: (passphrase: string, email?: string) => Promise<{ ok: boolean; error?: string }>;
  lockFamilySync: () => Promise<void>;
  toast: ToastState | null;
  dismissToast: () => void;
  showToast: (message: string, onUndo?: () => Promise<void>) => void;
  setActiveChildId: (id: string) => Promise<void>;
  addChild: (child: Omit<ChildProfile, 'id' | 'householdId' | 'updatedAt'>) => Promise<void>;
  deleteChild: (id: string) => Promise<void>;
  setTheme: (theme: ThemeMode) => Promise<void>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  startSleep: (kind?: 'nap' | 'night') => Promise<void>;
  stopSleep: (id: string) => Promise<void>;
  updateSleep: (id: string, patch: Partial<Pick<SleepLog, 'kind' | 'startUtc' | 'endUtc' | 'notes'>>) => Promise<void>;
  deleteSleep: (id: string) => Promise<void>;
  nudgeSleepStart: (id: string, deltaMinutes: number) => Promise<void>;
  startFeed: (mode: FeedMode, amountMl?: number, side?: BreastSide) => Promise<void>;
  stopFeed: (id: string, amountMl?: number, side?: BreastSide) => Promise<void>;
  updateFeed: (id: string, patch: Partial<Pick<FeedLog, 'mode' | 'amountMl' | 'side' | 'notes'>>) => Promise<void>;
  deleteFeed: (id: string) => Promise<void>;
  nudgeFeedStart: (id: string, deltaMinutes: number) => Promise<void>;
  addNappy: (nappy: Omit<NappyLog, 'id' | 'childId' | 'timestampUtc' | 'updatedAt'>) => Promise<void>;
  deleteNappy: (id: string) => Promise<void>;
  addGrowth: (growth: Omit<GrowthLog, 'id' | 'childId' | 'updatedAt'>) => Promise<void>;
  deleteGrowth: (id: string) => Promise<void>;
  addTemperature: (tempC: number, episodeId?: string, notes?: string) => Promise<void>;
  addSicknessEpisode: (title: string, notes?: string) => Promise<void>;
  addSicknessPhoto: (episodeId: string, caption: string, blob: Blob) => Promise<void>;
  logRoutineDose: (routine: CustomRoutine) => Promise<void>;
  addCustomRoutine: (routine: Omit<CustomRoutine, 'id' | 'childId' | 'active' | 'updatedAt'>) => Promise<void>;
  deactivateRoutine: (id: string) => Promise<void>;
  addFoodEntry: (entry: Omit<FoodEntry, 'id' | 'childId' | 'updatedAt'>) => Promise<void>;
  deleteFood: (id: string) => Promise<void>;
  toggleVaccine: (scheduleKey: string) => Promise<void>;
  addShopItem: (item: Omit<TrackedItem, 'id' | 'householdId' | 'updatedAt'>) => Promise<void>;
  restockShopItem: (item: TrackedItem, qty?: number, unitPrice?: number) => Promise<void>;
  updateShopItemPrice: (id: string, newPriceAud: number, listingId?: string) => Promise<void>;
  addStoreListing: (itemId: string, store: string, priceAud: number, productUrl?: string) => Promise<void>;
  deleteShopItem: (id: string) => Promise<void>;
  addPumpingLog: (amountMl: number, side: BreastSide, storedInFreezer: boolean) => Promise<void>;
  resetDemoData: () => Promise<void>;
  loadFiveYearStressData: () => Promise<void>;
  exportBackup: () => Promise<string>;
  importBackup: (json: string) => Promise<void>;
  triggerSync: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [childrenList, setChildrenList] = useState<ChildProfile[]>([]);
  const [sleeps, setSleeps] = useState<SleepLog[]>([]);
  const [feeds, setFeeds] = useState<FeedLog[]>([]);
  const [pumpings, setPumpings] = useState<PumpingLog[]>([]);
  const [nappies, setNappies] = useState<NappyLog[]>([]);
  const [growths, setGrowths] = useState<GrowthLog[]>([]);
  const [sicknesses, setSicknesses] = useState<SicknessEpisode[]>([]);
  const [temperatures, setTemperatures] = useState<TemperatureLog[]>([]);
  const [routines, setRoutines] = useState<CustomRoutine[]>([]);
  const [routineLogs, setRoutineLogs] = useState<RoutineLog[]>([]);
  const [foods, setFoods] = useState<FoodEntry[]>([]);
  const [shopItems, setShopItems] = useState<TrackedItem[]>([]);
  const [expenses, setExpenses] = useState<RestockExpense[]>([]);
  const [vaccines, setVaccines] = useState<VaccineRecord[]>([]);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [storageQuota, setStorageQuota] = useState<{ usedMb: number; quotaMb: number; pct: number } | null>(null);
  const [cloudAuth, setCloudAuth] = useState<{ configured: boolean; signedIn: boolean; email?: string }>({ configured: false, signedIn: false });
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback((message: string, onUndo?: () => Promise<void>) => {
    setToast({ message, onUndo });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  const refreshStorageQuota = useCallback(async () => {
    setStorageQuota(await getStorageQuotaInfo());
  }, []);

  // Full parallel load used ONLY on startup, child switch, backup restore, and remote sync
  const reloadAll = useCallback(async () => {
    const [storedSettings, kids, items, exps, pending, auth] = await Promise.all([
      db.settings.get('default'),
      db.children.toArray(),
      db.shopItems.toArray(),
      db.expenses.toArray(),
      db.syncQueue.count(),
      getCloudAuthState()
    ]);

    const s = storedSettings ?? DEFAULT_SETTINGS;
    const activeId = kids.some((k) => k.id === s.activeChildId) ? s.activeChildId : kids[0]?.id ?? '';

    setSettings({ ...s, activeChildId: activeId });
    setChildrenList(kids);
    setShopItems(items);
    setExpenses(exps);
    setPendingSyncCount(pending);
    setCloudAuth(auth);

    if (activeId) {
      const [sl, fd, pm, np, gr, sk, tp, rt, rl, fo, vc] = await Promise.all([
        db.sleeps.where('childId').equals(activeId).toArray(),
        db.feeds.where('childId').equals(activeId).toArray(),
        db.pumpings.where('childId').equals(activeId).toArray(),
        db.nappies.where('childId').equals(activeId).toArray(),
        db.growths.where('childId').equals(activeId).toArray(),
        db.sicknesses.where('childId').equals(activeId).toArray(),
        db.temperatures.where('childId').equals(activeId).toArray(),
        db.routines.where('childId').equals(activeId).toArray(),
        db.routineLogs.where('childId').equals(activeId).toArray(),
        db.foods.where('childId').equals(activeId).toArray(),
        db.vaccines.where('childId').equals(activeId).toArray()
      ]);
      setSleeps(sl);
      setFeeds(fd);
      setPumpings(pm);
      setNappies(np);
      setGrowths(gr);
      setSicknesses(sk);
      setTemperatures(tp);
      setRoutines(rt);
      setRoutineLogs(rl);
      setFoods(fo);
      setVaccines(vc);
    }
  }, []);

  useEffect(() => {
    (async () => {
      await seedDemoData(false);
      await reloadAll();
      setReady(true);
    })();
  }, [reloadAll]);

  useEffect(() => {
    const root = document.documentElement;
    const isDark =
      settings.theme === 'dark' ||
      (settings.theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    root.classList.toggle('dark', isDark);
  }, [settings.theme]);

  useEffect(() => {
    if (!cloudAuth.signedIn) return;
    let cleanup: (() => void) | undefined;
    let cancelled = false;
    void subscribeToHouseholdRealtime(settings.householdId, () => {
      void reloadAll();
    }).then((fn) => {
      if (cancelled) fn();
      else cleanup = fn;
    });
    const onOnline = () => {
      void flushSyncQueue(settings.householdId).then(() => reloadAll());
    };
    window.addEventListener('online', onOnline);
    return () => {
      cancelled = true;
      cleanup?.();
      window.removeEventListener('online', onOnline);
    };
  }, [cloudAuth.signedIn, settings.householdId, reloadAll]);

  const activeChild = childrenList.find((c) => c.id === settings.activeChildId) ?? childrenList[0] ?? null;

  const bumpSync = useCallback(async (table: string, id: string, op: 'upsert' | 'delete', payload?: unknown) => {
    await queueSync(table, id, op, payload);
    setPendingSyncCount((c) => c + 1);
  }, []);

  const updateSettings = useCallback(async (patch: Partial<AppSettings>) => {
    const current = (await db.settings.get('default')) ?? DEFAULT_SETTINGS;
    const nextSettings: AppSettings = { ...current, ...patch };
    await db.settings.put(nextSettings);
    setSettings(nextSettings);
  }, []);

  const setActiveChildId = useCallback(async (id: string) => {
    await updateSettings({ activeChildId: id });
    await reloadAll();
  }, [updateSettings, reloadAll]);

  const addChild = useCallback(async (child: Omit<ChildProfile, 'id' | 'householdId' | 'updatedAt'>) => {
    const now = new Date().toISOString();
    const record: ChildProfile = { ...child, id: uid('child'), householdId: settings.householdId, updatedAt: now };
    await db.children.put(record);
    await bumpSync('children', record.id, 'upsert', record);
    await updateSettings({ activeChildId: record.id });
    await reloadAll();
    showToast(`Added ${record.name}`);
  }, [settings.householdId, bumpSync, updateSettings, reloadAll, showToast]);

  const deleteChild = useCallback(async (id: string) => {
    const remaining = childrenList.filter((c) => c.id !== id);
    if (remaining.length === 0) {
      showToast('Keep at least one child profile');
      return;
    }
    const target = childrenList.find((c) => c.id === id);
    await db.transaction('rw', db.tables, async () => {
      await db.children.delete(id);
      await db.sleeps.where('childId').equals(id).delete();
      await db.feeds.where('childId').equals(id).delete();
      await db.pumpings.where('childId').equals(id).delete();
      await db.nappies.where('childId').equals(id).delete();
      await db.growths.where('childId').equals(id).delete();
      await db.sicknesses.where('childId').equals(id).delete();
      await db.temperatures.where('childId').equals(id).delete();
      await db.photos.where('childId').equals(id).delete();
      await db.routines.where('childId').equals(id).delete();
      await db.routineLogs.where('childId').equals(id).delete();
      await db.foods.where('childId').equals(id).delete();
      await db.vaccines.where('childId').equals(id).delete();
    });
    await bumpSync('children', id, 'delete');
    if (settings.activeChildId === id) {
      await updateSettings({ activeChildId: remaining[0].id });
    }
    await reloadAll();
    showToast(`Deleted ${target?.name ?? 'child profile'}`);
  }, [childrenList, settings.activeChildId, bumpSync, updateSettings, reloadAll, showToast]);

  const setTheme = useCallback(async (theme: ThemeMode) => {
    await updateSettings({ theme });
  }, [updateSettings]);

  // --- Incremental write operations (zero full-table Dexie reloads on tap!) ---

  const startSleep = useCallback(async (kind: 'nap' | 'night' = 'nap') => {
    if (!activeChild || sleeps.some((s) => !s.endUtc)) return;
    const now = new Date().toISOString();
    const record: SleepLog = { id: uid('sl'), childId: activeChild.id, startUtc: now, kind, updatedAt: now };
    await db.sleeps.put(record);
    setSleeps((prev) => [...prev, record]);
    await bumpSync('sleeps', record.id, 'upsert', record);
  }, [activeChild, sleeps, bumpSync]);

  const stopSleep = useCallback(async (id: string) => {
    const existing = sleeps.find((s) => s.id === id) ?? (await db.sleeps.get(id));
    if (!existing) return;
    const now = new Date().toISOString();
    const updated: SleepLog = { ...existing, endUtc: now, updatedAt: now };
    await db.sleeps.put(updated);
    setSleeps((prev) => prev.map((s) => (s.id === id ? updated : s)));
    await bumpSync('sleeps', id, 'upsert', updated);
    showToast('Sleep logged', async () => {
      await db.sleeps.put(existing);
      setSleeps((prev) => prev.map((s) => (s.id === id ? existing : s)));
      await bumpSync('sleeps', id, 'upsert', existing);
    });
  }, [sleeps, bumpSync, showToast]);

  const updateSleep = useCallback(async (id: string, patch: Partial<Pick<SleepLog, 'kind' | 'startUtc' | 'endUtc' | 'notes'>>) => {
    const existing = sleeps.find((s) => s.id === id) ?? (await db.sleeps.get(id));
    if (!existing) return;
    const updated: SleepLog = { ...existing, ...patch, updatedAt: new Date().toISOString() };
    await db.sleeps.put(updated);
    setSleeps((prev) => prev.map((s) => (s.id === id ? updated : s)));
    await bumpSync('sleeps', id, 'upsert', updated);
    showToast('Sleep entry updated');
  }, [sleeps, bumpSync, showToast]);

  const deleteSleep = useCallback(async (id: string) => {
    const existing = sleeps.find((s) => s.id === id) ?? (await db.sleeps.get(id));
    if (!existing) return;
    await db.sleeps.delete(id);
    setSleeps((prev) => prev.filter((s) => s.id !== id));
    await bumpSync('sleeps', id, 'delete');
    showToast('Sleep entry deleted', async () => {
      await db.sleeps.put(existing);
      setSleeps((prev) => [...prev, existing]);
      await bumpSync('sleeps', id, 'upsert', existing);
    });
  }, [sleeps, bumpSync, showToast]);

  const nudgeSleepStart = useCallback(async (id: string, deltaMinutes: number) => {
    const existing = sleeps.find((s) => s.id === id) ?? (await db.sleeps.get(id));
    if (!existing) return;
    const shifted = new Date(Date.parse(existing.startUtc) + deltaMinutes * 60000).toISOString();
    const updated: SleepLog = { ...existing, startUtc: shifted, updatedAt: new Date().toISOString() };
    await db.sleeps.put(updated);
    setSleeps((prev) => prev.map((s) => (s.id === id ? updated : s)));
    await bumpSync('sleeps', id, 'upsert', updated);
  }, [sleeps, bumpSync]);

  const startFeed = useCallback(async (mode: FeedMode, amountMl?: number, side?: BreastSide) => {
    if (!activeChild || feeds.some((f) => !f.endUtc)) return;
    const now = new Date().toISOString();
    const record: FeedLog = {
      id: uid('fd'),
      childId: activeChild.id,
      startUtc: now,
      mode,
      amountMl: mode === 'breast' ? undefined : amountMl,
      side: mode === 'breast' ? side : undefined,
      updatedAt: now
    };
    await db.feeds.put(record);
    setFeeds((prev) => [...prev, record]);
    await bumpSync('feeds', record.id, 'upsert', record);
  }, [activeChild, feeds, bumpSync]);

  const stopFeed = useCallback(async (id: string, amountMl?: number, side?: BreastSide) => {
    const existing = feeds.find((f) => f.id === id) ?? (await db.feeds.get(id));
    if (!existing) return;
    const now = new Date().toISOString();
    const updated: FeedLog = {
      ...existing,
      endUtc: now,
      amountMl: existing.mode === 'breast' ? undefined : (amountMl ?? existing.amountMl),
      side: existing.mode === 'breast' ? (side ?? existing.side) : undefined,
      updatedAt: now
    };
    await db.feeds.put(updated);
    setFeeds((prev) => prev.map((f) => (f.id === id ? updated : f)));
    await bumpSync('feeds', id, 'upsert', updated);
    showToast('Feed logged', async () => {
      await db.feeds.put(existing);
      setFeeds((prev) => prev.map((f) => (f.id === id ? existing : f)));
      await bumpSync('feeds', id, 'upsert', existing);
    });
  }, [feeds, bumpSync, showToast]);

  const updateFeed = useCallback(async (id: string, patch: Partial<Pick<FeedLog, 'mode' | 'amountMl' | 'side' | 'notes'>>) => {
    const existing = feeds.find((f) => f.id === id) ?? (await db.feeds.get(id));
    if (!existing) return;
    const updated: FeedLog = { ...existing, ...patch, updatedAt: new Date().toISOString() };
    await db.feeds.put(updated);
    setFeeds((prev) => prev.map((f) => (f.id === id ? updated : f)));
    await bumpSync('feeds', id, 'upsert', updated);
    showToast('Feed entry updated');
  }, [feeds, bumpSync, showToast]);

  const deleteFeed = useCallback(async (id: string) => {
    const existing = feeds.find((f) => f.id === id) ?? (await db.feeds.get(id));
    if (!existing) return;
    await db.feeds.delete(id);
    setFeeds((prev) => prev.filter((f) => f.id !== id));
    await bumpSync('feeds', id, 'delete');
    showToast('Feed deleted', async () => {
      await db.feeds.put(existing);
      setFeeds((prev) => [...prev, existing]);
      await bumpSync('feeds', id, 'upsert', existing);
    });
  }, [feeds, bumpSync, showToast]);

  const nudgeFeedStart = useCallback(async (id: string, deltaMinutes: number) => {
    const existing = feeds.find((f) => f.id === id) ?? (await db.feeds.get(id));
    if (!existing) return;
    const shifted = new Date(Date.parse(existing.startUtc) + deltaMinutes * 60000).toISOString();
    const updated: FeedLog = { ...existing, startUtc: shifted, updatedAt: new Date().toISOString() };
    await db.feeds.put(updated);
    setFeeds((prev) => prev.map((f) => (f.id === id ? updated : f)));
    await bumpSync('feeds', id, 'upsert', updated);
  }, [feeds, bumpSync]);

  const addNappy = useCallback(async (nappy: Omit<NappyLog, 'id' | 'childId' | 'timestampUtc' | 'updatedAt'>) => {
    if (!activeChild) return;
    const now = new Date().toISOString();
    const record: NappyLog = { ...nappy, id: uid('np'), childId: activeChild.id, timestampUtc: now, updatedAt: now };
    await db.nappies.put(record);
    setNappies((prev) => [...prev, record]);
    await bumpSync('nappies', record.id, 'upsert', record);
    showToast('Nappy logged', async () => {
      await db.nappies.delete(record.id);
      setNappies((prev) => prev.filter((n) => n.id !== record.id));
      await bumpSync('nappies', record.id, 'delete');
    });
  }, [activeChild, bumpSync, showToast]);

  const deleteNappy = useCallback(async (id: string) => {
    const existing = nappies.find((n) => n.id === id) ?? (await db.nappies.get(id));
    if (!existing) return;
    await db.nappies.delete(id);
    setNappies((prev) => prev.filter((n) => n.id !== id));
    await bumpSync('nappies', id, 'delete');
    showToast('Nappy deleted', async () => {
      await db.nappies.put(existing);
      setNappies((prev) => [...prev, existing]);
      await bumpSync('nappies', id, 'upsert', existing);
    });
  }, [nappies, bumpSync, showToast]);

  const addGrowth = useCallback(async (growth: Omit<GrowthLog, 'id' | 'childId' | 'updatedAt'>) => {
    if (!activeChild) return;
    const now = new Date().toISOString();
    const record: GrowthLog = { ...growth, id: uid('gr'), childId: activeChild.id, updatedAt: now };
    await db.growths.put(record);
    setGrowths((prev) => [...prev, record]);
    await bumpSync('growths', record.id, 'upsert', record);
    showToast('Growth record saved');
  }, [activeChild, bumpSync, showToast]);

  const deleteGrowth = useCallback(async (id: string) => {
    await db.growths.delete(id);
    setGrowths((prev) => prev.filter((g) => g.id !== id));
    await bumpSync('growths', id, 'delete');
    showToast('Growth record deleted');
  }, [bumpSync, showToast]);

  const addTemperature = useCallback(async (tempC: number, episodeId?: string, notes?: string) => {
    if (!activeChild) return;
    const now = new Date().toISOString();
    const record: TemperatureLog = { id: uid('tp'), childId: activeChild.id, episodeId, timestampUtc: now, tempC, site: 'axillary', notes, updatedAt: now };
    await db.temperatures.put(record);
    setTemperatures((prev) => [...prev, record]);
    await bumpSync('temperatures', record.id, 'upsert', record);
    showToast(`Logged ${tempC.toFixed(1)}°C`, async () => {
      await db.temperatures.delete(record.id);
      setTemperatures((prev) => prev.filter((t) => t.id !== record.id));
      await bumpSync('temperatures', record.id, 'delete');
    });
  }, [activeChild, bumpSync, showToast]);

  const addSicknessEpisode = useCallback(async (title: string, notes?: string) => {
    if (!activeChild) return;
    const now = new Date().toISOString();
    const record: SicknessEpisode = { id: uid('ep'), childId: activeChild.id, title, startedAtUtc: now, notes, updatedAt: now };
    await db.sicknesses.put(record);
    setSicknesses((prev) => [...prev, record]);
    await bumpSync('sicknesses', record.id, 'upsert', record);
    showToast('Sickness episode added');
  }, [activeChild, bumpSync, showToast]);

  const addSicknessPhoto = useCallback(async (episodeId: string, caption: string, blob: Blob) => {
    if (!activeChild) return;
    const now = new Date().toISOString();
    const id = uid('ph');
    const storagePath = `${settings.householdId}/${activeChild.id}/${episodeId}/${id}.jpg`;
    const record: SicknessPhoto = { id, childId: activeChild.id, episodeId, timestampUtc: now, caption, blob, storagePath, updatedAt: now };
    await db.photos.put(record);
    await bumpSync('photos', id, 'upsert', { ...record, blob: undefined });
    showToast('Photo saved to doctor gallery');
  }, [activeChild, settings.householdId, bumpSync, showToast]);

  const logRoutineDose = useCallback(async (routine: CustomRoutine) => {
    if (!activeChild) return;
    const now = new Date().toISOString();
    const record: RoutineLog = { id: uid('rl'), childId: activeChild.id, routineId: routine.id, timestampUtc: now, doseGiven: routine.dose, updatedAt: now };
    await db.routineLogs.put(record);
    setRoutineLogs((prev) => [...prev, record]);
    await bumpSync('routineLogs', record.id, 'upsert', record);
    showToast(`Logged ${routine.name}`, async () => {
      await db.routineLogs.delete(record.id);
      setRoutineLogs((prev) => prev.filter((r) => r.id !== record.id));
      await bumpSync('routineLogs', record.id, 'delete');
    });
  }, [activeChild, bumpSync, showToast]);

  const addCustomRoutine = useCallback(async (routine: Omit<CustomRoutine, 'id' | 'childId' | 'active' | 'updatedAt'>) => {
    if (!activeChild) return;
    const now = new Date().toISOString();
    const record: CustomRoutine = { ...routine, id: uid('rt'), childId: activeChild.id, active: true, updatedAt: now };
    await db.routines.put(record);
    setRoutines((prev) => [...prev, record]);
    await bumpSync('routines', record.id, 'upsert', record);
    showToast(`Added routine: ${routine.name}`);
  }, [activeChild, bumpSync, showToast]);

  const deactivateRoutine = useCallback(async (id: string) => {
    const existing = routines.find((r) => r.id === id) ?? (await db.routines.get(id));
    if (!existing) return;
    const updated: CustomRoutine = { ...existing, active: false, endDate: getLocalDateKey(), updatedAt: new Date().toISOString() };
    await db.routines.put(updated);
    setRoutines((prev) => prev.map((r) => (r.id === id ? updated : r)));
    await bumpSync('routines', id, 'upsert', updated);
    showToast(`Ended routine: ${existing.name}`);
  }, [routines, bumpSync, showToast]);

  const addFoodEntry = useCallback(async (entry: Omit<FoodEntry, 'id' | 'childId' | 'updatedAt'>) => {
    if (!activeChild) return;
    const now = new Date().toISOString();
    const record: FoodEntry = { ...entry, id: uid('fo'), childId: activeChild.id, updatedAt: now };
    await db.foods.put(record);
    setFoods((prev) => [...prev, record]);
    await bumpSync('foods', record.id, 'upsert', record);
    showToast(`Saved ${entry.foodName}`);
  }, [activeChild, bumpSync, showToast]);

  const deleteFood = useCallback(async (id: string) => {
    await db.foods.delete(id);
    setFoods((prev) => prev.filter((f) => f.id !== id));
    await bumpSync('foods', id, 'delete');
    showToast('Food entry deleted');
  }, [bumpSync, showToast]);

  const toggleVaccine = useCallback(async (scheduleKey: string) => {
    if (!activeChild) return;
    const existing = vaccines.find((v) => v.scheduleKey === scheduleKey);
    const now = new Date().toISOString();
    if (existing?.completedDate) {
      await db.vaccines.delete(existing.id);
      setVaccines((prev) => prev.filter((v) => v.id !== existing.id));
      await bumpSync('vaccines', existing.id, 'delete');
    } else {
      const record: VaccineRecord = {
        id: existing?.id ?? uid('vc'),
        childId: activeChild.id,
        scheduleKey,
        completedDate: getLocalDateKey(),
        updatedAt: now
      };
      await db.vaccines.put(record);
      setVaccines((prev) => [...prev.filter((v) => v.id !== record.id), record]);
      await bumpSync('vaccines', record.id, 'upsert', record);
    }
  }, [activeChild, vaccines, bumpSync]);

  const addShopItem = useCallback(async (item: Omit<TrackedItem, 'id' | 'householdId' | 'updatedAt'>) => {
    const now = new Date().toISOString();
    const record: TrackedItem = { ...item, id: uid('sh'), householdId: settings.householdId, lastCheckedUtc: now, updatedAt: now };
    await db.shopItems.put(record);
    setShopItems((prev) => [...prev, record]);
    await bumpSync('shopItems', record.id, 'upsert', record);
    showToast(`Tracking ${item.name}`);
  }, [settings.householdId, bumpSync, showToast]);

  const restockShopItem = useCallback(async (item: TrackedItem, qty = 1, unitPrice?: number) => {
    const now = new Date().toISOString();
    const price = unitPrice ?? item.currentPriceAud;
    const updatedItem: TrackedItem = { ...item, stockCount: item.stockCount + qty, updatedAt: now };
    const expense: RestockExpense = {
      id: uid('ex'),
      householdId: settings.householdId,
      itemId: item.id,
      itemName: item.name,
      category: item.category,
      date: getLocalDateKey(),
      quantity: qty,
      unitPriceAud: price,
      totalAud: Math.round(qty * price * 100) / 100,
      store: item.store,
      updatedAt: now
    };
    await db.shopItems.put(updatedItem);
    await db.expenses.put(expense);
    setShopItems((prev) => prev.map((s) => (s.id === item.id ? updatedItem : s)));
    setExpenses((prev) => [...prev, expense]);
    await bumpSync('shopItems', updatedItem.id, 'upsert', updatedItem);
    await bumpSync('expenses', expense.id, 'upsert', expense);
    showToast(`Restocked +${qty} ($${expense.totalAud.toFixed(2)} AUD)`, async () => {
      await db.shopItems.put(item);
      await db.expenses.delete(expense.id);
      setShopItems((prev) => prev.map((s) => (s.id === item.id ? item : s)));
      setExpenses((prev) => prev.filter((e) => e.id !== expense.id));
      await bumpSync('shopItems', item.id, 'upsert', item);
      await bumpSync('expenses', expense.id, 'delete');
    });
  }, [settings.householdId, bumpSync, showToast]);

  const updateShopItemPrice = useCallback(async (id: string, newPriceAud: number, listingId?: string) => {
    const existing = shopItems.find((s) => s.id === id) ?? (await db.shopItems.get(id));
    if (!existing) return;
    const now = new Date().toISOString();
    let nextListings = existing.listings;
    let bestPrice = newPriceAud;
    let bestStore = existing.store;

    if (listingId && existing.listings?.length) {
      nextListings = existing.listings.map((l) =>
        l.id === listingId ? { ...l, currentPriceAud: newPriceAud, lastCheckedUtc: now } : l
      );
      const cheapest = [...nextListings].sort((a, b) => a.currentPriceAud - b.currentPriceAud)[0];
      bestPrice = cheapest.currentPriceAud;
      bestStore = cheapest.store;
    }

    const updated: TrackedItem = {
      ...existing,
      listings: nextListings,
      currentPriceAud: bestPrice,
      store: bestStore,
      lastCheckedUtc: now,
      updatedAt: now
    };
    await db.shopItems.put(updated);
    setShopItems((prev) => prev.map((s) => (s.id === id ? updated : s)));
    await bumpSync('shopItems', id, 'upsert', updated);
    showToast(`Updated price to $${newPriceAud.toFixed(2)}`);
  }, [shopItems, bumpSync, showToast]);

  const addStoreListing = useCallback(async (itemId: string, store: string, priceAud: number, productUrl?: string) => {
    const existing = shopItems.find((s) => s.id === itemId) ?? (await db.shopItems.get(itemId));
    if (!existing) return;
    const now = new Date().toISOString();
    const baseListings = existing.listings?.length
      ? existing.listings
      : [{ id: uid('ls'), store: existing.store, productUrl: existing.productUrl, currentPriceAud: existing.currentPriceAud, lastCheckedUtc: existing.lastCheckedUtc }];
    const nextListings = [
      ...baseListings,
      { id: uid('ls'), store: store.trim(), productUrl: productUrl?.trim() || undefined, currentPriceAud: priceAud, lastCheckedUtc: now }
    ];
    const cheapest = [...nextListings].sort((a, b) => a.currentPriceAud - b.currentPriceAud)[0];
    const updated: TrackedItem = {
      ...existing,
      listings: nextListings,
      currentPriceAud: cheapest.currentPriceAud,
      store: cheapest.store,
      productUrl: cheapest.productUrl ?? existing.productUrl,
      lastCheckedUtc: now,
      updatedAt: now
    };
    await db.shopItems.put(updated);
    setShopItems((prev) => prev.map((s) => (s.id === itemId ? updated : s)));
    await bumpSync('shopItems', itemId, 'upsert', updated);
    showToast(`Added ${store.trim()} ($${priceAud.toFixed(2)})`);
  }, [shopItems, bumpSync, showToast]);

  const deleteShopItem = useCallback(async (id: string) => {
    await db.shopItems.delete(id);
    setShopItems((prev) => prev.filter((s) => s.id !== id));
    await bumpSync('shopItems', id, 'delete');
    showToast('Tracked item removed');
  }, [bumpSync, showToast]);

  const addPumpingLog = useCallback(async (amountMl: number, side: BreastSide, storedInFreezer: boolean) => {
    if (!activeChild) return;
    const now = new Date().toISOString();
    const record: PumpingLog = { id: uid('pm'), childId: activeChild.id, timestampUtc: now, amountMl, side, storedInFreezer, updatedAt: now };
    await db.pumpings.put(record);
    setPumpings((prev) => [...prev, record]);
    await bumpSync('pumpings', record.id, 'upsert', record);
    showToast(`Logged ${amountMl} mL pumped`);
  }, [activeChild, bumpSync, showToast]);

  const resetDemoData = useCallback(async () => {
    await seedDemoData(true);
    await reloadAll();
    showToast('Demo seed data restored');
  }, [reloadAll, showToast]);

  // Dynamic import keeps stressSeed.ts out of initial startup bundle
  const loadFiveYearStressData = useCallback(async () => {
    const { seedFiveYearStressDataset } = await import('@/db/stressSeed');
    const count = await seedFiveYearStressDataset();
    await reloadAll();
    showToast(`Loaded 5-year stress dataset (${count.toLocaleString()} records)`);
  }, [reloadAll, showToast]);

  const unlockFamilySync = useCallback(async (passphrase: string, email?: string) => {
    const res = await signInWithFamilyPassphrase(passphrase, email);
    if (res.ok) {
      await flushSyncQueue(settings.householdId);
      await pullFromSupabase(settings.householdId);
      await reloadAll();
      showToast('Family cloud sync unlocked');
    }
    return res;
  }, [settings.householdId, reloadAll, showToast]);

  const lockFamilySync = useCallback(async () => {
    await signOutFamily();
    await reloadAll();
    showToast('Signed out of cloud sync');
  }, [reloadAll, showToast]);

  const triggerSync = useCallback(async () => {
    const res = await flushSyncQueue(settings.householdId);
    const pulled = res.mode === 'supabase' ? await pullFromSupabase(settings.householdId) : 0;
    await reloadAll();
    if (res.mode === 'local') {
      showToast('Running in local offline mode (unlock cloud sync in More)');
    } else {
      showToast(`Synced: pushed ${res.flushed}, pulled ${pulled}`);
    }
  }, [settings.householdId, reloadAll, showToast]);

  return (
    <AppContext.Provider
      value={{
        ready,
        settings,
        childrenList,
        activeChild,
        sleeps,
        feeds,
        pumpings,
        nappies,
        growths,
        sicknesses,
        temperatures,
        routines,
        routineLogs,
        foods,
        shopItems,
        expenses,
        vaccines,
        pendingSyncCount,
        storageQuota,
        cloudAuth,
        refreshStorageQuota,
        loadEpisodePhotos: getPhotosForEpisode,
        unlockFamilySync,
        lockFamilySync,
        toast,
        dismissToast: () => setToast(null),
        showToast,
        setActiveChildId,
        addChild,
        deleteChild,
        setTheme,
        updateSettings,
        startSleep,
        stopSleep,
        updateSleep,
        deleteSleep,
        nudgeSleepStart,
        startFeed,
        stopFeed,
        updateFeed,
        deleteFeed,
        nudgeFeedStart,
        addNappy,
        deleteNappy,
        addGrowth,
        deleteGrowth,
        addTemperature,
        addSicknessEpisode,
        addSicknessPhoto,
        logRoutineDose,
        addCustomRoutine,
        deactivateRoutine,
        addFoodEntry,
        deleteFood,
        toggleVaccine,
        addShopItem,
        restockShopItem,
        updateShopItemPrice,
        addStoreListing,
        deleteShopItem,
        addPumpingLog,
        resetDemoData,
        loadFiveYearStressData,
        exportBackup: exportAllDataJson,
        importBackup: async (json: string) => {
          await importAllDataJson(json);
          await reloadAll();
          showToast('Backup restored');
        },
        triggerSync
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
