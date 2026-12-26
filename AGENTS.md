# MilkFlint4 — agent notes

OpenWrt firmware for **GL-BE14000 (Flint 4)** · kernel **6.18** · React shell in `milkflint/ui`.

## Must-know

- Version: `milkflint/diffconfig` → `CONFIG_VERSION_NUMBER` (currently **3.2.10**). Tags: `v*`. Firmware CI: `build-openwrt.yml` runs on the owner's self-hosted runner for each push to `main` (artifact) and each `v*` tag (GitHub release). A push to `main` builds nothing when it changes only files of its `paths-ignore` list, or when a `v*` tag is on the same commit. `build-firmware.yml` is the manual build on GitHub's runners; `build-openwrt.yml` runs its steps by name through `scripts/workflow-step.py`. A dispatch of `build-firmware.yml` with input `publish` set creates that version tag and the GitHub release after the build succeeds.
- Release notes: `docs/RELEASE-*.md`. GitHub release publishes from that workflow after a successful world build.
- Pull-request gate (`.github/workflows/check.yml`, also on push to `main`): `python3 scripts/check-milkflint.py` and `cd milkflint/ui && pnpm check`. The script checks UI ubus calls against rpcd methods and ACLs, fs imports, mkdir parents, and that a page which writes an `sqm` queue calls `syncSmartQueue` / `afterSqm`.
- VM test (`.github/workflows/vm-test.yml`, `milkflint/vm-tests/`): builds this firmware's packages for a PC and starts them in two virtual machines. One turns every feature on in the last release and upgrades it with Keep settings. The other is a clean flash, a power cut, and a snapshot that is put back. A release waits for it. To test a branch, push it as `vm-test/<name>`.
- Packet tests (`network-tests.yml`, `milkflint/ui/tests/router/`): save with the code of a page in OpenWrt in Docker, then check which packets go through. Router tests (`router-tests.yml`, `milkflint/router-tests/`): the plugins and scripts. Both run on GitHub's machines, on pull requests and `main`, and **a release waits for both**. The names of the apps in Content Filtering are compared with the source of the AdGuard Home that we ship.
- `python3 scripts/projects.py` shows where all the projects are: releases, `main`, pull requests, how far a follower is behind, and what runs on the PC.
- In ucode `^` and `$` are the ends of a line: `/^[a-z]+$/` accepts a second line with a command in it. Write `/^[a-z]+$/s`. `check-milkflint.py` fails without, and `milkflint/router-tests/bad-input.uc` sends bad input to every method of every plugin.
- MilkFlint2 and MilkBerylAX build on the same PC. `scripts/wait-for-pc.sh` lets a job here wait while one of them has one. MilkFlint2 takes each release of MilkFlint4, so a fix for both belongs here.
- Every page of the UI has a test in `milkflint/vm-tests/vm/features/<page>.sh` (`on` turns it on as the page does, `check` says what must still work after a restart and an upgrade), or a line with the reason in `milkflint/vm-tests/untested.txt`. `check-milkflint.py` fails without. When a page saves something new, add it to its test in the same change. Do not move a page to `untested.txt` to make a build pass.
- `scripts/check-image.py` stops the firmware build when a package from `milkflint/diffconfig` or the device profile is not in `.config` or not in the finished image. `make defconfig` drops such a package without a word. Add the missing dependency or delete the line. Do not make an exception for it.
- UI gate locally: from the repo root, `python3 scripts/check-milkflint.py`, then `cd milkflint/ui && pnpm check` (needs Node ^24.11, pnpm, Playwright Chromium).
- Image builds run in GitHub Actions only. The self-hosted runner builds in `~/openwrt-build` with `~/openwrt-cache/{dl,ccache}`; do not edit or build there by hand. The repository is public, so never give a workflow with a `pull_request` trigger `runs-on: self-hosted`.
- 2.0 is a clean rebase onto stock OpenWrt `main` (kernel 6.18) for GL-BE14000 only. Do not paste another board's packet-steering, WED, CAKE ECN, GRO, or IRQ maps. Smart Queue (`sqm-scripts`, `kmod-sched`, `kmod-sched-core`, `kmod-sched-cake`, `kmod-sched-ctinfo`, `kmod-ifb`) is installed and **off** on first boot (`enabled=0`, cake / `piece_of_cake.qos`). Performance Tuning only writes stock UCI and sysctl (packet steering, flow offload, conntrack, CPU governor). No WED toggle.
- Do not rebase `mt76`. `mt76`, `hostapd`, `netifd`, `uci`, and `firewall4` are held at the revisions of OpenWrt main `204b548ec5` (`HELD_PINS` in `scripts/check-milkflint.py`). They move only together with `mac80211` and `wifi-scripts`, after a test on a router. Do not add PPE/QDMA shaping or other board sysctls as fixes. Upstream GL-BE14000 board support (DTS, image, RTL8261 PHY) already lives under `target/linux`. MilkFlint images, device trees, and U-Boot additions are GL-BE14000 only. Do not add other GL.iNet boards.
- Cloud agents: prefer `PATH=/usr/local/bin:$PATH` so Node **24.11** wins over `/exec-daemon` Node 22.
- Research: Context.dev for OpenWrt/mt76; Context7 for Vitest/React/Vite; Supermemory for durable project memory.

