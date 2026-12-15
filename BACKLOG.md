# BACKLOG.md - Baby Tracker

## Next Up
1. Wire live Supabase project + Cloudflare Pages deployment and test 1-field Family Passphrase live two-phone sync.
2. Add Edit modal/inline editing for past Sleep, Feed, Nappy, Growth, and Food entries (Delete already supported).
3. Expand `scripts/ingest_au_health.py` to ingest full SA Health and Pregnancy, Birth and Baby topic pages into `src/data/auHealthKb.json`.
4. Add Supabase Edge Function for Web Push (VAPID) notifications with quiet hours.
5. Package polished PWA with Capacitor for native Android S26 Ultra home-screen widgets.

## Escape Log (Real-Device Bugs Caught by User)
- `v0.1.0` | 2026-12-13 | Health search input did not dismiss mobile keyboard on Enter | Fixed in `HealthTab.tsx` (wrapped in `<form>` with `enterKeyHint="search"` and `blur()`) | Check: add Enter-blur assertion to `tests/e2e/audit.spec.ts`.
- `v0.1.0` | 2026-12-13 | Adding a new child did not persist/switch active child | Fixed in `AppContext.tsx` (`updateSettings` now writes directly to Dexie instead of relying on batched React updater) + clickable top-bar child switcher in `App.tsx` | Check: add multi-child switch E2E test to `tests/e2e/audit.spec.ts`.
- `v0.2.0` | 2026-12-14 | Solids revisit banner dumped 25+ comma-separated foods pushing form offscreen; Day timeline overlapped close events | Fixed in `SolidsModal.tsx` (max 3 tappable chips + pinned Save) and `TrackTab.tsx` (side-by-side lane layout + pinned detail bar) | Check: verify non-overlapping Day lanes and pinned Save in `tests/e2e/audit.spec.ts`.
- `v0.2.1` | 2026-12-15 | Reports calendar shifted the displayed 7-day week whenever tapping a date in the strip | Fixed in `TrackTab.tsx` (decoupled `weekEndDate` from `selectedDate` + added `Today` jump button) | Check: `tests/unit/trackCalendar.test.tsx` + `tests/e2e/audit.spec.ts`.
