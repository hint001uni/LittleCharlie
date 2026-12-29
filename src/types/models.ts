export type AuState = 'SA' | 'NSW' | 'VIC' | 'QLD' | 'WA' | 'TAS' | 'ACT' | 'NT';
export type Sex = 'female' | 'male';
export type ThemeMode = 'dark' | 'light' | 'system';

export interface ChildProfile {
  id: string;
  householdId: string;
  name: string;
  dob: string; // YYYY-MM-DD
  dueDate?: string; // YYYY-MM-DD optional for corrected age
  sex: Sex;
  auState: AuState;
  updatedAt: string;
}

export interface SleepLog {
  id: string;
  childId: string;
  startUtc: string;
  endUtc?: string; // undefined = active/paused timer
  pausedAtUtc?: string; // defined while paused on review screen
  pausedTotalSeconds?: number;
  kind: 'nap' | 'night';
  notes?: string;
  updatedAt: string;
}

export type FeedMode = 'formula' | 'breast' | 'expressed';
export type BreastSide = 'L' | 'R' | 'both';

export interface FeedLog {
  id: string;
  childId: string;
  startUtc: string;
  endUtc?: string; // undefined = active/paused timer
  mode: FeedMode;
  amountMl?: number; // used for formula / expressed; omitted for breast
  side?: BreastSide; // summary side for breast
  leftSeconds?: number;
  rightSeconds?: number;
  activeSide?: 'L' | 'R' | null;
  activeSideStartedUtc?: string;
  lastSide?: 'L' | 'R';
  notes?: string;
  updatedAt: string;
}

export interface PumpingLog {
  id: string;
  childId: string;
  timestampUtc: string;
  amountMl: number;
  side: BreastSide;
  storedInFreezer: boolean;
  notes?: string;
  updatedAt: string;
}

export type WetLevel = 'none' | 'light' | 'normal' | 'heavy';
export type PoopConsistency = 'watery' | 'runny' | 'mushy' | 'soft' | 'firm' | 'hard';
export type PoopColor = 'yellow' | 'mustard' | 'green' | 'brown' | 'dark' | 'pale' | 'red';
export type PoopSize = 'small' | 'medium' | 'large';

export interface NappyLog {
  id: string;
  childId: string;
  timestampUtc: string;
  mode?: 'nappy' | 'potty';
  wet: WetLevel;
  hasPoop: boolean;
  poopConsistency?: PoopConsistency;
  poopColor?: PoopColor;
  poopSize?: PoopSize;
  notes?: string;
  updatedAt: string;
}

export interface GrowthLog {
  id: string;
  childId: string;
  date: string; // YYYY-MM-DD
  weightKg?: number;
  lengthCm?: number;
  headCm?: number;
  notes?: string;
  updatedAt: string;
}

export interface SicknessEpisode {
  id: string;
  childId: string;
  title: string;
  startedAtUtc: string;
  resolvedAtUtc?: string;
  notes?: string;
  updatedAt: string;
}

export interface TemperatureLog {
  id: string;
  childId: string;
  episodeId?: string;
  timestampUtc: string;
  tempC: number;
  site?: 'axillary' | 'ear' | 'forehead';
  notes?: string;
  updatedAt: string;
}

export interface SicknessPhoto {
  id: string;
  childId: string;
  episodeId: string;
  timestampUtc: string;
  caption: string;
  blob?: Blob;
  dataUrl?: string;
  storagePath?: string;
  updatedAt: string;
}

export interface CustomRoutine {
  id: string;
  childId: string;
  name: string;
  category: 'medication' | 'supplement' | 'activity' | 'other';
  dose?: string;
  minIntervalHours?: number; // safe-dose spacing guard for meds
  startDate: string;
  endDate?: string;
  active: boolean;
  notes?: string;
  updatedAt: string;
}

export interface RoutineLog {
  id: string;
  childId: string;
  routineId: string;
  timestampUtc: string;
  doseGiven?: string;
  notes?: string;
  updatedAt: string;
}

export type FoodReactionType = 'none' | 'sensitivity' | 'allergy';

export interface FoodEntry {
  id: string;
  childId: string;
  foodName: string;
  dateTried: string; // YYYY-MM-DD
  timestampUtc?: string;
  rating: 1 | 2 | 3 | 4 | 5;
  reaction: FoodReactionType;
  notes?: string;
  revisitAfterDays?: number;
  updatedAt: string;
}

export type ShopCategory = 'nappies' | 'formula' | 'wipes' | 'meds' | 'gear' | 'other';

export interface StoreListing {
  id: string;
  store: string;
  productUrl?: string;
  currentPriceAud: number;
  lastCheckedUtc?: string;
}

export interface TrackedItem {
  id: string;
  householdId: string;
  name: string;
  category: ShopCategory;
  store: string;
  productUrl?: string;
  imageUrl?: string;
  packUnits?: number;
  listings?: StoreListing[];
  baselinePriceAud: number;
  currentPriceAud: number;
  stockCount: number;
  lowStockThreshold: number;
  notes?: string;
  lastCheckedUtc?: string;
  updatedAt: string;
}

export interface RestockExpense {
  id: string;
  householdId: string;
  itemId: string;
  itemName: string;
  category: ShopCategory;
  date: string; // YYYY-MM-DD
  quantity: number;
  unitPriceAud: number;
  totalAud: number;
  store?: string;
  updatedAt: string;
}

export interface VaccineRecord {
  id: string;
  childId: string;
  scheduleKey: string;
  completedDate?: string;
  notes?: string;
  updatedAt: string;
}

export interface AlertRuleConfig {
  minWetNappies12h: number;
  maxFeedGapHours: number;
  minSleepHours24h: number;
  feverThresholdC: number;
  quietHoursStart: string; // HH:MM
  quietHoursEnd: string;   // HH:MM
}

export interface SyncQueueItem {
  id?: number;
  table: string;
  recordId: string;
  operation: 'upsert' | 'delete';
  payload?: unknown;
  createdAtUtc: string;
}

export interface PushPreferences {
  medsDue: boolean;
  nextNap: boolean;
  healthAlerts: boolean;
  priceDrops: boolean;
  partnerUpdates: boolean;
}

export interface AppSettings {
  id: string; // always 'default'
  theme: ThemeMode;
  activeChildId: string;
  pumpingEnabled: boolean;
  sicknessTileEnabled?: boolean;
  predictionDisplay?: 'clock' | 'countdown';
  dismissedAlerts?: Record<string, string>;
  completedMilestones?: Record<string, string>;
  pushPrefs?: PushPreferences;
  householdId: string;
  householdInviteCode: string;
  alertRules: AlertRuleConfig;
  updatedAt?: string;
}
