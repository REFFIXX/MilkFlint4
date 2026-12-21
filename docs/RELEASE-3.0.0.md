# MilkFlint4 3.0.0

A major polish, safety, and usability release for the **GL.iNet GL-BE14000 (Flint 4)** on OpenWrt `main` / kernel **6.18**. MilkFlint4 3.0.0 adds structural guardrails for safer future releases, upgraded **Why?** helpers with recommended defaults, an auto-discovered **LuCI App Launcher** with a background maintenance timer, a safe native **Software & Packages** (`apk`) manager, **10G WAN / PHY diagnostics & gentle link bounce**, a **First-Boot Setup Checklist**, a **Cross-Feature Health & Conflict Detector**, a **Redacted Diagnostics Bundle**, expanded sysupgrade persistence, and the upstream `mtk_eth_soc` RX DMA address fix.

Coming from 2.0.0 through 2.2.8, keep your settings.

The Wi-Fi driver, switches, Wireless Ethernet Dispatch, and board firmware are the same as 2.2.8.

## Guardrails & Developer Velocity

- **Domain Ownership Matrix & Change Checklist** in `AGENTS.md` covering WAN & switching, Wi-Fi radio stack, DNS & filtering, VPN & remote, and Platform & security
- **New static guards** in `scripts/check-milkflint.py`: multi-radio `hostapd` path check, stale `@milkflint` feed check while `PACKAGE_FEED_READY = false`, `rpcd.uc` security hygiene (`writefile` / `0o600` secrets), `keep.d/milkflint` persistence entries, single `/cgi-bin/luci` exit, and flash-wear `SAVE_EVERY >= 300s`
- **`scripts/release-prep.py`** keeping `CONFIG_VERSION_NUMBER`, `docs/RELEASE-<version>.md`, and `README.md` aligned (with matching required on-router checks), wired into CI
- **`ucode -c` compile check** in `.github/workflows/check.yml` building the exact pinned OpenWrt `ucode` commit (`dfc64d41`) to catch router-side syntax errors on every PR

## Upgraded "Why?" Helpers (`explain()`)

- Optional `recommended` cue rendered as a calm pill inside **Why?** / `?` popovers (keeping setting rows uncluttered and fully theme-aware)
- Expanded across `upnp`, `sqm`, `luci-access`, `packages`, `https`, `notifications`, `dynamic-dns`, `banip`, `burrow-vpn`, `network-quality`, and `upgrade`
- Empty/whitespace `recommended` values and empty options objects are safely ignored

## Cooler LuCI Access & Native Pages

- **LuCI App Launcher:** When LuCI access is enabled, scans `/usr/share/luci/menu.d/*.json` and surfaces direct one-click cards for installed third-party LuCI apps (preferring leaf action entries over parent menu stubs)
- **Background auto-off maintenance timer:** Optional **1 hour**, **24 hours**, or **Always on** timer (`milkflint.luci.until`) enforced in the background, with live countdown, synced selector state, and no `uhttpd` restart inside `read` `status`
- **Software & Packages (`apk`):** New native manager under **Advanced** with Installed/Search tabs, MilkFlint-pinned & runtime-critical packages locked (including `ucode*`, `rpcd*`, `dropbear`, `usteer`, `mesh11sd`, and LCD packages), snapshot `kmod-*` installs blocked, `--` end-of-options CLI protection against leading-dash names, bounded timeouts, confirmation dialog before removal, and proper empty/error states
- **10G WAN / PHY health & gentle bounce:** New tab in **Network diagnostics** showing live link speed, duplex, carrier flaps, RX/TX errors, and CRC/drops, plus a confirmation-gated **Bounce link** button for `wan` and `lan*` ports (CPU conduits stay protected; honest note that a hard RTL8261C wedge may still require a power cycle)
- **Logs → Firewall tab:** Quick view of recent dropped WAN connections inside **Logs** (with loading, uninstalled, disabled, empty, and mobile states) linking directly to the full **Firewall Log** page

## AMAZE AMAZE UX & Reliability

