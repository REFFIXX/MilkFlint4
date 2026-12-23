# MilkFlint4 3.2.2

OpenWrt `main` · kernel **6.18** · GL.iNet GL-BE14000 (Flint 4) only · **Monokai milk** theme.

## Highlights

- **Fixes Live traffic freezing the entire admin panel (P0 hotfix)**
  - **Root cause:** `package/milkflint/milkflint-ui/files/features/traffic-flow/rpcd.uc` called `bus?.call('iwinfo', 'info', { device: ifname })` inside `rpcd`. Because `rpcd-mod-iwinfo` and `rpcd-mod-ucode` share the single-threaded `rpcd` event loop, that synchronous self-call deadlocked `rpcd` across every browser and tab until the libubus timeout elapsed per AP interface (leaving **Live traffic** stuck on its loading skeleton and the whole admin panel unresponsive).
  - **Fix:** Reads live Wi-Fi interface frequencies directly in-kernel via `nl80211` (`NL80211_CMD_GET_INTERFACE`), matching `test-bench/rpcd.uc` — zero `ubus` self-call, zero `rpcd` deadlock. Streams `/proc/net/nf_conntrack` line-by-line instead of loading/splitting the whole table, negative-caches GeoIP misses and writes the cache only when dirty (reusing one cache read per poll), wraps `flint4-geoip`, `tc`, and `log-viewer-query` in `timeout 2`, raises `PROBES_TTL` from `5` s to `10` s, and fixes `TimelineStrip` scaling so the Probes line never clips above the SVG.
  - **Guardrail:** Adds `check_rpcd_no_self_call()` to `scripts/check-milkflint.py`, failing CI if any `rpcd.uc` plugin or shared `/bin/*.uc` helper calls an `rpcd`-owned ubus object (`iwinfo`, `file`, `uci`, `session`, `luci`, `luci-rpc`, `rc`, `milkflint`, or `milkflint.*`) directly, via `ubus_call()`, or via shell `ubus call`.
- **Dedicated IoT Wi-Fi page & clearer VLAN badges (config-safe)**
  - Adds a dedicated **Wi-Fi → IoT Wi-Fi** (`#/wifi-iot`) page for smart-home networks (`Smart home` / `IoT` defaults: 2.4 GHz, WPA2-only, devices allowed to talk to each other, 12-hour lease), keeping **Wi-Fi → Guest Wi-Fi** (`#/wifi-guest`) focused on visitor networks.
  - Updates **VLANs & ports** cards so networks labelled `Smart home` / `IoT` display an **IoT / Smart home** badge and link straight to **IoT Wi-Fi** (while visitor networks link to **Guest Wi-Fi**).
  - Keeps existing OpenWrt bridge names (`br-guest`, `br-guest2`, `br-guest3`) intact so live smart-home devices, DHCP pools, firewall zones, SQM queues, and VPN policy rules stay working across keep-settings upgrades with zero drop.

## Held packages & driver firmware

- No changes to held core packages (`mt76`, `hostapd`, `netifd`, `uci`, `ubus`, `procd`, `iwinfo`, `ustream-ssl`) or firmware blobs.

## Upgrade notes

- **Keep settings: ON** when upgrading from **2.0.0** through **3.2.1**.
- **Keep settings: OFF** (`sysupgrade -n`) when coming from GL.iNet stock, official OpenWrt, or MilkFlint4 `1.x`.

## On-router checks

- A wired device and a phone both show online.
- The WAN link is up.
- Settings from the previous version are still there.
- Open **Speed & latency → Live traffic** and confirm the page loads immediately with live telemetry while other admin tabs remain responsive.
- Open **Network → VLANs & ports** and confirm a network named `Smart home` displays the **IoT / Smart home** badge.
