# WORKFLOW.md - Baby Tracker Build Kit

## Kit Commands
- **Start:** `python scripts/kit.py start`
- **Verify:** `python scripts/kit.py verify`
- **Release:** `python scripts/kit.py release` (or `--tools` / `--docs`)
- **Visual E2E Audit:** `npm run test:e2e` (iPhone 15 Pro Max `430x932` + S26 Ultra `412x915`, Dark & Light, simulated safe-area geometry, 5-year stress test)
- **Look & Feel Review Skill:** `uiux-review` (against `UI-CONTEXT.md`)

## Automatic Pre-Release Critics
Spawn fresh review critics before committing/releasing whenever a diff matches these triggers:
- **Android Native & Edge-to-Edge Critic:** `android/**`, `capacitor.config.ts`, `src/app/AppContext.tsx` (theme/system bars), or `src/domain/timerNotifications.ts`. Checks `MainActivity` lifecycle/edge-to-edge order, `styles.xml` windowBackground/splash, synced `capacitor.config.json`, widget/notification persistence, and status/nav bar icon contrast.
- **iOS PWA Safe-Area & Viewport Critic:** `index.html`, `public/manifest.webmanifest`, `src/index.css`, `src/styles/tokens.css`, `src/App.tsx`, or any full-screen modal/drawer (`src/features/modals/**`, `MoreTab.tsx`, `HealthTab.tsx`, `PhotoLightbox.tsx`). Checks additive top safe-area clearance (`var(--sat)`), bottom home-indicator clearance (`var(--sab)`), viewport height (`fixed inset-0` without `100dvh` conflict), and dynamic `theme-color`.
- **UI/UX Release Gate (`uiux-review`):** Any user-visible UI change when `UI-CONTEXT.md` is present.

## Check Register
| ID | Rule | Stage | Triggers | Mode |
| :--- | :--- | :--- | :--- | :--- |
| `secrets` | No API keys, tokens, or hardcoded passwords in diff | verify, release | `always` | fail |
| `shortcut-trigger` | Every `shortcut:` comment names an upgrade trigger | verify | `always` | fail |
| `diff-size` | Warn when a single build adds > 400 lines | verify | `always` | report-only |
| `no-dev-jargon` | No bare `VITE_SUPABASE_` env-var names in `src/features/**/*.tsx` UI copy | verify, release | `src/features/**` | fail |
| `no-em-dash` | No em dashes (`\u2014`) in `.md` docs or `src/features/**/*.tsx` | verify, release | `*.md`, `src/features/**` | fail |
| `unit-sim` | `npm test` (Vitest domain unit tests) | verify | `src/**`, `tests/**` | fail |
| `typecheck-build` | `npm run build` (`tsc -b` + Vite PWA build, bundle < 250 KB gz) | verify | `src/**`, `package.json`, `vite.config.ts` | fail |

## Budgets
- App build: ~20 tool calls, 1 verify (2 max).
- Tooling/docs build: ~15 tool calls.
- Full verify logs written to `logs/verify.log`.
