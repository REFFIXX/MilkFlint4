# MilkFlint4 3.1.0

**The biggest usability release yet for the GL.iNet GL-BE14000 (Flint 4)** on OpenWrt `main` / kernel **6.18**. MilkFlint4 **3.1.0** introduces a dedicated **VLANs & ports** page, unlocked user-controlled Wi-Fi transmit power (`mW`/`dBm`), a calmer **Monokai milk** Home layout, cleaner sidebar navigation, **TProxy / Socket / BBR** kernel modules, an upgraded **Performance tuning** page with honest live readback, smarter fresh-install defaults, and a **4-step First-Boot Setup Checklist** that asks you to pick your Wi-Fi country before going on air.

Coming from **2.0.0 through 3.0.0**, keep your settings.

> **Upgrade note:** On first boot after upgrading from 3.0.0, if `firewall.@defaults[0].flow_offloading` was unset, MilkFlint4 enables **software flow offloading** once (`flow_offloading=1`) while keeping **hardware offload** off (`flow_offloading_hw=0`) so Smart Queue still works cleanly whenever you enable it. Explicit user choices are never overridden. `kmod-tcp-bbr` ships **opt-in** — `cubic` stays the default until you switch it in **Performance tuning**.

The Wi-Fi driver (`mt76`), `cfg80211`/`regdb` regulatory enforcement, switches, and board firmware are the same stock OpenWrt `main` base as 3.0.0.

## Highlights

### Dedicated VLANs & ports (`#/vlans`)

- **Live 10-port Flint 4 socket strip (`01 SFP+`–`10 LAN 9`):** Follows the live Internet (WAN) port wherever you moved it on the **Internet** page — the active WAN port is automatically locked and removed from any custom or Guest bridge (both untagged and tagged `<port>.<vid>` entries) when you change WAN ports.
- **Dedicated bridges, zero `br-lan` surprises:** Each custom VLAN gets its own Linux bridge (`br-vlan<vid>`) with untagged access ports, optional 802.1Q tagged trunk ports (`<port>.<vid>`), Wi-Fi SSID bindings, a dedicated DHCP pool, and firewall toggles — including **Block WAN subnet** (blocks RFC1918 upstream access when double-NATed), **Isolate from other LANs**, **Block router admin access**, and **Internet access**.
- **Safety built in:** Prevents Main Network (`lan`) lockout both on quick-toggle saves and inside the **Edit Main Network** dialog, locks SSIDs on Main Network so they can't be orphaned, guards **Guest Wi-Fi** from direct deletion, blocks deletion of VLAN bridges with an active **Smart Queue**, preserves existing tagged/custom bridge entries verbatim, and validates contiguous masks, private IPv4 ranges, DHCP pool bounds, leading-zero VIDs, reserved trunk tags, and live WAN subnet overlaps.
- **Quick access:** Placed right after **LAN** in the sidebar, with a direct link from the **LAN** page header.

### Wi-Fi Transmit Power (`mW` / `dBm`) & Country Confirmation

- **Full `1–30 dBm` (`1–1000 mW`) picker** per band (extending automatically if `iwinfo` reports higher), with clear `· above country limit` indicators across **all** channels (including DFS-excluded channels and conservative `auto` limits), a clear disclaimer that radio settings are the user's responsibility, and no clearing when switching channels.
- **Stock `cfg80211` / `regdb` / `mt76`:** Regulatory ceiling enforcement stays unmodified in OpenWrt so future Flint 4 driver updates stay clean.
- **Explicit country confirmation on fresh install:** **Networks & radios** prompts you to select or **Confirm** your Wi-Fi country before turning Wi-Fi on, instead of silently saving the `GB` bootstrap default on unrelated edits.

### Calmer Monokai milk Home & Cleaner Menu

- **Streamlined 7-widget Home grid:** Tighter, zero-gap Monokai milk default layout across 4-column, 2-column, and 1-column screens — `Responsiveness`, `Internet`, `Wi-Fi`, `Devices`, `Throughput`, `Busiest devices`, and `Smart Queue`.
- **Reorganized sidebar (all `#/<id>` URLs preserved):**
  - **System:** `Router access`
  - **Security:** `Dynamic DNS`
  - **Speed & diagnostics:** `Network diagnostics`
  - **Advanced:** `Router / AP mode`, `Network devices`, `Schedules`, `Startup`
  - **Logs:** `Firewall log` now lives under **Logs → Firewall** (linked directly from the **Firewall** page header; `#/firewall-log` remains accessible)
- **4-step First-Boot Setup Checklist:** Non-intrusive Home guide on clean installs (**1. Admin password** → **2. Name & time zone** → **3. Internet link** → **4. Wi-Fi country & bands**; adapts to 3 steps in AP mode), automatically hiding the duplicate `SetupNote` while visible and supporting dismissal.

### TProxy, Socket & BBR Kernel Modules

