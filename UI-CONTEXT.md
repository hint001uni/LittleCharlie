# UI-CONTEXT.md

## Stack and limits
- **Frontend:** React 19 + TypeScript + Vite + Tailwind CSS + Lucide React icons + lightweight SVG/Recharts charts.
- **Offline Storage:** IndexedDB via Dexie, synced with Supabase (free tier).
- **Packaging:** Offline-first PWA (mobile browser + installed Home Screen standalone mode on Android and iOS); later wrapped with Capacitor for Android native widget.
- **Constraints:** Must stay responsive and fast on mobile WebKit (iPhone 16) and Chrome/WebView (Samsung S26 Ultra) with zero paid UI kits or external font CDNs required offline.

## Target and theme
- **Primary viewports:**
  - Apple iPhone 16: `393 x 852` CSS px (safe-area notch/Dynamic Island top + home indicator bottom).
  - Samsung Galaxy S26 Ultra: `412 x 915` CSS px (tall display, one-handed bottom reach).
  - Desktop/tablet preview: centred mobile shell (`max-width: 480px`) or responsive 2-column layout for easy local testing.
- **Themes:** **Dark-mode-first** (default) designed for low-glare 3 AM feeds, plus Light theme and System preference toggle.
- **Text sizes:** Must remain legible without clipping at standard (100%) and large (125%) text scaling; minimum readable body/meta text 13 px.

## Audience
- Two tired parents in a private household (often logging one-handed at 2 AM to 4 AM while holding a baby, or showing a GP/paediatrician summaries and photos during appointments).
- High-frequency actions (Start/Stop Sleep, Start/Stop Feed, Log Nappy, Med Dose) must take 1 to 2 thumb taps.
- Calm, reassuring, clinical-clarity tone; no medical-disclaimer clutter or noisy gamification.

## Colour policy
- **Dark theme (default, warm night-friendly, low blue light):**
  - Canvas background: `#111318` (deep warm charcoal, avoiding harsh pure `#000000` halation).
  - Elevated surface / card: `#1A1E26`; secondary surface: `#232936`; subtle border: `#2E3646`.
  - Primary text: `#F3F4F6`; secondary text: `#A8B1C2` (verified >= 4.5:1 against card/canvas).
- **Light theme:**
  - Canvas background: `#F8F7F4` (soft warm alabaster); elevated surface: `#FFFFFF`; subtle border: `#E3E1DA`.
  - Primary text: `#181C24`; secondary text: `#525B6B` (verified >= 4.5:1).
- **Domain accent tokens (semantic, never colour-only; always paired with icon and label):**
  - Sleep: soft indigo/periwinkle (`#818CF8` dark / `#4F46E5` light).
  - Feed: warm amber/honey (`#F59E0B` dark / `#B45309` light).
  - Nappy / Growth: calm sage/teal (`#34D399` dark / `#047857` light).
  - Health / Alert / Fever: coral/red (`#F87171` dark / `#DC2626` light) for urgent/abnormality; soft amber (`#FBBF24` dark / `#B45309` light) for watch/revisit.
  - Shop / Deal: sky/mint (`#38BDF8` dark / `#0369A1` light).
- **State rule:** Status and abnormality alerts must never rely on colour alone; always pair with an icon and explicit text label.

## Design signatures
- **Thumb-zone primary actions:** One-tap Start/Stop Sleep and Feed hero buttons anchored cleanly in easy thumb reach on Today, with live ticking elapsed counter, `-5m / -15m` quick adjust pills, and 5-second Undo toast.
- **Persistent 5-tab bottom navigation:** `Today`, `Track`, `Health`, `Shop`, `More` with safe-area bottom padding and clear active pill/label.
- **Quiet Sync Status pill:** Compact top-bar indicator showing `Synced`, `Syncing`, or `Offline (N)` plus current Child switcher chip.
- **Doctor Visit Mode:** Clean, high-contrast printable/swipeable clinical summary card layout when reviewing sickness episodes and photos with a doctor.
- **Rhythm:** Consistent 4/8 px spacing scale, 16 px screen horizontal padding, 16 px card corner radius, aligned baselines across peer stat cards.

## Approval
- Propose major visual/layout refactors before rewriting existing polished screens; routine fixes for contrast, alignment, spacing, and audit failures can be applied directly and verified with screenshots.

## Screenshots
- Automated Playwright screenshots saved to `applications/baby-tracker/tests/e2e/screenshots/` (git-ignored) covering both Dark and Light themes at `393x852` (iPhone 16) and `412x915` (S26 Ultra).
- Only embed or show screenshots to the user when reporting a visual review or when requested.

## Paths and commands
- **Project root:** `c:\Users\Hon\Documents\personal-workspace\applications\baby-tracker`
- **Dev server:** `npm run dev`
- **Unit tests:** `npm run test` (Vitest)
- **Build check:** `npm run build`
- **Visual & E2E audit:** `npm run test:e2e` (Playwright, generates screenshots + automated layout/contrast/touch-target checks)
- **Offline health ingestion:** `python scripts/ingest_au_health.py`
- **Price checker:** `python scripts/check_prices.py`

## Budgets and slow calls
- **Initial JS bundle target:** under 250 KB gzipped (lazy-load heavy charts, Doctor PDF view, and offline AU Health index).
- **Offline AU Health index:** under 2 MB JSON (lazy-loaded on first Health tab visit and cached by Service Worker).
- **Slow calls requiring busy state + retry:** Supabase sync, photo compression/upload, offline search indexing on cold start, and PDF export.
- **Pressed feedback:** under 120 ms visual response; no layout shift on tap.

## Design system
- Settled on custom semantic CSS variables + Tailwind utility classes (no external component library lock-in), Lucide React icons (consistent 1.75 px stroke), and system UI font stack (`Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif`) with `tabular-nums` on all timers, ages, weights, prices, and percentiles.

## Audit metrics
- **Touch targets:** 100% of interactive controls >= 44 x 44 px.
- **Contrast:** >= 4.5:1 for normal text, >= 3:1 for large text, icons, and control borders in both Dark and Light themes.
- **Text floor:** 0 text elements under 13 px (except explicit tabular axis micro-ticks if >= 11 px and paired with summary text).
- **Layout integrity:** 0 horizontal overflow (`scrollWidth <= clientWidth`), 0 fixed bottom nav overlaps hiding content, aligned baselines on peer cards, flush card right-edge margins.
- **Reduced motion:** `prefers-reduced-motion: reduce` disables transitions; no width/height layout animations.
