# MilkFlint4 1.10.1

MilkFlint4 **1.10.1** is a focused bug-fix and performance release for the **GL.iNet GL-BE14000 (Flint 4)**. Every feature page, background router service, and the **Monokai dark** interface was audited end to end to fix real-world bugs and make the web interface noticeably faster and smoother.

> **Safe upgrade:** Upgrading from **MilkFlint4 1.10** or **1.8** with **Keep settings** preserves your Wi-Fi configuration, VPN setup, notifications, Device Control people, and Content Filtering profiles automatically.

---

## Bug Fixes

### Content Filtering & AdGuard Home
- **Eliminated unnecessary flash writes:** AdGuard Home client settings are now compared cleanly instead of re-saving every 10 seconds when nothing changed.
- **Turned-off state stays off:** Turning Content Filtering off now reliably clears global AdGuard filtering, SafeSearch, and parental protections instead of leaving previous rules active.
- **Custom blocklists & domains work independently:** AdGuard filtering stays active when you enable category blocklists or custom block rules even if general ad blocking is turned off.
- **Quick Allow / Quick Block preserves protections:** Using one-click **Allow for person** or **Block** from the activity feed now keeps existing default protections and enables parental filtering cleanly for newly added people.
- **Ecosia SafeSearch support:** Enabled and enforced **Ecosia** alongside Google, YouTube, Bing, DuckDuckGo, Pixabay, and Yandex.
- **Accurate weekly schedules:** Timed app breaks now map Sunday–Saturday in the exact order AdGuard Home expects.
- **Clean reloads without interrupting VPN DNS:** Saving Content Filtering changes now refreshes only Content Filtering without accidentally restarting your VPN DNS proxy.

### Built-In VPN & Routing
- **Clean Burrow VPN forms & comma lists:** Fixed multi-column form alignment, typed comma-separated lists (exit/entry locations and subnets), validation error reporting on account login and instance changes, and added an in-app confirmation modal when removing a VPN tunnel or account.
- **Dead-tunnel kill switch cleanup:** WireGuard dead-tunnel routing rules now clean up reliably without leaving duplicate bypass rules behind.

### DNS, Dynamic DNS & Network Tools
- **Dynamic DNS reliability:** Fixed saved Dynamic DNS services failing to load cleanly, restored the 10-minute default check interval (5–1440 minutes), improved Cloudflare `host@zone` lookups, and fixed form label click focus.
- **DNS Lookup MX records:** Fixed Network Diagnostics **MX** mail server queries displaying clean priority + hostname results.
- **Notification persistence:** Saving push notification settings (including disabling push alerts and clearing tokens safely) now persists properly across page reloads and sysupgrades.

### Wi-Fi, Roaming, Mesh & Hardware
- **Wi-Fi Roaming & Health accuracy:** Fixed reading and toggling roaming (`usteer`) settings (including migrating legacy setups automatically), accurate neighboring AP counts, and summed Wi-Fi roaming handoff statistics.
- **Wi-Fi Mesh & Radar protection:** Fresh firmware installs respect initial mesh setup defaults safely across reboots, and radar event monitoring starts reliably at boot.
- **Hardware Acceleration & Startup accuracy:** Fixed hardware offload/WED detection on wireless interfaces, Startup service status reporting, IPv6 ULA prefix clearing, SSH key error states, and Mesh setting resets.
- **Front-panel LCD efficiency:** Fixed an idle-mode CPU loop when slideshow mode is off, and scoped WAN IP detection strictly to the active WAN interface.
- **Sysupgrade safety:** Notification settings and Device Control assignments are now preserved automatically across firmware upgrades.

---

## Monokai Dark & UI Performance

- **Smaller, faster UI bundle:** Removed ~25 KB of redundant theme CSS fallbacks and consolidated dozens of tiny JavaScript chunks so the router’s HTTP/1.1 web server serves pages with far fewer requests.
- **Zero-flash Monokai dark boot:** Pre-renders the Monokai dark background before stylesheets finish loading, strips unnecessary modulepreload clutter, and loads live router state in parallel with the app bundle.
- **Lighter background polling & scrolling:** Smarter tab-visibility polling, cached number/byte formatters, lighter dashboard cards, and snappier canvas chart rendering and log filtering.
- **Ordered LCD slideshow preview:** Preserved custom slide ordering consistently across the LCD Setup controls, live preview, and slide indicator dots.

---

## Upgrade Files

- **Keep settings (Sysupgrade):** `milkflint4-1.10.1-*-glinet_gl-be14000-squashfs-sysupgrade.bin`
- **Fresh install (Factory):** `milkflint4-1.10.1-*-glinet_gl-be14000-squashfs-factory.bin`

Verify the published SHA-256 checksum for your chosen file before flashing.
