import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { db, exportAllDataJson, getPhotosForEpisode, getStorageQuotaInfo, importAllDataJson, queueSync } from '@/db/database';
import { DEFAULT_SETTINGS, seedDemoData } from '@/db/seedData';
import {
  enqueueAllLocalForSync,
  flushSyncQueue,
  getCloudAuthState,
  getSupabaseConfigForNative,
  isCloudConfigured,
  markLocalWrite,
  pullFromSupabase,
  pullRecordById,
  signInWithFamilyPassphrase,
  signOutFamily,
  subscribeToHouseholdRealtime,
  syncNativeRefreshedSession,
  wipeHouseholdCloud
} from '@/db/sync';
import { formatDurationMinutes, formatLocalTime, getChildAgeInfo, getLocalDateKey } from '@/domain/time';
import { blobToDataUrl } from '@/domain/photoCompression';
import { predictSchedule } from '@/domain/predictions';
import { getNursingSideSeconds, inferSleepKindByTime } from '@/domain/timers';
import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';
import {
  clearActiveTimerNotification,
  configureNativeWidgetSync,
  isIgnoringBatteryOptimizations,
  notifyNursingStarted,
  notifySleepStarted,
  requestIgnoreBatteryOptimizations,
  subscribeNativeTimerActions,
  updateNativeWidgetSummary,
  type NativeTimerActionEvent
} from '@/domain/timerNotifications';
import {
  cancelPushReminder,
  DEFAULT_PUSH_PREFS,
  getPushStatus,
  getStoredFcmEndpoint,
  schedulePushReminder,
  sendPartnerTimerPush,
  subscribeToWebPush,
  syncNativeFcmTokenIfChanged,
  syncWebPushSubscriptionIfGranted
} from '@/sync/push';
import type {
  AppSettings,
  BreastSide,
  ChildProfile,
  FeedLog,
  FoodEntry,
  GrowthLog,
  NappyLog,
  PumpingLog,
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
  foods: FoodEntry[];
  shopItems: TrackedItem[];
  vaccines: VaccineRecord[];
  pendingSyncCount: number;
  storageQuota: { usedMb: number; quotaMb: number; pct: number } | null;
  cloudAuth: { configured: boolean; signedIn: boolean; email?: string; lastSyncUtc?: string };
  refreshStorageQuota: () => Promise<void>;
  loadEpisodePhotos: (episodeId: string) => Promise<SicknessPhoto[]>;
  unlockFamilySync: (passphrase: string, email?: string) => Promise<{ ok: boolean; error?: string }>;
  lockFamilySync: () => Promise<void>;
  toast: ToastState | null;
  dismissToast: () => void;
  showToast: (message: string, onUndo?: () => Promise<void>) => void;
  dismissAlert: (alertId: string) => Promise<void>;
  addChild: (child: Omit<ChildProfile, 'id' | 'householdId' | 'updatedAt'>) => Promise<void>;
  updateChild: (id: string, patch: Partial<Omit<ChildProfile, 'id' | 'householdId' | 'updatedAt'>>) => Promise<void>;
  setTheme: (theme: ThemeMode) => Promise<void>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  // Sleep lifecycle (start, pause, resume, discard, save, edit, delete)
  startSleep: (kind?: 'nap' | 'night', startUtc?: string) => Promise<SleepLog | undefined>;
  pauseSleep: (id: string) => Promise<void>;
  resumeSleep: (id: string) => Promise<void>;
  discardSleep: (id: string) => Promise<void>;
  saveSleep: (id: string, patch?: Partial<Pick<SleepLog, 'startUtc' | 'endUtc' | 'kind' | 'notes'>>) => Promise<void>;
  logManualSleep: (kind: 'nap' | 'night', startUtc: string, endUtc: string, notes?: string) => Promise<void>;
  stopSleep: (id: string) => Promise<void>;
  updateSleep: (id: string, patch: Partial<Pick<SleepLog, 'kind' | 'startUtc' | 'endUtc' | 'notes' | 'pausedTotalSeconds'>>) => Promise<void>;
  deleteSleep: (id: string) => Promise<void>;
  // Feeding lifecycle (dual L/R nursing + bottle)
  toggleNursingSide: (side: 'L' | 'R') => Promise<FeedLog | undefined>;
  saveNursingFeed: (id: string, patch?: Partial<Pick<FeedLog, 'startUtc' | 'endUtc' | 'notes'>>) => Promise<void>;
  discardFeed: (id: string) => Promise<void>;
  logBottleFeed: (mode: 'formula' | 'expressed', amountMl: number, startUtc?: string, notes?: string) => Promise<void>;
  updateFeed: (id: string, patch: Partial<Pick<FeedLog, 'mode' | 'startUtc' | 'endUtc' | 'amountMl' | 'side' | 'leftSeconds' | 'rightSeconds' | 'notes'>>) => Promise<void>;
  deleteFeed: (id: string) => Promise<void>;
  // Nappy / Potty
  addNappy: (nappy: Omit<NappyLog, 'id' | 'childId' | 'timestampUtc' | 'updatedAt'>, timestampUtc?: string) => Promise<void>;
  updateNappy: (id: string, patch: Partial<Omit<NappyLog, 'id' | 'childId'>>) => Promise<void>;
  deleteNappy: (id: string) => Promise<void>;
  // Growth
  addGrowth: (growth: Omit<GrowthLog, 'id' | 'childId' | 'updatedAt'>) => Promise<void>;
  deleteGrowth: (id: string) => Promise<void>;
  // Sickness & Temp
  addTemperature: (tempC: number, episodeId?: string, notes?: string) => Promise<void>;
  addSicknessEpisode: (title: string, notes?: string) => Promise<SicknessEpisode | undefined>;
  resolveSicknessEpisode: (id: string, resolved: boolean) => Promise<void>;
  deleteSicknessEpisode: (id: string) => Promise<void>;
  addSicknessPhoto: (episodeId: string, caption: string, blob: Blob) => Promise<void>;
  // Solids / Food
  addFoodEntry: (entry: Omit<FoodEntry, 'id' | 'childId' | 'updatedAt'>) => Promise<void>;
  deleteFood: (id: string) => Promise<void>;
  // Vaccines
  toggleVaccine: (scheduleKey: string) => Promise<void>;
  // Shop
  addShopItem: (item: Omit<TrackedItem, 'id' | 'householdId' | 'updatedAt'>) => Promise<void>;
  updateShopItem: (id: string, patch: Partial<Pick<TrackedItem, 'name' | 'category' | 'baselinePriceAud' | 'packUnits' | 'stockCount' | 'lowStockThreshold' | 'listings' | 'notes' | 'productUrl'>>) => Promise<void>;
  deleteShopItem: (id: string) => Promise<void>;
  // Pumping
  addPumpingLog: (amountMl: number, side: BreastSide, storedInFreezer: boolean) => Promise<void>;
  // System
  resetDemoData: () => Promise<void>;
  exportBackup: () => Promise<string>;
  importBackup: (json: string) => Promise<void>;
  triggerSync: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

function mergeSettings(stored?: Partial<AppSettings>): AppSettings {
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    alertRules: {
      ...DEFAULT_SETTINGS.alertRules,
      ...(stored?.alertRules ?? {})
    },
    dismissedAlerts: {
      ...(stored?.dismissedAlerts ?? {})
    },
    pushPrefs: stored?.pushPrefs
  };
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [nativeQueueReady, setNativeQueueReady] = useState(!Capacitor.isNativePlatform());
  const [initialCloudPullDone, setInitialCloudPullDone] = useState(false);
  const initialCloudPullSucceededRef = useRef(false);
  const timerActionLockRef = useRef(false);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [childrenList, setChildrenList] = useState<ChildProfile[]>([]);
  const [sleeps, setSleeps] = useState<SleepLog[]>([]);
  const [feeds, setFeeds] = useState<FeedLog[]>([]);
  const [pumpings, setPumpings] = useState<PumpingLog[]>([]);
  const [nappies, setNappies] = useState<NappyLog[]>([]);
  const [growths, setGrowths] = useState<GrowthLog[]>([]);
  const [sicknesses, setSicknesses] = useState<SicknessEpisode[]>([]);
  const [temperatures, setTemperatures] = useState<TemperatureLog[]>([]);
  const [foods, setFoods] = useState<FoodEntry[]>([]);
  const [shopItems, setShopItems] = useState<TrackedItem[]>([]);
  const [vaccines, setVaccines] = useState<VaccineRecord[]>([]);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [storageQuota, setStorageQuota] = useState<{ usedMb: number; quotaMb: number; pct: number } | null>(null);
  const [cloudAuth, setCloudAuth] = useState<{ configured: boolean; signedIn: boolean; email?: string; lastSyncUtc?: string }>({ configured: false, signedIn: false });
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback((message: string, onUndo?: () => Promise<void>) => {
    setToast({ message, onUndo });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const ms = toast.onUndo ? 4500 : 2400;
    const t = setTimeout(() => setToast(null), ms);
    return () => clearTimeout(t);
  }, [toast]);

  const refreshStorageQuota = useCallback(async () => {
    setStorageQuota(await getStorageQuotaInfo());
  }, []);

  const reloadAll = useCallback(async () => {
    const [storedSettings, kids, items, pending, auth] = await Promise.all([
      db.settings.get('default'),
      db.children.toArray(),
      db.shopItems.toArray(),
      db.syncQueue.count(),
      getCloudAuthState()
    ]);

    const s = mergeSettings(storedSettings);
    const activeId = kids.some((k) => k.id === s.activeChildId) ? s.activeChildId : kids[0]?.id ?? '';

    setSettings({ ...s, activeChildId: activeId });
    setChildrenList(kids);
    setShopItems(items);
    setPendingSyncCount(auth.signedIn ? pending : 0);
    setCloudAuth((prev) => ({ ...auth, lastSyncUtc: prev.lastSyncUtc }));

    if (activeId) {
      const [sl, fd, pm, np, gr, sk, tp, fo, vc] = await Promise.all([
        db.sleeps.where('childId').equals(activeId).toArray(),
        db.feeds.where('childId').equals(activeId).toArray(),
        db.pumpings.where('childId').equals(activeId).toArray(),
        db.nappies.where('childId').equals(activeId).toArray(),
        db.growths.where('childId').equals(activeId).toArray(),
        db.sicknesses.where('childId').equals(activeId).toArray(),
        db.temperatures.where('childId').equals(activeId).toArray(),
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
      setFoods(fo);
      setVaccines(vc);
    } else {
      setSleeps([]);
      setFeeds([]);
      setPumpings([]);
      setNappies([]);
      setGrowths([]);
      setSicknesses([]);
      setTemperatures([]);
      setFoods([]);
      setVaccines([]);
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('demo') === '1') {
          await seedDemoData(false);
        }
        await reloadAll();
      } catch {
        setToast({ message: 'Could not open local storage. Check browser privacy/storage settings.' });
      } finally {
        setReady(true);
      }
    })();
  }, [reloadAll]);

  useEffect(() => {
    const root = document.documentElement;
    const mq = typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    const apply = () => {
      const isDark = settings.theme === 'dark' || (settings.theme === 'system' && Boolean(mq?.matches));
      root.classList.toggle('dark', isDark);
      const themeColor = isDark ? '#11151E' : '#E6F2FA';
      const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', themeColor);
      if (Capacitor.isNativePlatform()) {
        void SystemBars.setStyle({
          style: isDark ? SystemBarsStyle.Dark : SystemBarsStyle.Light
        }).catch(() => {});
      }
    };
    apply();
    if (settings.theme === 'system' && mq) {
      mq.addEventListener('change', apply);
      return () => mq.removeEventListener('change', apply);
    }
    return undefined;
  }, [settings.theme]);

  useEffect(() => {
    if (!cloudAuth.signedIn) return;
    let cleanup: (() => void) | undefined;
    let cancelled = false;
    let reloadTimer: number | undefined;

    // Debounced so a burst of Realtime rows (e.g. partner reset) triggers one reload, not hundreds
    const scheduleReload = () => {
      if (reloadTimer) window.clearTimeout(reloadTimer);
      reloadTimer = window.setTimeout(() => void reloadAll(), 300);
    };

    const syncNow = async () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      await syncNativeRefreshedSession();
      const res = await flushSyncQueue(settings.householdId);
      setPendingSyncCount(res.remaining);
      const pulled = await pullFromSupabase(settings.householdId);
      if (res.mode === 'supabase') {
        if (!res.error) initialCloudPullSucceededRef.current = true;
        setCloudAuth((prev) => ({ ...prev, lastSyncUtc: new Date().toISOString() }));
      }
      if (pulled > 0 || res.flushed > 0) {
        scheduleReload();
      }
    };

    void syncNow().finally(() => {
      if (!cancelled) setInitialCloudPullDone(true);
    });
    void subscribeToHouseholdRealtime(settings.householdId, scheduleReload).then((fn) => {
      if (cancelled) fn();
      else cleanup = fn;
    });

    // Fallback poll: Realtime sockets are suspended when iOS/Android background the PWA,
    // so pull every 30s while visible to guarantee both phones converge.
    const poll = window.setInterval(() => {
      if (document.visibilityState === 'visible') void syncNow();
    }, 30000);

    const onOnline = () => void syncNow();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void syncNow();
    };
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      cleanup?.();
      window.clearInterval(poll);
      if (reloadTimer) window.clearTimeout(reloadTimer);
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [cloudAuth.signedIn, settings.householdId, reloadAll]);

  // Keep active Sleep / Nursing notification in sync with current timer state.
  // Wait for DB load AND initial native pending-action drain so cold launch never wipes widget/FCM timers.
  useEffect(() => {
    if (!ready || !nativeQueueReady) return;
    const activeSleep = sleeps.find((s) => !s.endUtc && !s.pausedAtUtc);
    const activeNursing = feeds.find((f) => !f.endUtc && f.mode === 'breast' && f.activeSide);

    if (activeSleep) {
      if (Capacitor.isNativePlatform()) {
        notifySleepStarted('', activeSleep.startUtc, activeSleep.id, activeSleep.pausedTotalSeconds ?? 0);
      }
    } else {
      void clearActiveTimerNotification('lc-active-sleep');
    }

    if (activeNursing?.activeSide) {
      if (Capacitor.isNativePlatform()) {
        notifyNursingStarted('', activeNursing.activeSide, activeNursing.startUtc, activeNursing.id, {
          leftSeconds: activeNursing.leftSeconds ?? 0,
          rightSeconds: activeNursing.rightSeconds ?? 0,
          activeSideStartedMs: activeNursing.activeSideStartedUtc
            ? Date.parse(activeNursing.activeSideStartedUtc)
            : Date.parse(activeNursing.startUtc)
        });
      }
    } else {
      void clearActiveTimerNotification('lc-active-feed');
    }

    // Keep Android Home Screen widget last-event summary fresh
    if (Capacitor.isNativePlatform()) {
      const lastEndedSleep = sleeps
        .filter((s) => Boolean(s.endUtc))
        .sort((a, b) => Date.parse(b.endUtc ?? b.startUtc) - Date.parse(a.endUtc ?? a.startUtc))[0];
      const lastFeed = feeds
        .filter((f) => Boolean(f.endUtc) || f.mode !== 'breast')
        .sort((a, b) => Date.parse(b.endUtc ?? b.startUtc) - Date.parse(a.endUtc ?? a.startUtc))[0];
      const lastSleepStr = lastEndedSleep ? formatLocalTime(lastEndedSleep.endUtc ?? lastEndedSleep.startUtc) : '';
      const lastFeedStr = lastFeed ? formatLocalTime(lastFeed.endUtc ?? lastFeed.startUtc) : '';
      const summary =
        lastSleepStr && lastFeedStr
          ? `Sleep ${lastSleepStr} · Feed ${lastFeedStr}`
          : lastSleepStr
            ? `Last sleep ${lastSleepStr}`
            : lastFeedStr
              ? `Last feed ${lastFeedStr}`
              : 'No active timer · Tap to track';
      updateNativeWidgetSummary(summary, lastSleepStr, lastFeedStr);
    }
  }, [ready, nativeQueueReady, sleeps, feeds]);

  const activeChild = childrenList.find((c) => c.id === settings.activeChildId) ?? childrenList[0] ?? null;

  const bumpSync = useCallback(async (table: string, id: string, op: 'upsert' | 'delete', payload?: unknown) => {
    markLocalWrite(table, id);
    if (!isCloudConfigured()) return;
    await queueSync(table, id, op, payload);
    if (cloudAuth.signedIn) {
      setPendingSyncCount((c) => c + 1);
      // Best-effort background push when online
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        void flushSyncQueue(settings.householdId).then((r) => setPendingSyncCount(r.remaining));
      }
    }
  }, [cloudAuth.signedIn, settings.householdId]);

  const updateSettings = useCallback(async (patch: Partial<AppSettings>) => {
    const current = mergeSettings(await db.settings.get('default'));
    const nextSettings: AppSettings = {
      ...current,
      ...patch,
      alertRules: { ...current.alertRules, ...(patch.alertRules ?? {}) },
      dismissedAlerts: patch.dismissedAlerts ?? current.dismissedAlerts,
      completedMilestones: patch.completedMilestones ?? current.completedMilestones,
      pushPrefs: patch.pushPrefs ?? current.pushPrefs,
      updatedAt: new Date().toISOString()
    };
    await db.settings.put(nextSettings);
    setSettings(nextSettings);
    if (patch.completedMilestones || patch.dismissedAlerts || patch.alertRules || patch.pushPrefs) {
      await bumpSync('settings', 'default', 'upsert', nextSettings);
    }
  }, [bumpSync]);

  const dismissAlert = useCallback(async (alertId: string) => {
    const current = mergeSettings(await db.settings.get('default'));
    const nextDismissed = { ...(current.dismissedAlerts ?? {}), [alertId]: new Date().toISOString() };
    await updateSettings({ dismissedAlerts: nextDismissed });
  }, [updateSettings]);

  const addChild = useCallback(async (child: Omit<ChildProfile, 'id' | 'householdId' | 'updatedAt'>) => {
    const now = new Date().toISOString();
    // Single-profile mode: use one deterministic ID so two phones never accumulate duplicate profiles
    const record: ChildProfile = { ...child, id: 'child-primary', householdId: settings.householdId, updatedAt: now };
    const existing = await db.children.toArray();
    for (const old of existing) {
      if (old.id !== record.id) {
        const orphanedSleeps = (await db.sleeps.where('childId').equals(old.id).toArray()).filter((s) => !s.endUtc);
        for (const sl of orphanedSleeps) {
          await db.sleeps.delete(sl.id);
          await bumpSync('sleeps', sl.id, 'delete');
        }
        const orphanedFeeds = (await db.feeds.where('childId').equals(old.id).toArray()).filter((f) => !f.endUtc);
        for (const fd of orphanedFeeds) {
          await db.feeds.delete(fd.id);
          await bumpSync('feeds', fd.id, 'delete');
        }
        await db.children.delete(old.id);
        await bumpSync('children', old.id, 'delete');
      }
    }
    await db.children.put(record);
    await bumpSync('children', record.id, 'upsert', record);
    await updateSettings({ activeChildId: record.id });
    await reloadAll();
    showToast(`Saved ${record.name}`);
  }, [settings.householdId, bumpSync, updateSettings, reloadAll, showToast]);

  const updateChild = useCallback(async (id: string, patch: Partial<Omit<ChildProfile, 'id' | 'householdId' | 'updatedAt'>>) => {
    const existing = childrenList.find((c) => c.id === id) ?? (await db.children.get(id));
    if (!existing) return;
    const updated: ChildProfile = { ...existing, ...patch, updatedAt: new Date().toISOString() };
    await db.children.put(updated);
    await bumpSync('children', id, 'upsert', updated);
    await reloadAll();
    showToast(`Updated ${updated.name}`);
  }, [childrenList, bumpSync, reloadAll, showToast]);

  const setTheme = useCallback(async (theme: ThemeMode) => {
    await updateSettings({ theme });
  }, [updateSettings]);

  // --- Sleep lifecycle ---
  const startSleep = useCallback(async (
    kind?: 'nap' | 'night',
    startUtc?: string,
    options?: { forcedId?: string; skipPartnerPush?: boolean }
  ) => {
    if (!activeChild || timerActionLockRef.current) return undefined;
    timerActionLockRef.current = true;
    let createdRecord: SleepLog | undefined;
    let closedNursingId: string | undefined;
    let closedNursingEndIso: string | undefined;
    try {
    const existing =
      (await db.sleeps.toArray()).find((s) => !s.endUtc && s.childId === activeChild.id) ??
      sleeps.find((s) => !s.endUtc && s.childId === activeChild.id);
    if (existing) return existing;
    const now = new Date().toISOString();
    const start = startUtc ?? now;

    // Mutually exclusive timers: if Nursing is currently running, save & close it first
    const activeNursing =
      (await db.feeds.toArray()).find((f) => !f.endUtc && f.mode === 'breast' && f.childId === activeChild.id) ??
      feeds.find((f) => !f.endUtc && f.mode === 'breast' && f.childId === activeChild.id);
    if (activeNursing) {
      const endMs = Math.max(Date.parse(activeNursing.startUtc), Date.parse(start));
      const endIso = new Date(endMs).toISOString();
      const finalLeft = getNursingSideSeconds(activeNursing, 'L', endMs);
      const finalRight = getNursingSideSeconds(activeNursing, 'R', endMs);
      const sideSummary: BreastSide = finalLeft > 0 && finalRight > 0 ? 'both' : finalRight > finalLeft ? 'R' : 'L';
      const closedFeed: FeedLog = {
        ...activeNursing,
        leftSeconds: finalLeft,
        rightSeconds: finalRight,
        activeSide: null,
        activeSideStartedUtc: undefined,
        side: sideSummary,
        endUtc: endIso,
        updatedAt: now
      };
      await db.feeds.put(closedFeed);
      setFeeds((prev) => prev.map((f) => (f.id === activeNursing.id ? closedFeed : f)));
      await bumpSync('feeds', activeNursing.id, 'upsert', closedFeed);
      await clearActiveTimerNotification('lc-active-feed');
      closedNursingId = activeNursing.id;
      closedNursingEndIso = endIso;
    }

    const record: SleepLog = {
      id: options?.forcedId || uid('sl'),
      childId: activeChild.id,
      startUtc: start,
      kind: kind ?? inferSleepKindByTime(start),
      pausedTotalSeconds: 0,
      updatedAt: now
    };
    await db.sleeps.put(record);
    setSleeps((prev) => [...prev, record]);
    await bumpSync('sleeps', record.id, 'upsert', record);
    void cancelPushReminder(`nap-${activeChild.id}`, settings.householdId);
    if (activeNursing) {
      showToast('Nursing saved · Sleep started');
    }
    if (!Capacitor.isNativePlatform()) {
      notifySleepStarted('', record.startUtc, record.id, 0);
    }
    createdRecord = record;
    } finally {
      timerActionLockRef.current = false;
    }
    if (createdRecord && cloudAuth.signedIn && !options?.skipPartnerPush) {
      if (closedNursingId && closedNursingEndIso) {
        await sendPartnerTimerPush({
          householdId: settings.householdId,
          id: `feed-end-switch-${closedNursingId}`,
          title: 'Nursing ended',
          body: `Ended at ${formatLocalTime(closedNursingEndIso)}`,
          recordId: closedNursingId,
          silent: true
        });
      }
      const started = formatLocalTime(createdRecord.startUtc);
      await sendPartnerTimerPush({
        householdId: settings.householdId,
        id: `sleep-start-${createdRecord.id}`,
        title: `Sleeping · since ${started}`,
        body: 'Tap to open timer',
        startMs: Date.parse(createdRecord.startUtc),
        recordId: createdRecord.id
      });
    }
    return createdRecord;
  }, [activeChild, sleeps, feeds, bumpSync, cloudAuth.signedIn, settings.householdId, showToast]);

  const pauseSleep = useCallback(async (id: string) => {
    const existing = sleeps.find((s) => s.id === id) ?? (await db.sleeps.get(id));
    if (!existing || existing.pausedAtUtc || existing.endUtc) return;
    const now = new Date().toISOString();
    const updated: SleepLog = { ...existing, pausedAtUtc: now, updatedAt: now };
    await db.sleeps.put(updated);
    setSleeps((prev) => prev.map((s) => (s.id === id ? updated : s)));
    await bumpSync('sleeps', id, 'upsert', updated);
    if (cloudAuth.signedIn) {
      await sendPartnerTimerPush({
        householdId: settings.householdId,
        id: `sleep-end-pause-${id}-${Date.now()}`,
        title: 'Sleep paused',
        body: `Paused at ${formatLocalTime(now)}`,
        recordId: id,
        silent: true
      });
    }
  }, [sleeps, bumpSync, cloudAuth.signedIn, settings.householdId]);

  const resumeSleep = useCallback(async (id: string, atUtc?: string) => {
    const existing = (await db.sleeps.get(id)) ?? sleeps.find((s) => s.id === id);
    if (!existing || !existing.pausedAtUtc || existing.endUtc) return;
    const parsedAt = atUtc ? Date.parse(atUtc) : NaN;
    const nowMs = Number.isFinite(parsedAt) ? parsedAt : Date.now();
    const pausedDelta = Math.max(0, Math.floor((nowMs - Date.parse(existing.pausedAtUtc)) / 1000));
    const updated: SleepLog = {
      ...existing,
      pausedAtUtc: undefined,
      pausedTotalSeconds: (existing.pausedTotalSeconds ?? 0) + pausedDelta,
      updatedAt: new Date(nowMs).toISOString()
    };
    await db.sleeps.put(updated);
    setSleeps((prev) => prev.map((s) => (s.id === id ? updated : s)));
    await bumpSync('sleeps', id, 'upsert', updated);
    if (cloudAuth.signedIn) {
      const effectiveStartMs = Date.parse(updated.startUtc) + (updated.pausedTotalSeconds ?? 0) * 1000;
      await sendPartnerTimerPush({
        householdId: settings.householdId,
        id: `sleep-start-resume-${id}-${nowMs}`,
        title: `Sleeping · since ${formatLocalTime(updated.startUtc)}`,
        body: 'Tap to open timer',
        startMs: Number.isFinite(effectiveStartMs) ? effectiveStartMs : Date.parse(updated.startUtc),
        recordId: id
      });
    }
  }, [sleeps, bumpSync, cloudAuth.signedIn, settings.householdId]);

  const discardSleep = useCallback(async (id: string) => {
    const existing = sleeps.find((s) => s.id === id) ?? (await db.sleeps.get(id));
    void clearActiveTimerNotification('lc-active-sleep');
    setSleeps((prev) => prev.filter((s) => s.id !== id));
    await db.sleeps.delete(id);
    await bumpSync('sleeps', id, 'delete');
    if (activeChild) void cancelPushReminder(`nap-${activeChild.id}`, settings.householdId);
    if (cloudAuth.signedIn && existing && !existing.endUtc) {
      await sendPartnerTimerPush({
        householdId: settings.householdId,
        id: `sleep-end-reset-${id}`,
        title: 'Sleep reset',
        body: 'Sleep timer cleared',
        recordId: id,
        silent: true
      });
    }
    showToast('Sleep timer reset', existing ? async () => {
      if (!existing.endUtc) {
        const conflict = (await db.sleeps.toArray()).find((s) => !s.endUtc && s.id !== id && s.childId === existing.childId);
        if (conflict) {
          showToast('Another sleep timer is already running');
          return;
        }
      }
      await db.sleeps.put(existing);
      setSleeps((prev) => (prev.some((s) => s.id === id) ? prev : [...prev, existing]));
      await bumpSync('sleeps', id, 'upsert', existing);
    } : undefined);
  }, [activeChild, sleeps, bumpSync, showToast, cloudAuth.signedIn, settings.householdId]);

  const saveSleep = useCallback(async (
    id: string,
    patch?: Partial<Pick<SleepLog, 'startUtc' | 'endUtc' | 'kind' | 'notes'>>,
    options?: { skipPartnerPush?: boolean }
  ) => {
    const existing = (await db.sleeps.get(id)) ?? sleeps.find((s) => s.id === id);
    if (!existing) return;
    const now = new Date().toISOString();
    const finalEnd = patch?.endUtc ?? existing.pausedAtUtc ?? now;
    const pausedTotalSeconds = existing.pausedTotalSeconds ?? 0;
    const updated: SleepLog = {
      ...existing,
      ...patch,
      endUtc: finalEnd,
      pausedAtUtc: undefined,
      pausedTotalSeconds,
      updatedAt: now
    };
    // Stop active timer UI, notification, and widget immediately before DB/sync I/O
    void clearActiveTimerNotification('lc-active-sleep');
    setSleeps((prev) => (prev.some((s) => s.id === id) ? prev.map((s) => (s.id === id ? updated : s)) : [...prev, updated]));
    await db.sleeps.put(updated);
    const nextSleeps = sleeps.some((s) => s.id === id)
      ? sleeps.map((s) => (s.id === id ? updated : s))
      : [...sleeps, updated];
    await bumpSync('sleeps', id, 'upsert', updated);
    if (cloudAuth.signedIn && !existing.endUtc && !options?.skipPartnerPush) {
      const totalMins = Math.max(
        1,
        Math.round((Date.parse(finalEnd) - Date.parse(updated.startUtc)) / 60000 - (updated.pausedTotalSeconds || 0) / 60)
      );
      const durLabel = formatDurationMinutes(totalMins);
      await sendPartnerTimerPush({
        householdId: settings.householdId,
        id: `sleep-end-${id}`,
        title: `Sleep ended (${durLabel})`,
        body: `Ended at ${formatLocalTime(finalEnd)}`,
        recordId: id
      });
    }
    if (activeChild) {
      const age = getChildAgeInfo(activeChild);
      const pred = predictSchedule({ ageMonths: age.correctedMonths, sleeps: nextSleeps, feeds });
      if (pred.nextNapUtc) {
        const remindAtMs = Date.parse(pred.nextNapUtc) - 15 * 60000;
        if (remindAtMs > Date.now() + 60000) {
          const napTime = formatLocalTime(pred.nextNapUtc);
          void schedulePushReminder({
            id: `nap-${activeChild.id}`,
            householdId: settings.householdId,
            category: 'nextNap',
            urgent: false,
            dueAtUtc: new Date(remindAtMs).toISOString(),
            title: `Next nap at ${napTime} (in 15m)`,
            body: `Predicted sleep window at ${napTime}`
          });
        }
      }
    }
    showToast('Sleep saved', async () => {
      if (!existing.endUtc) {
        const conflict = (await db.sleeps.toArray()).find((s) => !s.endUtc && s.id !== id && s.childId === existing.childId);
        if (conflict) {
          showToast('Another sleep timer is already running');
          return;
        }
      }
      await db.sleeps.put(existing);
      setSleeps((prev) => prev.map((s) => (s.id === id ? existing : s)));
      await bumpSync('sleeps', id, 'upsert', existing);
    });
  }, [activeChild, sleeps, feeds, settings.householdId, cloudAuth.signedIn, bumpSync, showToast]);

  const logManualSleep = useCallback(async (kind: 'nap' | 'night', startUtc: string, endUtc: string, notes?: string) => {
    if (!activeChild) return;
    const now = new Date().toISOString();
    const safeEnd = Date.parse(endUtc) >= Date.parse(startUtc) ? endUtc : startUtc;
    const record: SleepLog = {
      id: uid('sl'),
      childId: activeChild.id,
      kind,
      startUtc,
      endUtc: safeEnd,
      pausedTotalSeconds: 0,
      notes,
      updatedAt: now
    };
    setSleeps((prev) => [...prev, record]);
    await db.sleeps.put(record);
    await bumpSync('sleeps', record.id, 'upsert', record);
    showToast('Sleep saved', async () => {
      await db.sleeps.delete(record.id);
      setSleeps((prev) => prev.filter((s) => s.id !== record.id));
      await bumpSync('sleeps', record.id, 'delete');
    });
  }, [activeChild, bumpSync, showToast]);

  const stopSleep = useCallback(async (id: string) => {
    await saveSleep(id);
  }, [saveSleep]);

  const updateSleep = useCallback(async (id: string, patch: Partial<Pick<SleepLog, 'kind' | 'startUtc' | 'endUtc' | 'notes' | 'pausedTotalSeconds'>>) => {
    const existing = sleeps.find((s) => s.id === id) ?? (await db.sleeps.get(id));
    if (!existing) return;
    const resetPaused =
      (patch.startUtc !== undefined || patch.endUtc !== undefined) && patch.pausedTotalSeconds === undefined
        ? { pausedTotalSeconds: 0 }
        : {};
    const updated: SleepLog = { ...existing, ...resetPaused, ...patch, updatedAt: new Date().toISOString() };
    await db.sleeps.put(updated);
    setSleeps((prev) => prev.map((s) => (s.id === id ? updated : s)));
    await bumpSync('sleeps', id, 'upsert', updated);
    showToast('Sleep updated');
  }, [sleeps, bumpSync, showToast]);

  const deleteSleep = useCallback(async (id: string) => {
    const existing = sleeps.find((s) => s.id === id) ?? (await db.sleeps.get(id));
    if (!existing) return;
    await db.sleeps.delete(id);
    setSleeps((prev) => prev.filter((s) => s.id !== id));
    await bumpSync('sleeps', id, 'delete');
    void cancelPushReminder(`nap-${existing.childId}`, settings.householdId);
    if (cloudAuth.signedIn && !existing.endUtc) {
      await sendPartnerTimerPush({
        householdId: settings.householdId,
        id: `sleep-end-del-${id}`,
        title: 'Sleep deleted',
        body: 'Sleep timer cleared',
        recordId: id,
        silent: true
      });
    }
    showToast('Sleep deleted', async () => {
      await db.sleeps.put(existing);
      setSleeps((prev) => [...prev, existing]);
      await bumpSync('sleeps', id, 'upsert', existing);
    });
  }, [sleeps, bumpSync, showToast, cloudAuth.signedIn, settings.householdId]);

  // --- Feeding lifecycle (Dual L/R Nursing + Bottle) ---
  const toggleNursingSide = useCallback(async (
    side: 'L' | 'R',
    atUtc?: string,
    options?: { forcedId?: string; skipPartnerPush?: boolean }
  ) => {
    if (!activeChild || timerActionLockRef.current) return undefined;
    timerActionLockRef.current = true;
    let createdFeed: FeedLog | undefined;
    let updatedFeed: FeedLog | undefined;
    let updatedFeedPaused = false;
    let updatedFeedNowMs = Date.now();
    let closedSleepId: string | undefined;
    let closedSleepEndIso: string | undefined;
    try {
    const now = atUtc ?? new Date().toISOString();
    const nowMs = Date.parse(now);
    const active =
      (await db.feeds.toArray()).find((f) => !f.endUtc && f.mode === 'breast' && f.childId === activeChild.id) ??
      feeds.find((f) => !f.endUtc && f.mode === 'breast' && f.childId === activeChild.id);

    if (!active) {
      // Mutually exclusive timers: if Sleep is currently running, save & close it first
      const activeSleep =
        (await db.sleeps.toArray()).find((s) => !s.endUtc && s.childId === activeChild.id) ??
        sleeps.find((s) => !s.endUtc && s.childId === activeChild.id);
      if (activeSleep) {
        const endIso = Date.parse(now) >= Date.parse(activeSleep.startUtc) ? now : activeSleep.startUtc;
        let pausedTotalSeconds = activeSleep.pausedTotalSeconds ?? 0;
        if (activeSleep.pausedAtUtc) {
          pausedTotalSeconds += Math.max(0, Math.floor((Date.parse(endIso) - Date.parse(activeSleep.pausedAtUtc)) / 1000));
        }
        const closedSleep: SleepLog = {
          ...activeSleep,
          endUtc: endIso,
          pausedAtUtc: undefined,
          pausedTotalSeconds,
          updatedAt: now
        };
        await db.sleeps.put(closedSleep);
        setSleeps((prev) => prev.map((s) => (s.id === activeSleep.id ? closedSleep : s)));
        await bumpSync('sleeps', activeSleep.id, 'upsert', closedSleep);
        await clearActiveTimerNotification('lc-active-sleep');
        closedSleepId = activeSleep.id;
        closedSleepEndIso = endIso;
      }

      const record: FeedLog = {
        id: options?.forcedId || uid('fd'),
        childId: activeChild.id,
        startUtc: now,
        mode: 'breast',
        side,
        leftSeconds: 0,
        rightSeconds: 0,
        activeSide: side,
        activeSideStartedUtc: now,
        lastSide: side,
        updatedAt: now
      };
      await db.feeds.put(record);
      setFeeds((prev) => [...prev, record]);
      await bumpSync('feeds', record.id, 'upsert', record);
      if (activeSleep) {
        showToast('Sleep saved · Nursing started');
      }
      if (!Capacitor.isNativePlatform()) {
        notifyNursingStarted('', side, record.startUtc, record.id);
      }
      createdFeed = record;
    } else {
      const nextLeft = getNursingSideSeconds(active, 'L', nowMs);
      const nextRight = getNursingSideSeconds(active, 'R', nowMs);

      // Tapping the currently active side pauses it; tapping the other side switches straight to it
      const isPausing = active.activeSide === side;
      const updated: FeedLog = {
        ...active,
        leftSeconds: nextLeft,
        rightSeconds: nextRight,
        activeSide: isPausing ? null : side,
        activeSideStartedUtc: isPausing ? undefined : now,
        lastSide: side,
        side: nextLeft > 0 && nextRight > 0 ? 'both' : side,
        updatedAt: now
      };
      await db.feeds.put(updated);
      setFeeds((prev) => prev.map((f) => (f.id === active.id ? updated : f)));
      await bumpSync('feeds', active.id, 'upsert', updated);
      if (!Capacitor.isNativePlatform()) {
        if (isPausing) {
          void clearActiveTimerNotification('lc-active-feed');
        } else {
          notifyNursingStarted('', side, updated.startUtc, updated.id);
        }
      }
      updatedFeed = updated;
      updatedFeedPaused = isPausing;
      updatedFeedNowMs = nowMs;
    }
    } finally {
      timerActionLockRef.current = false;
    }
    if (updatedFeed) {
      if (cloudAuth.signedIn && !options?.skipPartnerPush) {
        if (updatedFeedPaused) {
          await sendPartnerTimerPush({
            householdId: settings.householdId,
            id: `feed-end-pause-${updatedFeed.id}-${updatedFeedNowMs}`,
            title: 'Nursing paused',
            body: `Paused at ${formatLocalTime(updatedFeed.updatedAt)}`,
            recordId: updatedFeed.id,
            silent: true
          });
        } else if (updatedFeed.activeSide) {
          const totalElapsedMs = ((updatedFeed.leftSeconds ?? 0) + (updatedFeed.rightSeconds ?? 0)) * 1000;
          const effectiveStartMs = updatedFeedNowMs - totalElapsedMs;
          await sendPartnerTimerPush({
            householdId: settings.householdId,
            id: `feed-start-side-${updatedFeed.id}-${updatedFeedNowMs}`,
            title: `Nursing (${updatedFeed.activeSide}) · since ${formatLocalTime(updatedFeed.startUtc)}`,
            body: 'Tap to open timer',
            startMs: Number.isFinite(effectiveStartMs) ? effectiveStartMs : Date.parse(updatedFeed.startUtc),
            recordId: updatedFeed.id,
            leftSeconds: updatedFeed.leftSeconds ?? 0,
            rightSeconds: updatedFeed.rightSeconds ?? 0,
            activeSideStartedMs: updatedFeedNowMs
          });
        }
      }
      return updatedFeed;
    }
    if (createdFeed && cloudAuth.signedIn && !options?.skipPartnerPush) {
      if (closedSleepId && closedSleepEndIso) {
        await sendPartnerTimerPush({
          householdId: settings.householdId,
          id: `sleep-end-switch-${closedSleepId}`,
          title: 'Sleep ended',
          body: `Ended at ${formatLocalTime(closedSleepEndIso)}`,
          recordId: closedSleepId,
          silent: true
        });
      }
      const started = formatLocalTime(createdFeed.startUtc);
      await sendPartnerTimerPush({
        householdId: settings.householdId,
        id: `feed-start-${createdFeed.id}`,
        title: `Nursing (${side}) · since ${started}`,
        body: 'Tap to open timer',
        startMs: Date.parse(createdFeed.startUtc),
        recordId: createdFeed.id
      });
    }
    return createdFeed;
  }, [activeChild, sleeps, feeds, settings.householdId, cloudAuth.signedIn, bumpSync, showToast]);

  const saveNursingFeed = useCallback(async (
    id: string,
    patch?: Partial<Pick<FeedLog, 'startUtc' | 'endUtc' | 'notes'>>,
    options?: { skipPartnerPush?: boolean }
  ) => {
    const existing = (await db.feeds.get(id)) ?? feeds.find((f) => f.id === id);
    if (!existing) return;
    const now = new Date().toISOString();
    const finalEnd = patch?.endUtc ?? now;
    const endMs = Date.parse(finalEnd);
    const finalLeft = getNursingSideSeconds(existing, 'L', Number.isFinite(endMs) ? endMs : Date.parse(now));
    const finalRight = getNursingSideSeconds(existing, 'R', Number.isFinite(endMs) ? endMs : Date.parse(now));
    const sideSummary: BreastSide = finalLeft > 0 && finalRight > 0 ? 'both' : finalRight > finalLeft ? 'R' : 'L';
    const updated: FeedLog = {
      ...existing,
      ...patch,
      leftSeconds: finalLeft,
      rightSeconds: finalRight,
      activeSide: null,
      activeSideStartedUtc: undefined,
      side: sideSummary,
      endUtc: finalEnd,
      updatedAt: now
    };
    void clearActiveTimerNotification('lc-active-feed');
    setFeeds((prev) => (prev.some((f) => f.id === id) ? prev.map((f) => (f.id === id ? updated : f)) : [...prev, updated]));
    await db.feeds.put(updated);
    await bumpSync('feeds', id, 'upsert', updated);
    if (cloudAuth.signedIn && !existing.endUtc && !options?.skipPartnerPush) {
      const totalMins = Math.max(1, Math.round((finalLeft + finalRight) / 60));
      const durLabel = formatDurationMinutes(totalMins);
      await sendPartnerTimerPush({
        householdId: settings.householdId,
        id: `feed-end-${id}`,
        title: `Nursing ended (${durLabel})`,
        body: `Ended at ${formatLocalTime(updated.endUtc ?? now)}`,
        recordId: id
      });
    }
    showToast('Nursing saved', async () => {
      if (!existing.endUtc) {
        const conflict = (await db.feeds.toArray()).find(
          (f) => !f.endUtc && f.mode === 'breast' && f.id !== id && f.childId === existing.childId
        );
        if (conflict) {
          showToast('Another nursing timer is already running');
          return;
        }
      }
      await db.feeds.put(existing);
      setFeeds((prev) => prev.map((f) => (f.id === id ? existing : f)));
      await bumpSync('feeds', id, 'upsert', existing);
    });
  }, [feeds, settings.householdId, cloudAuth.signedIn, bumpSync, showToast]);

  const discardFeed = useCallback(async (id: string) => {
    const existing = feeds.find((f) => f.id === id) ?? (await db.feeds.get(id));
    void clearActiveTimerNotification('lc-active-feed');
    setFeeds((prev) => prev.filter((f) => f.id !== id));
    await db.feeds.delete(id);
    await bumpSync('feeds', id, 'delete');
    if (cloudAuth.signedIn && existing && !existing.endUtc && existing.mode === 'breast') {
      await sendPartnerTimerPush({
        householdId: settings.householdId,
        id: `feed-end-reset-${id}`,
        title: 'Nursing reset',
        body: 'Nursing timer cleared',
        recordId: id,
        silent: true
      });
    }
    showToast('Feeding timer reset', existing ? async () => {
      if (!existing.endUtc) {
        const conflict = (await db.feeds.toArray()).find(
          (f) => !f.endUtc && f.mode === 'breast' && f.id !== id && f.childId === existing.childId
        );
        if (conflict) {
          showToast('Another nursing timer is already running');
          return;
        }
      }
      await db.feeds.put(existing);
      setFeeds((prev) => (prev.some((f) => f.id === id) ? prev : [...prev, existing]));
      await bumpSync('feeds', id, 'upsert', existing);
    } : undefined);
  }, [feeds, bumpSync, showToast, cloudAuth.signedIn, settings.householdId]);

  // Keep native Android background widget sync configuration up to date whenever signed in
  useEffect(() => {
    if (!cloudAuth.signedIn || !Capacitor.isNativePlatform() || !activeChild?.id) return;
    const cfg = getSupabaseConfigForNative();
    if (!cfg) return;
    configureNativeWidgetSync({
      ...cfg,
      householdId: settings.householdId,
      activeChildId: activeChild.id,
      fcmEndpoint: getStoredFcmEndpoint()
    });
  }, [cloudAuth.signedIn, settings.householdId, activeChild?.id]);

  // Keep push subscriptions in sync with Supabase on both Android (FCM) and iOS/Web PWA (when permission granted)
  useEffect(() => {
    if (!cloudAuth.signedIn) return;
    let optedOut = false;
    try {
      optedOut = localStorage.getItem('lc_push_opt_out') === '1';
    } catch {
      // Ignore storage access errors
    }
    if (optedOut) return;
    let cancelled = false;
    void (async () => {
      const params = {
        householdId: settings.householdId,
        prefs: settings.pushPrefs ?? DEFAULT_PUSH_PREFS,
        quietStart: settings.alertRules.quietHoursStart || DEFAULT_SETTINGS.alertRules.quietHoursStart,
        quietEnd: settings.alertRules.quietHoursEnd || DEFAULT_SETTINGS.alertRules.quietHoursEnd
      };
      if (Capacitor.isNativePlatform()) {
        const status = await getPushStatus();
        if (cancelled) return;
        if (!status.subscribed) {
          await subscribeToWebPush(params);
        } else {
          await syncNativeFcmTokenIfChanged(params);
        }
        const cfg = getSupabaseConfigForNative();
        if (!cancelled && cfg && activeChild?.id) {
          configureNativeWidgetSync({
            ...cfg,
            householdId: settings.householdId,
            activeChildId: activeChild.id,
            fcmEndpoint: getStoredFcmEndpoint()
          });
        }
      } else {
        // On iOS/Web PWA: if Notification permission was already granted (e.g. via Home banner),
        // automatically ensure a Web Push subscription exists in Supabase so partner notifications arrive.
        await syncWebPushSubscriptionIfGranted(params);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    cloudAuth.signedIn,
    settings.householdId,
    settings.pushPrefs,
    settings.alertRules.quietHoursStart,
    settings.alertRules.quietHoursEnd,
    activeChild?.id
  ]);

  // One-time prompt on native Android to allow Unrestricted battery (keeps silent widget sync & FCM instant)
  useEffect(() => {
    if (!ready || !Capacitor.isNativePlatform()) return;
    const KEY = 'lc_battery_opt_prompted_v1';
    try {
      if (localStorage.getItem(KEY)) return;
    } catch {
      return;
    }
    const timer = window.setTimeout(() => {
      void (async () => {
        const ignoring = await isIgnoringBatteryOptimizations();
        try {
          localStorage.setItem(KEY, '1');
        } catch {
          // Ignore
        }
        if (!ignoring) {
          await requestIgnoreBatteryOptimizations();
        }
      })();
    }, 1400);
    return () => window.clearTimeout(timer);
  }, [ready]);

  // Handle Android lock-screen notification action buttons & Home Screen widget taps.
  // Keep handler in a ref so we subscribe ONCE after ready, and read latest DB state sequentially
  // so multi-tap queued actions (e.g. start_sleep then stop_sleep while closed) replay accurately.
  const nativeActionHandlerRef = useRef<(ev: NativeTimerActionEvent) => Promise<void>>(async () => {});
  nativeActionHandlerRef.current = async ({ action, timestampMs, recordId, cloudSynced }: NativeTimerActionEvent) => {
    const tsIso = timestampMs && Number.isFinite(timestampMs) ? new Date(timestampMs).toISOString() : undefined;
    const allSleeps = await db.sleeps.toArray();
    const allFeeds = await db.feeds.toArray();
    const activeSleep = allSleeps.find((s) => !s.endUtc);
    const activeNursing = allFeeds.find((f) => !f.endUtc && f.mode === 'breast');
    const syncedAndPulled = Boolean(cloudSynced && initialCloudPullSucceededRef.current);

    if (action === 'start_sleep') {
      if (recordId && allSleeps.some((s) => s.id === recordId)) return;
      if (cloudSynced && recordId && cloudAuth.signedIn) {
        const fetched = await pullRecordById(settings.householdId, 'sleeps', recordId);
        if (fetched === 'applied') {
          await reloadAll();
          return;
        }
        if (fetched === 'deleted') return;
      }
      if (!activeSleep) {
        await startSleep(undefined, tsIso, { forcedId: recordId, skipPartnerPush: Boolean(cloudSynced) });
      } else if (activeSleep.pausedAtUtc) {
        await resumeSleep(activeSleep.id, tsIso);
      }
    } else if (action === 'stop_sleep') {
      const targetSleep = (recordId ? allSleeps.find((s) => s.id === recordId) : undefined) ?? activeSleep;
      if (targetSleep && !targetSleep.endUtc) {
        await saveSleep(targetSleep.id, tsIso ? { endUtc: tsIso } : undefined, { skipPartnerPush: Boolean(cloudSynced) });
      }
    } else if (action === 'start_feed') {
      if (recordId && allFeeds.some((f) => f.id === recordId)) return;
      if (cloudSynced && recordId && cloudAuth.signedIn) {
        const fetched = await pullRecordById(settings.householdId, 'feeds', recordId);
        if (fetched === 'applied') {
          await reloadAll();
          return;
        }
        if (fetched === 'deleted') return;
      }
      if (!activeNursing) {
        await toggleNursingSide('L', tsIso, { forcedId: recordId, skipPartnerPush: Boolean(cloudSynced) });
      } else if (!activeNursing.activeSide) {
        await toggleNursingSide(activeNursing.lastSide ?? 'L', tsIso, { skipPartnerPush: Boolean(cloudSynced) });
      }
    } else if (action === 'stop_feed') {
      const targetFeed = (recordId ? allFeeds.find((f) => f.id === recordId) : undefined) ?? activeNursing;
      if (targetFeed && !targetFeed.endUtc) {
        await saveNursingFeed(targetFeed.id, tsIso ? { endUtc: tsIso } : undefined, { skipPartnerPush: Boolean(cloudSynced) });
      }
    } else if (action === 'switch_feed') {
      if (syncedAndPulled && recordId && allFeeds.some((f) => f.id === recordId)) return;
      if (activeNursing) {
        const nextSide = activeNursing.activeSide === 'L' ? 'R' : 'L';
        await toggleNursingSide(nextSide, tsIso);
      }
    }
  };

  useEffect(() => {
    if (!ready) return;
    if (cloudAuth.signedIn && !initialCloudPullDone) return;
    return subscribeNativeTimerActions(
      (ev) => nativeActionHandlerRef.current(ev),
      () => setNativeQueueReady(true)
    );
  }, [ready, cloudAuth.signedIn, initialCloudPullDone]);

  const logBottleFeed = useCallback(async (mode: 'formula' | 'expressed', amountMl: number, startUtc?: string, notes?: string) => {
    if (!activeChild) return;
    const now = new Date().toISOString();
    const ts = startUtc ?? now;
    const record: FeedLog = {
      id: uid('fd'),
      childId: activeChild.id,
      startUtc: ts,
      endUtc: ts,
      mode,
      amountMl,
      notes,
      updatedAt: now
    };
    await db.feeds.put(record);
    setFeeds((prev) => [...prev, record]);
    await bumpSync('feeds', record.id, 'upsert', record);
    showToast(`Saved ${amountMl} mL ${mode}`, async () => {
      await db.feeds.delete(record.id);
      setFeeds((prev) => prev.filter((f) => f.id !== record.id));
      await bumpSync('feeds', record.id, 'delete');
    });
  }, [activeChild, bumpSync, showToast]);

  const updateFeed = useCallback(async (id: string, patch: Partial<Pick<FeedLog, 'mode' | 'startUtc' | 'endUtc' | 'amountMl' | 'side' | 'leftSeconds' | 'rightSeconds' | 'notes'>>) => {
    const existing = feeds.find((f) => f.id === id) ?? (await db.feeds.get(id));
    if (!existing) return;
    const updated: FeedLog = { ...existing, ...patch, updatedAt: new Date().toISOString() };
    await db.feeds.put(updated);
    setFeeds((prev) => prev.map((f) => (f.id === id ? updated : f)));
    await bumpSync('feeds', id, 'upsert', updated);
    showToast('Feed updated');
  }, [feeds, bumpSync, showToast]);

  const deleteFeed = useCallback(async (id: string) => {
    const existing = feeds.find((f) => f.id === id) ?? (await db.feeds.get(id));
    if (!existing) return;
    await db.feeds.delete(id);
    setFeeds((prev) => prev.filter((f) => f.id !== id));
    await bumpSync('feeds', id, 'delete');
    if (cloudAuth.signedIn && !existing.endUtc && existing.mode === 'breast') {
      await sendPartnerTimerPush({
        householdId: settings.householdId,
        id: `feed-end-del-${id}`,
        title: 'Nursing deleted',
        body: 'Nursing timer cleared',
        recordId: id,
        silent: true
      });
    }
    showToast('Feed deleted', async () => {
      await db.feeds.put(existing);
      setFeeds((prev) => [...prev, existing]);
      await bumpSync('feeds', id, 'upsert', existing);
    });
  }, [feeds, bumpSync, showToast, cloudAuth.signedIn, settings.householdId]);

  // --- Nappy / Potty ---
  const addNappy = useCallback(async (nappy: Omit<NappyLog, 'id' | 'childId' | 'timestampUtc' | 'updatedAt'>, timestampUtc?: string) => {
    if (!activeChild) return;
    const now = new Date().toISOString();
    const record: NappyLog = { ...nappy, id: uid('np'), childId: activeChild.id, timestampUtc: timestampUtc ?? now, updatedAt: now };
    await db.nappies.put(record);
    setNappies((prev) => [...prev, record]);
    await bumpSync('nappies', record.id, 'upsert', record);
    showToast(nappy.mode === 'potty' ? 'Potty logged' : 'Nappy logged', async () => {
      await db.nappies.delete(record.id);
      setNappies((prev) => prev.filter((n) => n.id !== record.id));
      await bumpSync('nappies', record.id, 'delete');
    });
  }, [activeChild, bumpSync, showToast]);

  const updateNappy = useCallback(async (id: string, patch: Partial<Omit<NappyLog, 'id' | 'childId'>>) => {
    const existing = nappies.find((n) => n.id === id) ?? (await db.nappies.get(id));
    if (!existing) return;
    const updated: NappyLog = { ...existing, ...patch, updatedAt: new Date().toISOString() };
    await db.nappies.put(updated);
    setNappies((prev) => prev.map((n) => (n.id === id ? updated : n)));
    await bumpSync('nappies', id, 'upsert', updated);
    showToast('Nappy updated');
  }, [nappies, bumpSync, showToast]);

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
    if (!activeChild) return undefined;
    const now = new Date().toISOString();
    const record: SicknessEpisode = { id: uid('ep'), childId: activeChild.id, title, startedAtUtc: now, notes, updatedAt: now };
    await db.sicknesses.put(record);
    setSicknesses((prev) => [...prev, record]);
    await bumpSync('sicknesses', record.id, 'upsert', record);
    showToast('Sickness episode added');
    return record;
  }, [activeChild, bumpSync, showToast]);

  const resolveSicknessEpisode = useCallback(async (id: string, resolved: boolean) => {
    const existing = sicknesses.find((s) => s.id === id) ?? (await db.sicknesses.get(id));
    if (!existing) return;
    const now = new Date().toISOString();
    const updated: SicknessEpisode = { ...existing, resolvedAtUtc: resolved ? now : undefined, updatedAt: now };
    await db.sicknesses.put(updated);
    setSicknesses((prev) => prev.map((s) => (s.id === id ? updated : s)));
    await bumpSync('sicknesses', id, 'upsert', updated);
    showToast(resolved ? 'Episode marked resolved' : 'Episode reopened');
  }, [sicknesses, bumpSync, showToast]);

  const deleteSicknessEpisode = useCallback(async (id: string) => {
    const childTemps = await db.temperatures.where('episodeId').equals(id).toArray();
    const childPhotos = await db.photos.where('episodeId').equals(id).toArray();
    await db.transaction('rw', [db.sicknesses, db.temperatures, db.photos], async () => {
      await db.sicknesses.delete(id);
      await db.temperatures.where('episodeId').equals(id).delete();
      await db.photos.where('episodeId').equals(id).delete();
    });
    setSicknesses((prev) => prev.filter((s) => s.id !== id));
    setTemperatures((prev) => prev.filter((t) => t.episodeId !== id));
    for (const t of childTemps) await bumpSync('temperatures', t.id, 'delete');
    for (const p of childPhotos) await bumpSync('photos', p.id, 'delete');
    await bumpSync('sicknesses', id, 'delete');
    showToast('Episode deleted');
  }, [bumpSync, showToast]);

  const addSicknessPhoto = useCallback(async (episodeId: string, caption: string, blob: Blob) => {
    if (!activeChild) return;
    const now = new Date().toISOString();
    const id = uid('ph');
    const storagePath = `${settings.householdId}/${activeChild.id}/${episodeId}/${id}.jpg`;
    let dataUrl: string | undefined;
    if (blob.size <= 350_000) {
      try {
        dataUrl = await blobToDataUrl(blob);
      } catch {
        dataUrl = undefined;
      }
    }
    const record: SicknessPhoto = { id, childId: activeChild.id, episodeId, timestampUtc: now, caption, blob, dataUrl, storagePath, updatedAt: now };
    await db.photos.put(record);
    await bumpSync('photos', id, 'upsert', { ...record, blob: undefined });
    showToast(dataUrl ? 'Photo saved & synced' : 'Photo saved locally (too large for cloud sync)');
  }, [activeChild, settings.householdId, bumpSync, showToast]);

  const addFoodEntry = useCallback(async (entry: Omit<FoodEntry, 'id' | 'childId' | 'updatedAt'>) => {
    if (!activeChild) return;
    const now = new Date().toISOString();
    const record: FoodEntry = {
      ...entry,
      timestampUtc: entry.timestampUtc ?? now,
      id: uid('fo'),
      childId: activeChild.id,
      updatedAt: now
    };
    await db.foods.put(record);
    setFoods((prev) => [...prev, record]);
    await bumpSync('foods', record.id, 'upsert', record);
    showToast(`Saved ${entry.foodName}`, async () => {
      await db.foods.delete(record.id);
      setFoods((prev) => prev.filter((f) => f.id !== record.id));
      await bumpSync('foods', record.id, 'delete');
    });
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

  const updateShopItem = useCallback(async (id: string, patch: Partial<Pick<TrackedItem, 'name' | 'category' | 'baselinePriceAud' | 'packUnits' | 'stockCount' | 'lowStockThreshold' | 'listings' | 'notes' | 'productUrl'>>) => {
    const existing = shopItems.find((s) => s.id === id) ?? (await db.shopItems.get(id));
    if (!existing) return;
    const updated: TrackedItem = { ...existing, ...patch, updatedAt: new Date().toISOString() };
    await db.shopItems.put(updated);
    setShopItems((prev) => prev.map((s) => (s.id === id ? updated : s)));
    await bumpSync('shopItems', id, 'upsert', updated);
    showToast(`Updated ${updated.name}`);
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
    // Wipe the shared cloud copy first; otherwise the next pull (e.g. on app resume)
    // restores the old child profiles and the two phones drift apart.
    if (cloudAuth.signedIn) {
      const wiped = await wipeHouseholdCloud(settings.householdId);
      if (!wiped.ok) {
        showToast(`Could not clear cloud data: ${wiped.error ?? 'unknown error'}. Nothing was deleted.`);
        return;
      }
    }
    await db.transaction('rw', db.tables, async () => {
      for (const table of db.tables) {
        await table.clear();
      }
    });
    try {
      localStorage.removeItem(`lc_last_pull_${settings.householdId}`);
    } catch {
      // Ignore
    }
    await reloadAll();
    showToast(cloudAuth.signedIn ? 'All data cleared on both phones' : 'All data cleared');
  }, [cloudAuth.signedIn, settings.householdId, reloadAll, showToast]);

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
    if (res.mode === 'supabase' && !res.error) setCloudAuth((prev) => ({ ...prev, lastSyncUtc: new Date().toISOString() }));
    await reloadAll();
    if (res.mode === 'local') {
      showToast('Cloud sync is locked (open Settings to unlock)');
    } else if (res.error) {
      showToast(`Sync failed: ${res.error}`);
    } else {
      showToast(`Synced: pushed ${res.flushed}, pulled ${pulled}`);
    }
  }, [settings.householdId, reloadAll, showToast]);

  const dismissToast = useCallback(() => setToast(null), []);

  const importBackup = useCallback(async (json: string) => {
    await importAllDataJson(json);
    const importedSettings = mergeSettings(await db.settings.get('default'));
    if (cloudAuth.signedIn) {
      // Upload restored rows first so a mid-upload failure never leaves cloud & partner wiped
      await enqueueAllLocalForSync();
      const firstFlush = await flushSyncQueue(importedSettings.householdId);
      setPendingSyncCount(firstFlush.remaining);
      if (firstFlush.error || firstFlush.remaining > 0) {
        await reloadAll();
        showToast(`Restored locally, cloud sync incomplete: ${firstFlush.error ?? 'pending items remain'}`);
        return;
      }
    }
    await reloadAll();
    showToast(cloudAuth.signedIn ? 'Backup restored & synced' : 'Backup restored');
  }, [cloudAuth.signedIn, reloadAll, showToast]);

  const contextValue = useMemo<AppContextValue>(
    () => ({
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
      foods,
      shopItems,
      vaccines,
      pendingSyncCount,
      storageQuota,
      cloudAuth,
      refreshStorageQuota,
      loadEpisodePhotos: getPhotosForEpisode,
      unlockFamilySync,
      lockFamilySync,
      toast,
      dismissToast,
      showToast,
      dismissAlert,
      addChild,
      updateChild,
      setTheme,
      updateSettings,
      startSleep,
      pauseSleep,
      resumeSleep,
      discardSleep,
      saveSleep,
      logManualSleep,
      stopSleep,
      updateSleep,
      deleteSleep,
      toggleNursingSide,
      saveNursingFeed,
      discardFeed,
      logBottleFeed,
      updateFeed,
      deleteFeed,
      addNappy,
      updateNappy,
      deleteNappy,
      addGrowth,
      deleteGrowth,
      addTemperature,
      addSicknessEpisode,
      resolveSicknessEpisode,
      deleteSicknessEpisode,
      addSicknessPhoto,
      addFoodEntry,
      deleteFood,
      toggleVaccine,
      addShopItem,
      updateShopItem,
      deleteShopItem,
      addPumpingLog,
      resetDemoData,
      exportBackup: exportAllDataJson,
      importBackup,
      triggerSync
    }),
    [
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
      foods,
      shopItems,
      vaccines,
      pendingSyncCount,
      storageQuota,
      cloudAuth,
      refreshStorageQuota,
      unlockFamilySync,
      lockFamilySync,
      toast,
      dismissToast,
      showToast,
      dismissAlert,
      addChild,
      updateChild,
      setTheme,
      updateSettings,
      startSleep,
      pauseSleep,
      resumeSleep,
      discardSleep,
      saveSleep,
      logManualSleep,
      stopSleep,
      updateSleep,
      deleteSleep,
      toggleNursingSide,
      saveNursingFeed,
      discardFeed,
      logBottleFeed,
      updateFeed,
      deleteFeed,
      addNappy,
      updateNappy,
      deleteNappy,
      addGrowth,
      deleteGrowth,
      addTemperature,
      addSicknessEpisode,
      resolveSicknessEpisode,
      deleteSicknessEpisode,
      addSicknessPhoto,
      addFoodEntry,
      deleteFood,
      toggleVaccine,
      addShopItem,
      updateShopItem,
      deleteShopItem,
      addPumpingLog,
      resetDemoData,
      importBackup,
      triggerSync
    ]
  );

  return <AppContext.Provider value={contextValue}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
