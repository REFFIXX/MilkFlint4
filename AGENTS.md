# MilkFlint4 — agent notes

OpenWrt firmware for **GL-BE14000 (Flint 4)** · kernel **6.18** · React shell in `milkflint/ui`.

## Must-know

- Version: `milkflint/diffconfig` → `CONFIG_VERSION_NUMBER` (currently **2.1.5**). Tags: `v*`. Firmware CI: tag push or `workflow_dispatch` only (not every `main` push). A dispatch with input `publish` set creates that version tag and the GitHub release after the build succeeds.
- Release notes: `docs/RELEASE-*.md`. GitHub release publishes from that workflow after a successful world build.
- Pull-request gate (`.github/workflows/check.yml`, also on push to `main`): `python3 scripts/check-milkflint.py` and `cd milkflint/ui && pnpm check`. The script checks UI ubus calls against rpcd methods and ACLs, fs imports, mkdir parents, and that a page which writes an `sqm` queue calls `syncSmartQueue` / `afterSqm`.
- UI gate locally: from the repo root, `python3 scripts/check-milkflint.py`, then `cd milkflint/ui && pnpm check` (needs Node ^24.11, pnpm, Playwright Chromium).
- Do not add a WSL or local world-build path. Image builds stay on the tag workflow. This tree is edited on WSL; that is not a firmware build machine.
- 2.0 is a clean rebase onto stock OpenWrt `main` (kernel 6.18) for GL-BE14000 only. Do not paste Flint 2 / MT6000 packet-steering, WED, CAKE ECN, GRO, or IRQ maps. Smart Queue (`sqm-scripts`, `kmod-sched`, `kmod-sched-core`, `kmod-sched-cake`, `kmod-sched-ctinfo`, `kmod-ifb`) is installed and **off** on first boot (`enabled=0`, cake / `piece_of_cake.qos`). Performance Tuning only writes stock UCI and sysctl (packet steering, flow offload, conntrack, CPU governor). No WED toggle.
- Do not rebase `mt76`. Do not add PPE/QDMA shaping or other board sysctls as fixes. Upstream Flint 4 board support (DTS, image, RTL8261 PHY) already lives under `target/linux`. This tree does not carry GL-MT6000 (Flint 2) device trees, image recipes, or U-Boot. Other upstream boards stay.
- Cloud agents: prefer `PATH=/usr/local/bin:$PATH` so Node **24.11** wins over `/exec-daemon` Node 22.
- Research: Context.dev for OpenWrt/mt76; Context7 for Vitest/React/Vite; Supermemory for durable project memory.

## Repository architecture

- This repository is the OpenWrt build tree. Flint 4 configuration lives in `milkflint/diffconfig`; board support and device defaults live under `target/linux/mediatek`; MilkFlint packages live in `package/milkflint`; the React UI source lives in `milkflint/ui`.
- The build uses pinned OpenWrt feeds from `feeds.conf.default`. Keep kernel modules aligned with this firmware's kernel/configuration; do not install snapshot `kmod-*` packages from openwrt.org.
- The React UI is the primary everyday management interface. Full LuCI is an **Advanced** opt-in only, from **ACCESS Luci** placed directly below **Firewall** in the sidebar (`milkflint.luci.access`, default `0`). While that is off, `/cgi-bin/luci/` redirects back to MilkFlint4. Turning it on adds uhttpd `ucode_prefix` `/cgi-bin/luci=/usr/share/ucode/luci/uhttpd.uc` (`uhttpd-mod-ucode`) so third-party LuCI apps (Adblock Lean Plus, QoS-Ex, Darkmoon) can run. Core router and Wi-Fi settings stay in MilkFlint4. Preserve the Monokai milk relationship across the UI, Footstrap LuCI, and LCD branding.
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
- Prefer product plans that pull sensible features from OddBlueDog `milkflint-0.91a` rather than inventing parallel UX.
- Keep firmware upgrades **config-safe**: preserve existing settings across version flashes; treat UCI/config migration carefully (latest flash already worked with keep-config / no error).

## Learned Workspace Facts

- Front-panel LCD work belongs under a new UI menu **LCD Setup** (`milkflint/ui` feature + sidebar entry), not buried only in System/Upgrade docs.
- LCD product direction: custom device status with **slideshow**, plus **ON / OFF / Idle** scheduling — extend beyond the current always-on splash from v1.0.1.
- Upstream userspace reference trail: OddBlueDog MilkFlint (recent target `milkflint-0.91a`); MilkFlint4 stays on OpenWrt main / kernel 6.18 / GL-BE14000.
- Theme source of truth: `milkflint/ui/src/theme/themes/monokai-milk.ts` and `DEFAULT_THEME_ID` in `themes/index.ts`.

## Current UI direction (2026-12-01)

- Router users stay in MilkFlint's Monokai milk UI for core settings. **ACCESS Luci** is the Advanced opt-in and the sidebar item directly below **Firewall**. It is the only user-facing LuCI exit, and it is off until toggled on. Use it for third-party LuCI packages (Adblock Lean Plus, QoS-Ex, Darkmoon). Do not add other `/cgi-bin/luci` links.
- Keep LuCI libraries, rpcd methods, protocol support, or package backends only where MilkFlint still needs them internally. Do not remove backend packages until their runtime/API role is understood; remove or redirect user-facing LuCI routes only after native MilkFlint replacements preserve required behavior.
- Planned 1.8.1 work: replace the Burrow LuCI link with a native MilkFlint page using the pinned Burrow `ubus` API for accounts, provider login, instances, status, apply/disconnect, and routing; add a native Dynamic DNS manager; complete the remaining firewall and Wi-Fi advanced workflows; add native backup restore; remove the global LuCI links and eliminate all other user-facing LuCI exits.
- Burrow settings must be changed through Burrow's API, not direct writes to `/etc/config/burrow`, network, firewall, or DHCP. Burrow owns credential flows and safe updates to its stamped routing objects.
- The 1.8 UI audit found LuCI links in the sidebar, login page, Burrow and DDNS pages, firewall zones, performance tuning, Wi-Fi driver/band settings, and backup restore. Search the UI source for `/cgi-bin/luci` before claiming the no-LuCI goal is complete.
- Minor registry cleanup noted for follow-up: `dynamic-dns` is duplicated in `milkflint/ui/src/features/ids.ts`; `features/ssh` contains panels used by Router Access and is not a standalone feature page.
