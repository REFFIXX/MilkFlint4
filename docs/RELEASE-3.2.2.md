# MilkFlint4 3.2.2

OpenWrt `main` · kernel **6.18** · GL.iNet GL-BE14000 (Flint 4) only · **Monokai milk** theme.

## Highlights

- **Fixes Live traffic freezing the entire admin panel (P0 hotfix)**
  - **Root cause:** `package/milkflint/milkflint-ui/files/features/traffic-flow/rpcd.uc` called `bus?.call('iwinfo', 'info', { device: ifname })` inside `rpcd`. Because `rpcd-mod-iwinfo` and `rpcd-mod-ucode` share the single-threaded `rpcd` event loop, that synchronous self-call deadlocked `rpcd` across every browser and tab until the libubus timeout elapsed per AP interface (leaving **Live traffic** stuck on its loading skeleton and the whole admin panel unresponsive).
  - **Fix:** Reads live Wi-Fi interface frequencies directly in-kernel via `nl80211` (`NL80211_CMD_GET_INTERFACE`), matching `test-bench/rpcd.uc` — zero `ubus` self-call, zero `rpcd` deadlock. Streams `/proc/net/nf_conntrack` line-by-line (fixing ucode's `""` EOF return), trims GeoIP caches in-place, negative-caches transient GeoIP failures for 5 min (vs 6 h), fixes IPv4-mapped/ULA `is_private_ip()` checks and backward clock jumps, wraps `flint4-geoip`, `tc`, and `log-viewer-query` in `timeout 2`, raises `PROBES_TTL` from `5` s to `10` s, and fixes `TimelineStrip` scaling so the Probes line never clips above the SVG.
  - **Guardrail:** Adds `check_rpcd_no_self_call()` to `scripts/check-milkflint.py`, failing CI if any `rpcd.uc` plugin or shared `/bin/*.uc` helper calls an `rpcd`-owned ubus object (`iwinfo`, `file`, `uci`, `session`, `luci`, `luci-rpc`, `rc`, `milkflint`, or `milkflint.*`) directly, via `ubus_call()`, or via shell `ubus call`.
- **Dedicated IoT Wi-Fi page & clearer VLAN badges (config-safe)**
  - Adds a dedicated **Wi-Fi → IoT Wi-Fi** (`#/wifi-iot`) page for smart-home networks (`Smart home` / `IoT` defaults: 2.4 GHz, WPA2-only, devices allowed to talk to each other, 12-hour lease), keeping **Wi-Fi → Guest Wi-Fi** (`#/wifi-guest`) focused on visitor networks.
  - Updates **VLANs & ports** cards so networks labelled `Smart home` / `IoT` display an **IoT / Smart home** badge and link straight to **IoT Wi-Fi** (while visitor networks link to **Guest Wi-Fi**).
  - Keeps existing OpenWrt bridge names (`br-guest`, `br-guest2`, `br-guest3`) intact so live smart-home devices, DHCP pools, firewall zones, SQM queues, and VPN policy rules stay working across keep-settings upgrades with zero drop.

- **Pre-release deep debug & edge-case fixes**
  - **Backend & init:** `usb-share` validates `sambashare` type before edit/delete and stops sharing services before `umount`; `firewall-log` writes `maxmind.key` atomically (`0o600`); `banip` locks `/etc/milkflint` to `0o700`; `adguardhome` fixes a non-POSIX regex; `radar-scan` honors early stop before bringing down 5 GHz and `radar-scan-watchdog` escalates to `kill -9`; `uci-defaults.sh` skips IPv6 RA defaults in AP mode and sets `ra_mininterval`/`ra_maxinterval` as a pair; `luci-access` init checks expiry in a 30 s loop so pre-NTP boots never stall auto-off.
  - **Networking & Wi-Fi:** `internet` restores cloned MAC and custom MTU when clearing a WAN VLAN and syncs SQM when adding a WAN VLAN; `wifi-iot` / `wifi-guest` persist `kind` (`visitors` / `devices`) on `milkflint.<id>` so renaming never jumps between pages and show a 3-slot limit notice; `ipv6` preserves custom `ra_mininterval`/`ra_maxinterval` values; `vlans` preserves multi-network `list network` entries on SSID moves; `mesh` validates empty Gate SSID and >63-character Gate keys.
  - **UI runtime & polish:** Dismissing `ApplyStatus` toasts no longer closes open dialogs or sheets (`data-apply-status` guard); `ubus` batched calls time out after 30 s; `proton-srp` resets failed script loads cleanly; `burrow-vpn` keeps last good session/settings on transient poll errors, adds a Cancel button while connecting, and guards empty numeric inputs; `network-devices` fixes busy button labels; `traffic-flow` fixes antipodal globe arcs, stops idle `rAF` loops when paused/reduced-motion, handles pointer cancellation, and adds filter `aria-label`s; `upgrade` and `backup-reset` add XHR timeout/abort handling; `startup` disables concurrent service actions; `notifications` validates ntfy topics; `dashboard` avoids caching transient fetch failures; `logs` stops polling when paused; `lcd-setup` runs `reloadLcd` inside `apply({ after })`.
  - **CI:** Fixes month-rollover calculation in `build-firmware.yml`, asserts `usr/bin/flint4-geoip` in rootfs, and extends the `distfeeds.list` check to both `burrow` and `logviewer`.

## Held packages & driver firmware

- Recorded non-security upstream `netifd` commit `58202c3dcd34f5dab9e9ecc60ef82adcbae29d36` (`interface-ip: report a route whose gateway changed`) in `milkflint/upstream-accepted.txt` (still held). No changes to other held core packages (`mt76`, `hostapd`, `uci`, `ubus`, `procd`, `iwinfo`, `ustream-ssl`) or firmware blobs.

## Upgrade notes

- **Keep settings: ON** when upgrading from **2.0.0** through **3.2.1**.
- **Keep settings: OFF** (`sysupgrade -n`) when coming from GL.iNet stock, official OpenWrt, or MilkFlint4 `1.x`.

## On-router checks

- A wired device and a phone both show online.
- The WAN link is up.
- Settings from the previous version are still there.
- Open **Speed & latency → Live traffic** and confirm the page loads immediately with live telemetry while other admin tabs remain responsive.
- Open **Network → VLANs & ports** and confirm a network named `Smart home` displays the **IoT / Smart home** badge.
