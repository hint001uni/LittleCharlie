# HANDOVER.md - Baby Tracker

## Product & User
- **App:** Private cross-platform baby tracker, Australian health reference, and price/stock/expense manager for Samsung S26 Ultra (Android) and Apple iPhone 16 (iOS).
- **Current Version:** `v0.1.0`
- **Budget:** \$0/month ongoing (offline-first PWA on Cloudflare Pages + Supabase free tier + GitHub Actions daily price check + free iOS Scriptable widget).
- **Primary Priority:** Lightweight, snappy 5-year mobile app (0 to 60 months, 11,708+ logs) that is easy to refine and test.

## Working Agreements & Data Rules
- **Safety:** Always ask before any shell command; wait for user confirmation.
- **No em dashes** in docs, UI copy, or reports.
- **Timestamps:** Store all timestamps in UTC; display and bucket calendar days/months using `getLocalDateKey()` / `getLocalMonthKey()` (Adelaide ACST/ACDT safe).
- **Growth & Vaccines:** WHO (0 to 24m) + CDC (24 to 60m) LMS percentiles calculated at the measurement date (never current age); SA Health NIP + Bexsero default schedule (always actual DOB).
- **Health Privacy:** All baby logs and photos stay strictly in local IndexedDB (binary `Blob`s, lazy-loaded per episode) and the household's private Supabase project; offline AU Health Q&A runs 100% locally.
- **Auth:** Simple 1-field Family Passphrase unlock in `More` (signs into pre-created private Supabase family account with strict authenticated-only RLS).

## Open Real-Device Checks
- [ ] (2026-12-13) Verify iPhone 16 Safari PWA install ("Add to Home Screen") + dark/light contrast + Health search keyboard dismiss.
- [ ] (2026-12-13) Verify Samsung S26 Ultra Chrome PWA install + child switching from top header.
- [ ] (2026-12-13) Verify live two-phone Realtime sync once Supabase credentials are configured.
