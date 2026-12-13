# Baby Tracker Application Plan

## 1. Overview and Goals
A private, cross-platform baby tracking, health insights, and price/stock management app built for Android (Samsung S26 Ultra) and iOS (Apple iPhone 16), designed to run at \$0/month ongoing with zero 7-day iOS expiry.

Top engineering priority: easy local refinement, automated testing, and visual verification before deployment and native Android widget packaging.

## 2. Settled Architecture Decisions
- **Location:** `applications/baby-tracker/` (standalone Git repo).
- **Platform:** Offline-first Progressive Web App (React + TypeScript + Vite + Tailwind CSS + IndexedDB via Dexie) hosted free on Cloudflare Pages.
- **Backend and Sync:** Supabase free tier (Postgres, Auth, Realtime sync, private Storage bucket with Row Level Security). All timestamps stored in UTC and displayed in local time (Adelaide ACST/ACDT safe).
- **Authentication:** Email + password login with a 6-character Household Invite Code for partner sharing. Multi-child profile support from day one (including optional Due Date for corrected age, sex for WHO/CDC charts, Australian state defaulting to SA).
- **Offline and Sync Safety:** Local IndexedDB is the immediate write path; background sync queue reconciles with Supabase (last-write-wins + live active-timer sync). Visible sync status pill (`Synced`, `Syncing`, `Offline - N pending`). One-click Full JSON/CSV Backup and Restore.
- **Push Notifications:** Web Push (VAPID) via a free Supabase Edge Function with configurable quiet hours (non-urgent alerts like price drops and revisit-food reminders wait until morning; urgent health alerts fire immediately).
- **Widgets (\$0):**
  - iPhone 16: ready-to-paste Scriptable Home Screen widget + Apple Shortcuts (one-tap Start/Stop Sleep and Feed).
  - Android S26 Ultra: works immediately as PWA; wrapped in Capacitor with native Android Home Screen widgets as the final polish step after the web app is refined and verified.
- **Health Privacy Boundary:** All logs and doctor-visit photos remain strictly in local storage and the household's private Supabase project. Never sent to external third-party AI APIs. Offline AU Health Q&A runs 100% locally on-device.
- **Units:** Australian metric (kg, cm, mL, °C, AUD \$).

