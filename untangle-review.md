# LittleCharlie Untangle Review (Decision Log)

Audit of `applications/baby-tracker` around one question: **should these pieces change together?**

- **Mode:** Review + Refactor (pausing here for approval before refactoring)
- **Additions:** None (strictly structural co-locality, coupling, duplicated/diverged logic, and dead surface)
- **Baseline checks:** `python scripts/kit.py verify` + Playwright E2E (`npx playwright test`)
- **Working tree:** Clean on `main` (`6d6cf05`)

---

## Fixes Ranked by Leverage (Impact vs Effort)

### 1. Break up `AppContext.tsx` and prune orphaned domain surface
**Leverage:** High Impact, Medium Effort. `AppContext.tsx` is a 1,564-line monolith mixing React state, Dexie queries, sync/push orchestration, native widget bridging, and 45+ actions (13+ dead methods and 3 orphaned tables), forcing unrelated domains to change together and re-rendering consumers on every write.

- `src/app/AppContext.tsx:71-163`, `182-1558`: Single context holds all 15 table arrays, toast/theme UI, cloud sync, FCM token sync (`840-874`), battery optimization prompts (`877-899`), and native widget summaries (`387-408`).
- **Dead context API (0 non-test callers in `src/`):** `setActiveChildId` (`445`), `deleteChild` (`478`), `nudgeSleepStart` (`698`), `startFeed` (`961`), `stopFeed` (`978`), `nudgeFeedStart` (`1022`), `logRoutineDose` (`1158`), `addCustomRoutine` (`1184`), `deactivateRoutine` (`1194`), `restockShopItem` (`1263`), `updateShopItemPrice` (`1296`), `addStoreListing` (`1327`), `mergeShopItemListing` (`1354`). Note `tests/unit/trackCalendar.test.tsx:49` still mocks `logRoutineDose`.
- **Orphaned tables & domain helpers with no UI:** `routines`, `routineLogs`, and `expenses` are queried in `reloadAll` (`src/app/AppContext.tsx:224, 248-249`) and wiped in `deleteChild` (`491-492`), alongside unused `getMedicationSpacing` (`src/domain/alerts.ts:156`) and `findDuplicateTrackedItem` (`src/domain/shopUrl.ts:98`).
- **Duplicated domain logic inside `AppContext.tsx`:**
  - Mutual-exclusion close of active nursing/sleep timers is duplicated across `startSleep` (`515-539`) and `toggleNursingSide` (`715-736`).
  - Inline `durLabel` formatting (`636`, `822`: `` `${Math.floor(totalMins / 60)}h ${totalMins % 60}m` ``) diverges from `formatDurationMinutes` (`src/domain/time.ts:21-27`, which omits `0m` when `m === 0`).
  - Latest sleep/feed sorting is duplicated between `AppContext.tsx:388-395` and `TodayTab.tsx:96-107`.

---

### 2. Replace regex-based Push/Timer IPC and unify timer formatting across Web, Edge Function, SW, and Android
**Leverage:** High Impact, Low-Medium Effort. Timer tags, actions, and notification copy are coupled across 6 files via magic strings and regexes run against human-readable English titles, so changing copy silently breaks lock-screen chronometers, partner pushes, and Android widget controls.

- `src/app/AppContext.tsx:557, 639, 756, 825` and `src/domain/timerNotifications.ts:246-264` construct English titles (`"Sleeping · since ..."`, `"Sleep ended (...)"`, `"Nursing (L) · since ..."`, `"Nursing ended (...)"`) and send them via `sendPartnerTimerPush` (`src/sync/push.ts:352-395`).
- `supabase/functions/send-push/index.ts:378-391` scrapes `rem.title` with regexes (`/^Sleep/i`, `/^Nursing/i`, `/^(Sleeping|Nursing\s*\()/i`, `/^(Sleep|Nursing) ended/i`) to infer `tag`, `action` (`timer_start` / `timer_end`), and `startMs`.
- `public/push-sw.js:23-27` re-parses `payload.title` with a second copy of `/^Sleep/i` and `/^Nursing/i` instead of trusting `payload.tag`.
- `android/app/src/main/assets/public/push-sw.js:22-65` is a diverged stale copy of `public/push-sw.js` missing `pushQueue` serialization, notification deduplication, and `safeUrl` same-origin validation.
- On Android Java:
  - `TimerActionReceiver.java:17-75` duplicates `formatLocalTime` (`"h:mm a"`), `"Sleeping · since "`, `"Nursing (L) · since "`, `"Tap to open timer"`, and tags `"lc-active-sleep"` / `"lc-active-feed"`.
  - `LittleCharlieWidgetProvider.java:32-44, 86-96, 147-148, 187` duplicates `buildSummaryFromTimes` (`"Sleep ... · Feed ..."`, identical to `AppContext.tsx:396-403`), scrapes `"(L)"` / `"(R)"` out of `KEY_TITLE` to toggle sides and render `"Switch -> L"` / `"Switch -> R"`, and hardcodes the same tag strings while `LittleCharlieMessagingService.java:46-75` and `TimerNotificationPlugin.java:100-175` expect structured `tag`/`action`/`startMs`.

