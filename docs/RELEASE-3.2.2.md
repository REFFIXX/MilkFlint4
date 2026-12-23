# MilkFlint4 3.2.2

OpenWrt `main` · kernel **6.18** · GL.iNet GL-BE14000 (Flint 4) only · **Monokai milk** theme.

## Highlights

- **Fixes Live traffic freezing the entire admin panel (P0 hotfix)**
  - **Root cause:** `package/milkflint/milkflint-ui/files/features/traffic-flow/rpcd.uc` called `bus?.call('iwinfo', 'info', { device: ifname })` inside `rpcd`. Because `rpcd-mod-iwinfo` and `rpcd-mod-ucode` share the single-threaded `rpcd` event loop, that synchronous self-call deadlocked `rpcd` across every browser and tab until the libubus timeout elapsed per AP interface (leaving **Live traffic** stuck on its loading skeleton and the whole admin panel unresponsive).
  - **Fix:** Reads live Wi-Fi interface frequencies directly in-kernel via `nl80211` (`NL80211_CMD_GET_INTERFACE`), matching `test-bench/rpcd.uc` — zero `ubus` self-call, zero `rpcd` deadlock. Also raises `PROBES_TTL` from `5` s to `10` s to keep fast `1.5s` polling gentle.
  - **Guardrail:** Adds `check_rpcd_no_self_call()` to `scripts/check-milkflint.py`, failing CI if any `rpcd.uc` plugin calls an `rpcd`-owned ubus object (`iwinfo`, `file`, `uci`, `session`, `luci`, `luci-rpc`, `milkflint`, or `milkflint.*`).
- **Clearer Guest & IoT Wi-Fi naming and VLAN badges (config-safe)**
  - Renames the **Guest Wi-Fi** page, sidebar entry, widget, and firewall owner label to **Guest & IoT Wi-Fi** (keeping the `#/wifi-guest` URL intact).
  - Adds per-row **IoT / Smart home** vs **Guest** badges in **Guest & IoT Wi-Fi** and updates **VLANs & ports** cards so networks labelled `Smart home` / `IoT` display an **IoT / Smart home** badge instead of **Guest Wi-Fi**.
  - Keeps existing OpenWrt bridge names (`br-guest`, `br-guest2`, `br-guest3`) unchanged in this hotfix so live smart-home devices, DHCP pools, firewall zones, SQM queues, and VPN policy rules stay intact across keep-settings upgrades. A dedicated `br-iot` bridge / separate IoT page requires a full UCI migration and is deferred out of this hotfix.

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