## 3. Feature Modules
1. **Today (Overview & One-Tap Timers):**
   - Single-tap Start/Stop buttons for Sleep and Feed (synced live across devices), with 5-second Undo toast and quick `-5m / -15m / Edit start` time nudges.
   - Live time-since cards (last sleep, last feed, last nappy) and active abnormality alert banners (no medical-disclaimer clutter).
   - Blended predicted next nap, next feed, and bedtime (age-based Australian baselines blended with child's rolling 7-day trend).
   - Quick-add buttons for Nappy, Custom Routine / Med dose, Temperature, and Sickness note.
2. **Track (Summaries, Trends, History):**
   - **Sleep:** Nap vs night, duration, 7d/30d trends, history.
   - **Feeds:** Formula (mL), Breastfed (left/right side + duration, no volume required), Expressed bottle (mL), plus optional Pumping & Freezer Milk Stash toggle (off by default in Settings).
   - **Nappies:** Wet (light/normal/heavy) and Poop (consistency: watery/runny/mushy/soft/firm/hard; colour: yellow/mustard/green/brown/black/pale-white/red-streaked; size: small/medium/large).
   - **Growth:** Weight (kg), Length (cm), and optional Head Circumference (cm) plotted against WHO (0 to 2 yrs) and CDC (2 to 5 yrs) curves with exact percentiles (corrected age aware).
   - **Sickness & Doctor Visit Mode:** Illness episodes, temperature log (°C), symptom timeline, client-side compressed photo gallery (WebP/JPEG max 1600px), and a filterable Doctor Visit Summary view with printable/PDF export.
   - **Food Reactions:** Food name, 1 to 5 preference rating, allergy/sensitivity flag + symptom notes, and automatic revisit reminders (e.g. re-offer low-rated foods after 7 to 14 days).
   - **Custom Routines & Medication Guard:** Temporary or recurring routines (medication, vitamin D, tummy time) with dose/notes, active date range, reminders, and safe-dose spacing countdown ("Last given Xh Ym ago, next eligible at HH:MM").
3. **Health (Australian Standards & Offline Q&A):**
   - **Offline AU Health Q&A:** Fast on-device search over content ingested from `pregnancybirthbaby.org.au` and `sahealth.sa.gov.au` via `scripts/ingest_au_health.py`, displaying ranked excerpts, citations, source URL, and last-fetched date stamp.
   - **Vaccination Schedule:** Default SA Health National Immunisation Program schedule (with Australian state selector), tracking due dates and completed doses (always based on actual DOB).
   - **Age-Based Insights & Suggested Plans:** Sleep/feed schedule guides, developmental milestones, learning ideas, and activities matched to current (or corrected) age.
4. **Shop (Price, Stock & Expenses):**
   - Track baby items with initial baseline/target price, current stock count, low-stock threshold, category, and Australian retailer URLs (Chemist Warehouse, Woolworths, Coles, Big W, Amazon AU, Baby Bunting).
   - Daily GitHub Actions job (`scripts/check_prices.py`) checks prices, records history, triggers push alerts when below baseline, and keeps the Supabase free-tier project awake; manual price entry supported as fallback.
   - Restock logging records quantity and unit price paid to generate a monthly baby expenses summary by category and low-stock warnings.
5. **More (Profiles, Rules, Sync & Tools):**
   - Multi-child profile management, Household Invite Code, Alert threshold editor, Quiet Hours, Pumping toggle, Backup/Restore (JSON/CSV), Demo Seed Data loader/reset, Theme toggle (Dark / Light / System), and Widget setup helper.

## 4. Planned Repository Layout
```text
applications/baby-tracker/
  PLAN.md
  UI-CONTEXT.md
  package.json
  vite.config.ts
  index.html
  public/
    manifest.webmanifest
    icons/
  src/
    app/            # Router, shell, bottom nav, sync pill, undo toast
    db/             # Dexie IndexedDB schema, sync queue, Supabase client, seed data
    domain/         # Pure logic: WHO/CDC percentiles, predictions, alert rules, med spacing, AU NIP schedule
    data/           # Bundled WHO/CDC LMS tables, AU vaccination data, offline AU health JSON index
    features/
      today/
      track/
      health/
      shop/
      more/
    components/     # Shared UI primitives (buttons, sheets, charts, cards)
    styles/         # Design tokens, dark/light themes
  supabase/
    migrations/     # Postgres schema + Row Level Security policies
    functions/      # Web Push notification Edge Function
  scripts/
    ingest_au_health.py   # Python 3.12 script for PBB + SA Health offline KB
    check_prices.py       # Python 3.12 daily AU retailer price checker
  widgets/
    ios-scriptable/       # Scriptable JS widget for iPhone 16
    ios-shortcuts/        # Setup guide & endpoint spec for Apple Shortcuts
  tests/
    unit/                 # Vitest domain & store tests
    e2e/                  # Playwright UI, viewport, contrast & offline tests
  .github/
    workflows/
      daily-price-check.yml
```

## 5. Refinement and Verification Plan
- **Unit tests (Vitest):** WHO/CDC LMS percentile math (0 to 5 yrs, corrected age), blended sleep/feed prediction logic, abnormality alert thresholds, medication dose spacing, food revisit scheduler, offline search ranking, UTC/DST duration math.
- **E2E and Visual tests (Playwright):** Automated checks at Samsung S26 Ultra (`412x915`) and Apple iPhone 16 (`393x852`) viewports in both Dark and Light themes, verifying touch targets, WCAG contrast, overflow/clipping, offline persistence, and full demo workflows.
- **UI/UX Review:** Run `uiux-review` against `UI-CONTEXT.md` on rendered screenshots before finalizing each major UI iteration.
