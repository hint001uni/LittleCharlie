# WORKFLOW.md - Baby Tracker Build Kit

## Kit Commands
- **Start:** `python scripts/kit.py start`
- **Verify:** `python scripts/kit.py verify`
- **Release:** `python scripts/kit.py release` (or `--tools` / `--docs`)
- **Visual E2E Audit:** `npm run test:e2e` (iPhone 16 `393x852` + S26 Ultra `412x915`, Dark & Light, 5-year stress test)
- **Look & Feel Review Skill:** `uiux-review` (against `UI-CONTEXT.md`)

## Check Register
| ID | Rule | Stage | Triggers | Mode |
| :--- | :--- | :--- | :--- | :--- |
| `secrets` | No API keys, tokens, or hardcoded passwords in diff | verify, release | `always` | fail |
| `shortcut-trigger` | Every `shortcut:` comment names an upgrade trigger | verify | `always` | fail |
| `diff-size` | Warn when a single build adds > 400 lines | verify | `always` | report-only |
| `unit-sim` | `npm test` (Vitest domain + 5-year 11.7k-row simulation) | verify | `src/**`, `tests/**` | fail |
| `typecheck-build` | `npm run build` (`tsc -b` + Vite PWA build, bundle < 250 KB gz) | verify | `src/**`, `package.json`, `vite.config.ts` | fail |

## Budgets
- App build: ~20 tool calls, 1 verify (2 max).
- Tooling/docs build: ~15 tool calls.
- Full verify logs written to `logs/verify.log`.