## Repository architecture

- This repository is the OpenWrt build tree. Flint 4 configuration lives in `milkflint/diffconfig`; board support and device defaults live under `target/linux/mediatek`; MilkFlint packages live in `package/milkflint`; the React UI source lives in `milkflint/ui`.
- Every feed in `feeds.conf.default` is pinned to one commit (`url^commit`), as OpenWrt does in its own release tags. Before 3.2.5 `packages`, `luci`, `routing`, and `telephony` were not, so each build took whatever was newest that day. A pin adds nothing to the image: `./scripts/feeds install -a` only makes the recipes available, and `milkflint/diffconfig` picks the packages. Keep kernel modules aligned with this firmware's kernel/configuration; do not install snapshot `kmod-*` packages from openwrt.org.
- The React UI is the primary everyday management interface. Full LuCI is an **Advanced** opt-in only, from **LuCI access** under Advanced (`milkflint.luci.access`, default `0`). While that is off, `/cgi-bin/luci/` redirects back to MilkFlint4. Turning it on adds uhttpd `ucode_prefix` `/cgi-bin/luci=/usr/share/ucode/luci/uhttpd.uc` (`uhttpd-mod-ucode`) so third-party LuCI apps (Adblock Lean Plus, QoS-Ex, Darkmoon) can run. Core router and Wi-Fi settings stay in MilkFlint4. Preserve the Monokai milk relationship across the UI, Footstrap LuCI, and LCD branding.
- UI theme values belong in the shared theme system under `milkflint/ui/src/theme`; feature pages should follow the existing feature, API, rpcd ACL, UCI, and shared-component patterns.

## Upgrading the core

This is how 3.2.4 went wrong: the firmware build stopped every time upstream published something newer, and the quickest way past it was to bump the package. `mt76` and `hostapd` moved without the `mac80211` and `wifi-scripts` changes they need, and the images did not build or did not work. The guard rails now are:

- **A newer upstream version is a notice, never a reason to change a package.** `scripts/upstream-watch.py` stops the build only for a security advisory nobody has read, a missing decision, or a record that does not match the tree. For an advisory: read it, then record it as `seen` in `milkflint/upstream-accepted.txt` if this image is not affected, or take that one fix if it is.
- **A failed build is not fixed by moving a pin.** Read the first error. A server that answers 429 or 5xx is tried again by itself.
- `scripts/check-milkflint.py` fails when a held package moves (`HELD_PINS`), when a feed is not pinned, and for the ucode mistakes that compile but throw when a page calls the method. `--self-test` proves each guard still catches its bug. Do not loosen a check to make a build pass.
- `milkflint/router-tests/run-plugins.sh` loads every plugin in a real OpenWrt in Docker and calls every method the pages read.

To upgrade on purpose, one group for each branch, and never together with other work:

1. **Wi-Fi and network core**: `mt76`, `hostapd`, `mac80211`, `wifi-scripts`, `netifd`, `uci`, and `firewall4` are one group. Take them all from the same OpenWrt commit. Check that the patches in `MT76_LOCAL_PATCHES` still apply, or are upstream.
2. **Feeds**: move the four OpenWrt feed pins to commits of the same day. Check that the patches in `package/milkflint/patches/feeds-*` apply, and update the `take` rows in `milkflint/upstream-accepted.txt`. When `packages` moves, `milkflint/ui/tests/sqm-tree.sh` needs the new feed commit and its sqm-scripts version.
3. Change `HELD_PINS`, `milkflint/upstream-accepted.txt`, and the release notes in the same commit, and say in it why the upgrade is wanted.
4. Run **Build GL-BE14000 firmware** on the branch with `publish` empty. That makes an image and no release.
5. Flash that image on a Flint 4 and go through the on-router checks of the release notes: three radios, WAN, IPv6, VLANs, an upgrade that keeps the settings, and a night of uptime.
6. Merge only after that. If step 4 or 5 fails, drop the branch. `main` still has the last good set.

