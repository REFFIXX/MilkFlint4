# MilkFlint4 1.14

MilkFlint4 1.14 is a major Wi-Fi 7, touchscreen UI, driver, and VPN release for the **GL.iNet GL-BE14000 (Flint 4)**. You can keep your existing settings when upgrading from **1.11.x**, **1.10.x**, or **1.8**.

## What’s New

### Wi-Fi 7 Multi-Link Operation (MLO)
- **Dedicated Multi-Link network on Networks & radios** — Enable one WPA3 Wi-Fi 7 network spanning multiple bands at once (5 + 6 GHz by default, 2.4 GHz optional). Wi-Fi 7 devices can use the links together while each band keeps its own network for older devices.
- **Keep radios active when per-band SSIDs are off** — You can switch off a band’s own network and the Multi-Link network keeps that band’s radio running.
- **Built-in guidance & QR code** — Shows a join QR code and warns when a linked 5 or 6 GHz band is set to automatic channel selection, which can stall Multi-Link startup on the Flint 4.
- **Preserves hand-made MLO setups** — Custom MLO configurations created over SSH are shown and edited in place, and turning MLO off preserves its network name and password.
- **Consistent MLO reporting across the UI** — Home, Clients, Device Control, and Wi-Fi Health count MLO devices once under “Multi-Link” instead of once per band; Wi-Fi Health no longer fails to load when an interface spans multiple radios; Guest Wi-Fi and Roaming (`802.11r/k/v`, `usteer`) skip MLO cleanly.

### Front-Panel Touchscreen UI (Monokai Milk)
- **Interactive touchscreen interface** — Replaced the static boot splash with OpenWrt’s native GL.iNet panel controller (`glinet-panel-ui`), styled in **Monokai milk** to match the web UI.
- **Redesigned LCD Setup** — Configure brightness, screen sleep timeout, auto-lock, 24-hour clock format, temperature units, and optional weather coordinates in **System → LCD Setup**, plus wake, blank, or return the screen to idle on demand or on a schedule.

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

## Known Limits (MLO)
- MLO in OpenWrt is still new on MT7996. If a device has trouble with the Multi-Link network, each band’s own network continues working normally.
- Live status and per-link client reporting for MLO are based on OpenWrt’s status structure and remain subject to hardware validation.
- A band running only its Multi-Link link (with its own network turned off) does not report channel/noise on Home or Wi-Fi Health and cannot be scanned on Wi-Fi Scan until its own network is enabled.
- A wireless interface listing multiple radios without `mlo` set appears as Multi-Link in the live numbers on **Networks & radios**.
