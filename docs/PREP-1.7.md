# MilkFlint4 1.7 — prep notes (deep audit)

Branch: `cursor/v17-prep-deep-audit-a8a4`  
Started: 29 November 2026 (Europe/Copenhagen)  
Baseline: **1.6.1** on `main`

This is the working checklist from an overnight deep hunt (UI mock + code/security
review + upstream/CVE scan). Not a release yet.

---

## Verified locally (this cloud agent)

| Check | Result |
| --- | --- |
| Mock ubus + Vite (`:8088` / `:5288`) | Up |
| `scripts/verify-all-pages.mjs` (all sidebar ids incl. `startup`, `lcd-setup`) | **38/38 pass** |
| Default theme id | `monokai-milk` |
| Default scheme (new browser) | **dark** (changed on this branch) |
| Full QEMU MilkFlint Sim | **Not in repo** — run on your WSL (`~/milkflint-sim`); Wi‑Fi/WED/10G still need hardware |

---

## Shipped / in progress on this branch

1. **Monokai dark default** — first visit uses dark scheme; explicit `system` still follows the OS (`index.html` + `lib/theme.ts`).
2. **verify-all-pages** — includes `startup` + `lcd-setup`.
3. **mbedtls 3.6.7 → 3.6.8** — security advisory Nov 2026 (`CVE` class: `mbedtls_x509_dn_gets` / related); `PKG_HASH` verified from GitHub release tarball.

---

## Must for 1.7 (not done here)

### Kernel 6.18.64 → 6.18.65+

- Tree pin: `target/linux/generic/kernel-6.18` → `.64`
- Upstream stable: **6.18.65** (sha256 `c92606f9…95801d` for `.tar.xz`)
- Prefer syncing OpenWrt `main`’s kernel bump + patch set rather than a solo hash edit.
- mt76 CVEs already fixed in 6.18.52–.61 (TWT unlink, WCID remap, unregister cancel) should already be in **.64**; confirm after the point bump.

### Rebase / cherry-pick watch

- Filogic `mtk_soc_eth` TX watchdog reports (e.g. openwrt#26541 on MT7981) — watch for MT7988 relevance.
- dnsmasq capabilities jail crash (openwrt#26419) if we pull newer packages feed.
- Keep AGH / banIP alone unless a real flash regresses them (1.6 policy).

### Hardware soak (your Flint 4)

- Nearby networks **Scan every band** after 1.6.1 flash (ifname sequential fix).
- 10G WAN flap / WAN watchdog under load.
- Dual MLD ACS / PSC defaults on 5+6 GHz.

---

## Security posture

- Update `docs/AUDIT.md` date/version when tagging 1.7 (still honest: no “all zero-days” claim).
- Upgrade path: SHA-256 is **manual** compare + `sysupgrade --test` (1.6.1 audit note).
- mbedtls bump is the main package CVE chase found for mid/late Nov 2026 that we could land without waiting on OpenWrt.

---

## UI / UX polish remaining

- Visual walkthrough (computer-use) may still land screenshots under `/opt/cursor/artifacts/v17-ui/`.
- Layout: keep `--mf-content-max: 96rem`; don’t reintroduce ultrawide stretch.
- AMAZE bar: motion already in Monokai milk; avoid generic purple/glow restyles.

---

## How to continue tomorrow

```bash
# WSL Sim (real UCI)
milkflint-sim build && milkflint-sim
# UI against mock (fast)
cd milkflint/ui && node scripts/mock-openwrt-ubus.mjs &
MILKFLINT_VM=http://127.0.0.1:8088 pnpm exec vite
node scripts/verify-all-pages.mjs
```
