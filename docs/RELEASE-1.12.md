# MilkFlint4 1.12

MilkFlint4 1.12 is a major feature and driver refresh release for the **GL.iNet GL-BE14000 (Flint 4)**. You can keep your existing settings when upgrading from **1.11.1**, **1.11.0**, **1.10.x**, or **1.8**.

## What’s New

### Front-Panel Touchscreen UI (Monokai Milk)
- **Interactive touchscreen interface** — Replaced the static boot splash with OpenWrt’s native GL.iNet panel controller, styled in **Monokai milk** to match the web UI.
- **Redesigned LCD Setup** — Configure brightness, screen sleep timeout, auto-lock, 24-hour clock format, temperature units, and optional weather coordinates directly from **System → LCD Setup**, plus wake, blank, or return the screen to idle on demand or on a schedule.

### Refreshed Wi-Fi Drivers & Hardware Offload Stability
- **Updated Wi-Fi driver baseline** — Refreshed the MediaTek `mt76` and `mac80211` driver stack to OpenWrt’s newer upstream baseline, bringing MT7996 stability and group-frame replay-check fixes.
- **WED is now opt-in** — Wireless Ethernet Dispatch (WED) is off on first boot by default to prevent potential UDP packet duplication under load, and can be enabled anytime in **Performance Tuning**.

### Burrow VPN Upgrades & IVPN Sign-In
- **ProtonVPN login & session fixes** — Updated Burrow to **v0.2.2**, fixing ProtonVPN login and session refresh handling.
- **New IVPN provider** — Sign in directly with your IVPN Account ID (including optional two-factor authentication) alongside ProtonVPN, Mullvad, NordVPN, and generic WireGuard, with support for MultiHop and AntiTracker DNS.

### Native Multi-WAN & Built-in GRE Tunneling
- **Multi-WAN failover & load balancing** — Added a native **Network → Multi-WAN** page backed by `mwan3` to manage WAN interfaces, health tracking, traffic policies, and failover rules (disabled by default on first boot so single-WAN setups have zero overhead).
- **GRE tunneling** — Added built-in `gre`, `gretap`, `grev6`, and `grev6tap` protocol support and configuration in **Network → Interfaces & devices**.

### Included Fix from 1.11.1
- **banIP after VPN removal** — Removing a WireGuard VPN now clears its `wg_out` interface from banIP’s saved IPv4 and IPv6 WAN selections and restarts banIP automatically when enabled, preventing banIP from stopping after VPN removal.
