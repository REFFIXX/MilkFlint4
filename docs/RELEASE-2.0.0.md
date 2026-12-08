# MilkFlint4 2.0.0

MilkFlint4 2.0.0 is a clean rebase of MilkFlint4 onto stock upstream **OpenWrt `main`** (Linux kernel **6.18**) for the **GL.iNet GL-BE14000 (Flint 4)**.

> [!IMPORTANT]
> **Clean install required — do NOT keep settings.**
> When flashing `2.0.0` from any `1.x` build or stock firmware, uncheck **Keep settings** in the web UI (or pass `sysupgrade -n` on SSH). Existing `1.x` configs, SQM/tuning remnants, and migrated UCI state are not carried over.

## What changed in 2.0.0

- **Stock upstream OpenWrt `main` base**: Rebuilt directly on upstream OpenWrt `main` (`6ffeea6a00`) with stock kernel, `mt76`, `mac80211`, `hostapd`, `wifi-scripts`, `ucode`, and `glinet-panel-ui`.
- **No default SQM or kernel/hotplug/sysctl tweaks**: Removed `sqm-scripts`, `luci-app-sqm`, `milkflint-rtprio`, `CONFIG_ALL_KMODS`, custom compiler/kernel tuning flags, and boot-time hotplug/sysctl/CAKE overrides.
- **Monokai milk UI at first boot**: Served immediately at `/` (`/milkflint/`) after flash with `monokai-milk` as the default theme and legacy `/cgi-bin/luci` links redirected back into the native UI.

## Included feature stacks

1. **Firewall Previews & Diagnostics**: Plain-English firewall and port-forward change previews, Ping / Traceroute / DNS / Route lookup, `miniupnpd-nftables` (UPnP IPv6 pinholes), `nlbwmon`, DDNS (`ddns-scripts`), GRE, and Multi-WAN (`mwan3`).
2. **Wi-Fi Radar, Health & Mesh**: Polar nearby-network radar, 5 GHz DFS scanner, weakest-client ranking, 802.11r/k/v (`wpad-mbedtls` + `usteer`), and `mesh11sd` (quiet until configured).
3. **Persistent AdGuard Home**: Native AdGuard Home (`adguardhome`) with `/srv/adguardhome` persistence, `dnsproxy`, and `dnsmasq-full` (`nftset` domain bypass).
4. **Burrow VPN (latest upstream `v0.3.0` + `9b8b1bc`)**: Native Burrow ubus integration with **ProtonVPN** (updated Linux client version & SRP/2FA), **IVPN** (Account ID + 2FA, MultiHop, AntiTracker DNS), **Mullvad**, **NordVPN**, and generic WireGuard (`kmod-wireguard`, `wireguard-tools`).
5. **banIP Firewall & Feeds**: Kernel nftables IP blocking with live drop graphs, curated Threat/DoH/FireHOL/Bogon feeds, and automatic `wg_out` interface cleanup & restart after VPN removal.
6. **Monokai Touchscreen UI & LCD Setup**: Upstream `glinet-panel-ui` styled in the Monokai milk LVGL theme alongside **System → LCD Setup** and `milkflint4-lcd-control` (`lcd-ctl`) for brightness, sleep timeout, auto-lock, 24-hour clock, weather units/coordinates, and wake/blank/idle schedules.