- **TProxy, Socket & BBR Kernel Modules:** Added `CONFIG_PACKAGE_kmod-nft-tproxy=y`, `CONFIG_PACKAGE_kmod-nft-socket=y`, and `CONFIG_PACKAGE_kmod-tcp-bbr=y` matched directly to this image's kernel **6.18** so third-party transparent proxy / VPN tools (such as Tachyon) and BBR work natively without snapshot `kmod-*` mismatches (verified in the firmware CI rootfs check).
- Tachyon itself is **not** bundled; users can install it separately.
- **Truly opt-in BBR:** Writes `/etc/sysctl.d/99-milkflint-tuning.conf` (default `cubic`, updated whenever you switch in **Performance tuning**) so `kmod-tcp-bbr`'s `/etc/sysctl.d/12-tcp-bbr.conf` never flips TCP congestion control to `bbr` at `S11sysctl` or on `sysctl restart` before you opt in.

### Performance Tuning & Honest Controls

- **Live readback & partial-failure warnings:** `milkflint.tuning` verifies `system(...) == 0` and live `/proc`/`/sys` readbacks before committing UCI, and surfaces any `warnings` clearly on the page instead of pretending a setting applied.
- **Safe `conntrack_max` Auto reset:** Saves the kernel's initial `nf_conntrack_max` to `/tmp/milkflint-conntrack-default` at boot so resetting to **Auto** restores the real default immediately, and omitting `conntrackSetting` is a true no-op.
- **Smarter fresh-install defaults:** Once-only `flow_offloading=1` (with `flow_offloading_hw=0`) on fresh installs, while preserving every explicit user choice across upgrades.
- **Non-preset values preserved:** Custom `conntrack_max` values stay selectable as a custom entry instead of being silently overwritten.

## Deep Audit Fixes Included

- **Firmware upgrades & sysupgrade safety:** Migrated `mwan3` initialization to a UCI one-shot marker (`milkflint.defaults.mwan3_off`) so keep-settings upgrades never disable active Multi-WAN; added one-shot markers to `wifi/uci-defaults` (so "Allow DFS channels" is never clobbered) and `usb-share/uci-defaults` (so LuCI-enabled Samba/NFS/wsdd2 stay on).
- **AP mode & VLAN safety:** `mode-switch` now snapshots and disables non-`lan` DHCP pools (custom VLANs) in AP mode and restores them when switching back to router mode; `deleteVlanChanges()` detaches only the deleted VLAN when a firewall zone is shared; `portRoleChanges()` sets `bridge_empty='1'` if moving WAN empties a pre-existing bridge.
- **Backend hygiene & live honesty:** Replaced `conntrackSetting: null` with explicit `setConntrack` flag and gated `governor`/`tcpCc`/`conntrack` writes in `tuning/page.tsx`; cleared stale `milkflint.sqm.hw_was` when flow/hardware offload is turned off; fixed `packages/rpcd.uc` watchdog + `exec` + head-truncated search; guarded `popen()` in `wifi/rpcd.uc` and `radar-scan/rpcd.uc`; fixed `network-diagnostics` `nslookup` route fallback (skipping `Server: 127.0.0.1`), `mask_text()` IPv6 redaction, and `exec` inside timeout subshell; enforced exit-code checks in `usb-share/rpcd.uc` and `luci-access/rpcd.uc`; tightened `0o700`/`0o600` permissions in `adguardhome/rpcd.uc` and `ssh/rpcd.uc`; guarded `agh.bcrypt()` against `null` API key.
- **VLANs & DNS:** List-form `ipaddr` support (Guest Wi-Fi), `wanZone` lookup in `Block WAN subnet` detection, SSID grouping by `(ssid, network)` so duplicate SSID names never collide, non-contiguous netmask & public IP rejection, DHCP pool overflow validation, shared firewall zone `network` preservation, `guest_dhcp`/`guest_dns` rule reuse, `guest_network` metadata type compatibility, tagged trunk preservation when toggling untagged ports, separate `useApply` for the VLAN dialog (with inline rollback errors), `dest` redirect cleanup on delete, DNS page preservation of custom VLAN DNS intercepts (`milkflint_dns_intercept_vlan*`), and Firewall attribution (`managerOf`) for VLAN and custom intercept sections.
- **Wi-Fi radio card & `twt` scoping:** Guards `NaN mW` when saved power is unset/invalid, checks the full channel list for regulatory warnings, and scopes `twt` debugfs station/capable counts to the queried radio on multi-radio `phy0`.
- **AdGuard Home `1.0.3`:** Picks up today's upstream `openwrt/packages` security update (`37f0606f`, fixes `GHSA-m4q5-2f42-6fcx`).
- **Remaining low-priority hardening:** Added `milkflint-luci-access` boot init (`START=98`) to enforce/re-arm `milkflint.luci.until` across reboots, `NaN` guards on `banip/rpcd.uc` `survey`/`drops`/`log` bounds, and custom-VLAN DNS intercept detection/enabling in `content-filtering/api.ts`.

## On the router

- A wired device and a phone both show online.
- The WAN link is up.
- **VLANs & ports** shows all 10 Flint 4 sockets with the live WAN port locked; moving the WAN port on **Internet** clears it from any custom VLAN bridge.
- On a clean install, **Home** shows the calm 7-widget grid and 4-step Setup Checklist, and **Networks & radios** asks you to confirm your Wi-Fi country before turning Wi-Fi on.
- **Performance tuning** reports live values accurately; **TCP congestion control** starts on `cubic` and switches cleanly to `bbr` when selected.
- `apk` / nftables sees `kmod-nft-tproxy`, `kmod-nft-socket`, and `kmod-tcp-bbr` matching kernel 6.18.
- Settings from the previous version are still there.
