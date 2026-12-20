# MilkFlint4 — agent notes

OpenWrt firmware for **GL-BE14000 (Flint 4)** · kernel **6.18** · React shell in `milkflint/ui`.

## Must-know

- Version: `milkflint/diffconfig` → `CONFIG_VERSION_NUMBER` (currently **2.2.8**). Tags: `v*`. Firmware CI: tag push or `workflow_dispatch` only (not every `main` push). A dispatch with input `publish` set creates that version tag and the GitHub release after the build succeeds.
- Release notes: `docs/RELEASE-*.md`. GitHub release publishes from that workflow after a successful world build.
- Pull-request gate (`.github/workflows/check.yml`, also on push to `main`): `python3 scripts/check-milkflint.py` and `cd milkflint/ui && pnpm check`. The script checks UI ubus calls against rpcd methods and ACLs, fs imports, mkdir parents, and that a page which writes an `sqm` queue calls `syncSmartQueue` / `afterSqm`.
- UI gate locally: from the repo root, `python3 scripts/check-milkflint.py`, then `cd milkflint/ui && pnpm check` (needs Node ^24.11, pnpm, Playwright Chromium).
- Do not add a WSL or local world-build path. Image builds stay on the tag workflow. This tree is edited on WSL; that is not a firmware build machine.
- 2.0 is a clean rebase onto stock OpenWrt `main` (kernel 6.18) for GL-BE14000 only. Do not paste another board's packet-steering, WED, CAKE ECN, GRO, or IRQ maps. Smart Queue (`sqm-scripts`, `kmod-sched`, `kmod-sched-core`, `kmod-sched-cake`, `kmod-sched-ctinfo`, `kmod-ifb`) is installed and **off** on first boot (`enabled=0`, cake / `piece_of_cake.qos`). Performance Tuning only writes stock UCI and sysctl (packet steering, flow offload, conntrack, CPU governor). No WED toggle.
- Do not rebase `mt76`. Do not add PPE/QDMA shaping or other board sysctls as fixes. Upstream GL-BE14000 board support (DTS, image, RTL8261 PHY) already lives under `target/linux`. MilkFlint images, device trees, and U-Boot additions are GL-BE14000 only. Do not add other GL.iNet boards.
- Cloud agents: prefer `PATH=/usr/local/bin:$PATH` so Node **24.11** wins over `/exec-daemon` Node 22.
- Research: Context.dev for OpenWrt/mt76; Context7 for Vitest/React/Vite; Supermemory for durable project memory.

## Repository architecture

- This repository is the OpenWrt build tree. Flint 4 configuration lives in `milkflint/diffconfig`; board support and device defaults live under `target/linux/mediatek`; MilkFlint packages live in `package/milkflint`; the React UI source lives in `milkflint/ui`.
- The build uses pinned OpenWrt feeds from `feeds.conf.default`. Keep kernel modules aligned with this firmware's kernel/configuration; do not install snapshot `kmod-*` packages from openwrt.org.
- The React UI is the primary everyday management interface. Full LuCI is an **Advanced** opt-in only, from **LuCI access** under Advanced (`milkflint.luci.access`, default `0`). While that is off, `/cgi-bin/luci/` redirects back to MilkFlint4. Turning it on adds uhttpd `ucode_prefix` `/cgi-bin/luci=/usr/share/ucode/luci/uhttpd.uc` (`uhttpd-mod-ucode`) so third-party LuCI apps (Adblock Lean Plus, QoS-Ex, Darkmoon) can run. Core router and Wi-Fi settings stay in MilkFlint4. Preserve the Monokai milk relationship across the UI, Footstrap LuCI, and LCD branding.
- UI theme values belong in the shared theme system under `milkflint/ui/src/theme`; feature pages should follow the existing feature, API, rpcd ACL, UCI, and shared-component patterns.

## Hardware and compatibility

- Target only the GL.iNet GL-BE14000 (Flint 4), MediaTek Filogic / MT7988A, kernel 6.18. Keep WAN PHY, radios, switch ports, LCD, fan, and upgrade behavior board-specific and explicit.
- Treat RTL8261C / USXGMII 10G WAN recovery as mitigation for upstream PHY issues, not as a confirmed kernel fix. A hard PHY wedge may require a power cycle.
- The MT7996 radios share a phy. Keep scans and recovery flows serialized where required, and validate changes that touch Wi-Fi, WED, RSS, or CAKE against the Flint 4 behavior.
- Preserve upgrade compatibility. Treat UCI defaults, config migrations, and keep-settings behavior as user data; test migration paths before changing them.

## Development guardrails

- Check the current GitHub `main`, tags, release notes, and working tree before work. Local checkouts can lag the public repository; retain and inspect untracked work before syncing.
- Prefer selective upstream fixes. Do not rebase mt76 or change kernel architecture without a WED/MU regression plan and explicit hardware validation.
- Keep explanatory help focused on settings where a wrong choice can cause trouble. Reuse shared UI patterns instead of adding duplicate components or parallel systems.
- UI check: `python3 scripts/check-milkflint.py` from the repo root, then `cd milkflint/ui && pnpm check` (Node ^24.11, pnpm, Playwright Chromium). A full firmware build is expensive; the world build is the tag workflow, and the pull-request workflow is the wiring plus UI check.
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

## Current UI direction (2.2.8)

- Version is **2.2.8**. Images are GL-BE14000 only. Neighbor reachability checks bridge FDB (`AF_BRIDGE`) so disconnected Wi-Fi clients do not show as `Wired · LAN`. Network Quality and Data Usage history persist across reboots and upgrades (`keep.d/milkflint`). Burrow is pinned to `9a76828` (`v0.4.0` + upstream Proton `linux-vpn-gui@7.0.0`) with `110-proton-error-details.patch`. Moving the internet port carries over cloned/live MAC, MTU, and Smart Queue; Home and mode switching follow the live WAN device. USB sharing can turn on DLNA. The VPN item is WireGuard and shows a pre-shared key. banIP can allow only selected countries inbound, and can take those lists from MaxMind. A country block includes WireGuard unless the switch is on. Device control can set a daily traffic-minute budget. The Internet page can move the internet role to any Flint 4 port. Case port 02 is WAN/LAN 1, and Linux calls it wan. The MaxMind license key is on banIP.
- Router users stay in MilkFlint's Monokai milk UI for core settings. **LuCI access** is under Advanced. It is the only user-facing LuCI exit, and it is off until toggled on. Use it for third-party LuCI packages (Adblock Lean Plus, QoS-Ex, Darkmoon). Do not add other `/cgi-bin/luci` links.
- Burrow, Dynamic DNS, firewall, Firewall Log, backup restore, and Wi-Fi settings are native MilkFlint pages. Burrow settings go through Burrow's ubus API, not direct writes to `/etc/config/burrow`, network, firewall, or DHCP.
- Firewall Log stays off until that page saves it on. Wi-Fi stays off on a clean install until the user turns the bands on. That save brings 2.4, 5, and 6 GHz up without a reboot.
- Keep settings from 2.0.0 through 2.2.4. From stock, official OpenWrt, or 1.x, leave Keep settings off.
- `features/ssh` contains panels used by Router Access and is not a standalone feature page. Search the UI source for `/cgi-bin/luci` before claiming no user-facing LuCI exit remains.