---

### 3. Unify remote-row application in `src/db/sync.ts` and prune unused Dexie indexes in `src/db/database.ts`
**Leverage:** High Impact, Low Effort. `pullFromSupabase` and `subscribeToHouseholdRealtime` duplicate the full record-application pipeline, creating a split-brain bug magnet whenever table-specific rules (like `photos` or `settings`) change, while 9 compound indexes incur write overhead with zero queries using them.

- `src/db/sync.ts:227-263` (`pullFromSupabase`) and `src/db/sync.ts:334-367` (`subscribeToHouseholdRealtime`) duplicate: pending `syncQueue` conflict checks, `isRecentlyWrittenLocally`, `row.deleted` handling, `isIncomingStale`, `photos` existing-`blob` preservation (`244-246` vs `349-351`), and `settings` `mergeRemoteSettingsPreservingLocal` (`247-253` vs `352-358`).
- `src/db/sync.ts:179-186` (`isIncomingStale`) checks `existing.updatedAt`, but `AppSettings` (`src/types/models.ts:227-240`) has no `updatedAt` property, so settings rows silently bypass stale-write protection.
- `src/db/database.ts:64-74` (`version(2)`) adds 9 compound indexes (`[childId+startUtc]`, `[childId+timestampUtc]`, `[childId+date]`, `[childId+startedAtUtc]`, `[childId+episodeId]`). Zero queries in `src/` use any compound index (`AppContext.tsx:241-251` only queries `childId`).

---

### 4. Consolidate duplicated modal scaffolding, clock formatting, and save/reset/delete guards
**Leverage:** Medium-High Impact, Low-Medium Effort. Full-screen sheet chrome, `HH : MM : SS` parsing, timestamp dirty-checks, and double-tap protections are copy-pasted across modals and drawers, with safety guards diverging in the newer screens.

- Full-screen sheet layout (`fixed inset-0 z-40/50 flex flex-col max-w-[480px] mx-auto` + safe-area padding + header + `useBackClose`) is duplicated across `SleepModal.tsx`, `FeedModal.tsx`, `NappyModal.tsx`, `SolidsModal.tsx`, `MoreTab.tsx`, `HealthTab.tsx`, and `App.tsx`.
- `formatClockSeconds(...).split(':')` string-splitting into `hh/mm/ss` is duplicated in `SleepModal.tsx:88-91` and `FeedModal.tsx:85-88`.
- Timestamp dirty-check (`timeStr === toLocalDateTimeInput(original) ? original : parsed`) is duplicated across `SleepModal.tsx`, `FeedModal.tsx`, `NappyModal.tsx`, and `SolidsModal.tsx`.
- Double-tap submit guard (`savingRef`) exists in `SleepModal.tsx`, `FeedModal.tsx`, and `HealthTab.tsx`, but is missing in `NappyModal.tsx:68` and `SolidsModal.tsx:48`.
- Double-tap reset/delete confirmation diverges across `SleepModal.tsx` (un-timed 2-tap), `FeedModal.tsx` (un-timed 2-tap), `MoreTab.tsx` (4s auto-reset), and `HealthTab.tsx` (`window.confirm`).

---

### 5. Single-source version metadata, quiet hours, and Shop item forms
**Leverage:** Medium Impact, Low Effort. Hardcoded version strings and quiet hours have already drifted out of sync across files, and `ShopTab.tsx` carries duplicated link-paste forms plus dead price/stock fields.

- **Version drift:** `package.json:4` has `"version": "1.10.0"`, `android/app/build.gradle:16-17` has `versionCode 13` / `versionName "1.12"`, and `src/features/more/MoreTab.tsx:20` hardcodes `const APP_VERSION = '1.12'`.
- **Quiet-hours drift:** `src/db/seedData.ts:29-30` defines `quietHoursStart: '22:00'` / `'07:00'`, while `MoreTab.tsx:60-65, 371, 381-382` hardcodes `'21:00'` / `'07:00'` and `"Quiet hours 9 PM to 7 AM"`, and `AppContext.tsx:856-857` falls back to `'21:00'` / `'07:00'`.
- **Shop duplication & dead fields:** `ShopTab.tsx` duplicates `onPaste` + `cleanProductUrl` + `labelFromUrl` handling in `draftLinks` and `addingLinkForId`, duplicates item `category`/`notes` fields across add and edit forms, and writes unused zeroed inventory fields (`baselinePriceAud: 0, currentPriceAud: 0, stockCount: 0, lowStockThreshold: 0`).
