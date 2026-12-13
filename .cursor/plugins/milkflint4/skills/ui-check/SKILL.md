---
name: ui-check
description: Run and interpret MilkFlint4 milkflint UI quality gates (typecheck, lint, unit + browser tests, build).
---

# UI check

From the repo root, then the UI:

```bash
python3 scripts/check-milkflint.py
cd milkflint/ui
pnpm install
pnpm exec playwright install chromium
pnpm check
```

`scripts/check-milkflint.py` checks UI ubus calls against rpcd methods and ACLs, fs imports, mkdir parents, sqm sync after a queue write, and that `CONFIG_VERSION_NUMBER` has `docs/RELEASE-<version>.md`.

`pnpm check` = typecheck + lint + format:check + node tests + vitest browser + vite build.

GitHub runs both on pull requests and on pushes to `main` (`.github/workflows/check.yml`). A world build is the tag workflow only. Do not add a WSL firmware build.

- Prefer Vitest browser / Playwright for dashboard regressions over BrowserStack (router UI is LAN-bound).
- For API/docs questions about Vitest browser mode or React 19, use Context7 (`/vitest-dev/vitest`, `/vitest-community/vitest-browser-react`).
- Keep Monokai milk theme tokens and existing feature folder layout under `src/features`.
- LCD work: dedicated **LCD Setup** menu; slideshow + ON/OFF/Idle scheduling; require help tips (`explain` / hints) on hardware UX pages.
- Preserve config-safe upgrade paths; prefer OddBlueDog `milkflint-0.91a` feature shapes when porting.
- Polish bar: smooth motion/UX (“AMAZING”), not bare functional chrome.