Release only when the owner says so. A green build is not a release decision.

## Hardware and compatibility

- Target only the GL.iNet GL-BE14000 (Flint 4), MediaTek Filogic / MT7988A, kernel 6.18. Keep WAN PHY, radios, switch ports, LCD, fan, and upgrade behavior board-specific and explicit.
- Treat RTL8261C / USXGMII 10G WAN recovery as mitigation for upstream PHY issues, not as a confirmed kernel fix. A hard PHY wedge may require a power cycle.
- The MT7996 radios share a phy. Keep scans and recovery flows serialized where required, and validate changes that touch Wi-Fi, WED, RSS, or CAKE against the Flint 4 behavior.
- Preserve upgrade compatibility. Treat UCI defaults, config migrations, and keep-settings behavior as user data; test migration paths before changing them.

## Development guardrails

- Check the current GitHub `main`, tags, release notes, and working tree before work. Local checkouts can lag the public repository; retain and inspect untracked work before syncing.
- Prefer selective upstream fixes. Do not rebase mt76 or change kernel architecture without a WED/MU regression plan and explicit hardware validation.
- Keep explanatory help focused on settings where a wrong choice can cause trouble. Reuse shared UI patterns instead of adding duplicate components or parallel systems.
- UI check: `python3 scripts/check-milkflint.py` from the repo root, then `cd milkflint/ui && pnpm check` (Node ^24.11, pnpm, Playwright Chromium). A full firmware build is expensive; the world build runs on `main`, tags, or by hand, and the pull-request workflow is the wiring plus UI check.
- Keep `milkflint/diffconfig`, `docs/RELEASE-<version>.md`, version tags, and published artifacts consistent. Do not create a release or trigger a full firmware build as part of routine UI work.

## milkflint4 Cursor plugin

Canonical copy lives in-repo:

```text
.cursor/plugins/milkflint4/
```

Sync to your Cursor local plugins (desktop or cloud):

```bash
./scripts/sync-milkflint4-plugin.sh
```

Skills: `firmware-release`, `ui-check`, `openwrt-research`. Command: `/milkflint-status`.

## Learned User Preferences

- Always ship **Monokai milk** as the look everywhere (React shell, LuCI Footstrap, LCD branding); do not drift to other default themes.
- UX quality bar: polish, motion, and smooth interactions — “we make it smooth, we make it AMAZE AMAZE.”
- Hardware UX pages (especially LCD) must include **help tips** so controls are self-explanatory.
- Plan features for this GL-BE14000 UI. Do not import another board's packet steering, WED, CAKE, GRO, or IRQ maps.
- Keep firmware upgrades **config-safe**: preserve existing settings across version flashes; treat UCI/config migration carefully (latest flash already worked with keep-config / no error).

## Learned Workspace Facts

- Front-panel LCD work belongs under a new UI menu **LCD Setup** (`milkflint/ui` feature + sidebar entry), not buried only in System/Upgrade docs.
- LCD product direction: custom device status with **slideshow**, plus **ON / OFF / Idle** scheduling — extend beyond the current always-on splash from v1.0.1.
- MilkFlint4 stays on OpenWrt main / kernel 6.18 / GL-BE14000.
- Theme source of truth: `milkflint/ui/src/theme/themes/monokai-milk.ts` and `DEFAULT_THEME_ID` in `themes/index.ts`.

## Domain ownership & change checklist

Shared UCI configs are mutated by multiple features. Before changing one, check every feature in that domain so edits stay coordinated:

| Domain | Features | Shared contract / invariant |
| --- | --- | --- |
| **WAN & switching** | `internet`, `mode`, `lan`, `ipv6`, `static-routes`, `mwan3`, `modem`, `network-devices`, `sqm` | `modem` is a card on Internet and Multi-WAN: it owns `network.modem` and never writes `network.wan`. Any page writing `sqm` must call `syncSmartQueue` / `afterSqm`. Move-port & mode-switch follow the live WAN device. |
| **Wi-Fi radio stack** | `wifi`, `wifi-driver`, `wifi-guest`, `wifi-roaming`, `mesh`, `wifi-health`, `wifi-scan`, `radar-scan` | MT7996 shares `phy0` across 2.4/5/6 GHz. Always resolve via `resolve_radio()` / `hostapd_state()` in `features/wifi/rpcd.uc` — never hardcode `hostapd-${phy}.conf`. |
| **DNS & filtering** | `dns`, `adguardhome`, `content-filtering`, `banip`, `firewall-log`, `device-control` | AdGuard Home ships in-image (`PACKAGE_FEED_READY = false`); do not add stale `milkflint-packages.pages.dev` repos or `adguardhome@milkflint` world tags. |
| **VPN & remote** | `burrow-vpn`, `vpn-client`, `remote-access`, `tailscale`, `cloudflared`, `dynamic-dns`, `ssh` | Burrow settings go through Burrow's ubus API. `cloudflared` is not in the image (`docs/DECISIONS.md`, C1); its page installs it. Secrets under `/etc/milkflint/` use `0o700` dir / `0o600` file mode. |
| **Platform & security** | `packages`, `apk-pins`, `upgrade`, `backup-reset`, `logs`, `schedules`, `usb-share`, `lcd-setup`, `luci-access` | History files persisted across reboots must be listed in `keep.d/milkflint`. Only `luci-access` may contain `/cgi-bin/luci` links. |

## Current UI direction (since 3.0.0)

- **Fan** (`features/tuning/bin/fan.uc`): writes only the temperatures of the kernel's three fan speeds, never later than the board's own, and never the critical one. Do not turn the fan from a script: if the script stops, the router gets hot.
- The Flint 4's three radios are one `phy0`. Never find a radio by its phy; `sensorBand()` and `resolve_radio()` know the band.
- **Undo** (`features/undo`, `src/lib/undo.ts`): a save that can lock a person out (`network`, `wireless`, `firewall`, HTTPS) goes through `useApply` or `withUndo`. `check-milkflint.py` fails for a page that applies directly.
- **Watch** (`features/watch`): one daemon adds up the week and sends the alerts of **Notifications**. Hotplug scripts only leave an event file in `/tmp/milkflint/watch-events`. Add an alert to `ALERTS` in `notifications.uc`, not a second daemon.
- **Speed limits** (`features/device-limits`): `tc` police filters on the ports of the LAN bridges, from the `device_limit` sections of `milkflint`. nft and CAKE do not see traffic of the software fast path there. `milkflint.sqm sync` keeps hardware offload off while a limit or a queue is on; call it after a change to either.
- Images are GL-BE14000 only. The version is in `milkflint/diffconfig`.
- Static guardrails in `scripts/check-milkflint.py` enforce multi-radio hostapd lookup, no stale `@milkflint` feed while `PACKAGE_FEED_READY = false`, `rpcd.uc` security hygiene (`writefile` / `0o600` secrets), and `keep.d/milkflint` persistence entries. `scripts/release-prep.py` checks version/release-notes/README alignment.
- `explain()` supports an optional `recommended` cue rendered inside **Why?** so defaults stay scannable without cluttering rows.
- **LuCI access** under Advanced remains off by default and is the only `/cgi-bin/luci` exit. When enabled, it adds an auto-discovered **Installed LuCI Apps** launcher (from `/usr/share/luci/menu.d/*.json`) and an optional auto-off maintenance timer (`milkflint.luci.until`).
- **Software & Packages** (`features/packages`) provides safe native `apk` search/install/remove with MilkFlint-pinned core packages locked and snapshot `kmod-*` packages blocked.
- **Network diagnostics** includes a **10G WAN / PHY health** tab (`ethtool` counters + gentle bounce) and a **Redacted diagnostics bundle** export (strips keys/passwords and optionally MAC/IPs).
- **Home** surfaces a non-intrusive **Setup Wizard** (when password/Wi-Fi are still fresh) and a **Health & Conflicts** card for cross-feature mismatches.
- Keep settings from 2.0.0 up to the version before this one. From stock, official OpenWrt, or 1.x, leave Keep settings off.
- `features/ssh` contains panels used by Router Access and is not a standalone feature page. Search the UI source for `/cgi-bin/luci` before claiming no user-facing LuCI exit remains.
