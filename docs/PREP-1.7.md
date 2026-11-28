# MilkFlint4 1.7 — prep notes (deep audit)

Branch: `cursor/v17-prep-deep-audit-a8a4`  
Started: 29 November 2026 (Europe/Copenhagen)  
Baseline: **1.6.1** on `main`

Working checklist from the deep hunt (mock UI + code/security + upstream/CVE).
Not a release yet.

---

## Verified locally (this cloud agent)

| Check | Result |
| --- | --- |
| Mock ubus + Vite (`:8088` / `:5288`) | Up |
| `scripts/verify-all-pages.mjs` (all sidebar ids incl. `startup`, `lcd-setup`) | **38/38 pass** |
| Default theme id | `monokai-milk` |
| Default scheme (new browser) | **dark** (changed on this branch) |

Verification path for agents: **mock ubus + Vite only** (same as before). No WSL MilkFlint Sim in this loop.

---

## Shipped / in progress on this branch

1. **Monokai dark default** — first visit uses dark scheme; explicit `system` still follows the OS (`index.html` + `lib/theme.ts`).
2. **verify-all-pages** — includes `startup` + `lcd-setup`.
3. **mbedtls 3.6.7 → 3.6.8** — Nov 2026 advisory; `PKG_HASH` verified from GitHub release tarball. **Land with this PR** (no separate world-build gate).
4. **VPN `profile_ok`** — reject non-key material and oversized endpoint/mtu/port/keepalive/address fields.
5. **ACL trim** — LCD Setup: splash reload/restart only (crontab owns `lcd-ctl`); AdGuard: drop unused `update_check`/`update` while `PACKAGE_FEED_READY` is false.
6. **honey-milk** comment — no longer claims to be the default theme.

---

## Nice-to-have / watch (not blockers for merge)

### Upstream / kernel (optional later)

- Tree pin today: `target/linux/generic/kernel-6.18` → **.64**. Stable **6.18.65** exists; pull when convenient, not required before tagging 1.7.
- Filogic `mtk_soc_eth` TX watchdog reports (e.g. openwrt#26541) — watch MT7988 relevance.
- dnsmasq capabilities jail crash (openwrt#26419) if packages feed moves.
- hostapd: `set_bss_order` already has `!bss` NULL guard in-tree; MLD `hostapd_mld_ref_dec` free path (openwrt#26807) still open for a careful cherry-pick.
- Keep AGH / banIP alone unless a real flash regresses them (1.6 policy).

### Hardware (owner device, not a merge gate)

- Scan-every-band / 10G WAN / dual MLD ACS — useful on a real BE14000 when convenient; **not** required to land this prep branch.

---

## Security posture

- Update `docs/AUDIT.md` date/version when tagging 1.7 (still honest: no “all zero-days” claim).
- Upgrade path: SHA-256 is **manual** compare + `sysupgrade --test` (1.6.1 audit note).
- mbedtls 3.6.8 is the main package CVE chase found for mid/late Nov 2026 that we could land without waiting on OpenWrt.

---

## UI / UX polish remaining

- Visual walkthrough (computer-use) may still land screenshots under `/opt/cursor/artifacts/v17-ui/`.
- Layout: keep `--mf-content-max: 96rem`; don’t reintroduce ultrawide stretch.
- AMAZE bar: motion already in Monokai milk; avoid generic purple/glow restyles.

---

## How to continue (mock stack)

```bash
cd milkflint/ui
node scripts/mock-openwrt-ubus.mjs &
MILKFLINT_VM=http://127.0.0.1:8088 pnpm exec vite --host 127.0.0.1 --port 5288
node scripts/verify-all-pages.mjs
```