- **First-Boot Setup Checklist:** Non-intrusive 3-step guide on Home when Wi-Fi is still off on a clean install (router name & time zone → internet link → Wi-Fi bands), sharing a single lightweight load with no duplicate active WAN pings
- **Cross-Feature Health & Conflict Detector:** Calm notices on Home when **LuCI access** is left on, **Smart Queue** is above ~1.5 Gbit/s on MT7988A, or **Smart Queue + Multi-WAN** are both active
- **Redacted Diagnostics Bundle:** One-click JSON export in **Network diagnostics** without running blocking offline probes — strips keys/passwords and masks IPv4, **IPv6**, and MAC addresses in logs and WAN summary
- **SQM 90% speed presets:** One-click `500→450`, `1000→900`, `1500→1350`, and `−10%` helpers with accessible labels and a multi-gig hint
- **LCD Setup live preview:** Theme-aware preview reflecting power state (`ON`/`IDLE`/`OFF`), brightness, idle mode (`CLOCK`/`PANEL DARK`), slideshow dwell, and user swipe-order page dots
- **Browser metadata:** Dynamic light/dark `theme-color` and `apple-touch-icon` in `index.html`

## Persistence, Security & Upstream Kernel Fix

- **Expanded sysupgrade persistence:** Added `/root/milkflint-logs`, `/root/milkflint-wifi`, and `/etc/milkflint/device-control-usage.json` to `keep.d/milkflint`, documented in `docs/FLASH-WEAR.md`
- **Permission & state hardening:** `firewall-log/rpcd.uc` enforces `0700` on `/etc/milkflint` and `0600` on pre-existing `maxmind.key`; `upnp/rpcd.uc` `clear` no longer starts `miniupnpd` when disabled; `dynamic-dns` trims names before duplicate checks; UPnP **Clear all** asks for confirmation and surfaces errors; `network-diagnostics/rpcd.uc` `run_bounded()` traps `TERM` to cleanly stop and reap its watchdog `sleep` process
- **Form, async & draft reliability:** Fixed stale draft closures in `burrow-vpn` (and clear drafts once settings save even if reconnect fails, with a clear message), added stale-response cancellation in `banip` `Lists` and functional state updates in `banip` `Protection`/`AllowOptions`, updated **Notifications → Send test** to test unsaved form edits (with derived `edit` state instead of render-time `setState`), and added strict integer/range validation in **LCD Setup** while letting numeric inputs clear cleanly without snapping to `0`
- **Core OpenWrt security updates:** Updated `procd` (`e9c33ebe`: fixes `GHSA-prm4-4v9v-r56r` and `GHSA-mj72-jhc6-x82j`), `libiwinfo` (`fddb8642` + refreshed `100-multi_radio.patch`: fixes `GHSA-43f3-wqwg-9588`), and `ustream-ssl` (`56be6cb4`: fixes `GHSA-w2jm-pvcf-5gwp`, with `uclient` `PKG_RELEASE=2` to rebuild). `mt76` remains intentionally held pending GL-BE14000 hardware validation.
- **Upstream `mtk_eth_soc` backport (`8bd78f48`):** Clean Linux 7.4 backport by Felix Fietkau resetting `dma_addr` for every RX descriptor in `mtk_poll_rx()` (with refreshed offsets across existing `mtk_eth_soc` patches)
- **Clean mock/assets:** Replaced stale `milkflint4-lcd-splash` mock entry with `milkflint4-lcd-control`, persisted `luciUntil`, and added `milkflint.notifications test` mock support

## On the router

- A wired device and a phone both show online.
- The WAN link is up.
- Disconnecting a phone from Wi-Fi removes it from Wired · LAN.
- Network Quality, Data Usage, persistent logs, and DFS radar logs survive a reboot and keep-settings upgrade.
- `apk update` shows no `@milkflint` `UNTRUSTED signature` warning, and Software & Packages locks MilkFlint-pinned and runtime-critical packages.
- LuCI access stays off by default; when turned on, third-party LuCI apps appear as launcher cards and the auto-off timer works reliably.
- Network diagnostics shows **10G WAN & PHY** health, confirms before bouncing a link, and downloads a redacted JSON bundle with IPv4/IPv6/MAC masked.
- Settings from the previous version are still there.
