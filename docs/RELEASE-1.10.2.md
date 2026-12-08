# MilkFlint4 1.10.2

MilkFlint4 **1.10.2** fixes critical boot/runtime issues reported in **1.10** and **1.10.1** (front-panel LCD initialization, Startup page CPU freezes, and false permission errors) while bringing full advanced network and system configuration directly into the **Monokai dark** interface.

> **Safe upgrade:** Upgrading from **MilkFlint4 1.10.1**, **1.10**, or **1.8** with **Keep settings** preserves your existing Wi-Fi configuration, custom MAC overrides, VPN setup, notifications, Device Control people, and Content Filtering profiles automatically.

---

## Bug Fixes

- **Front-panel LCD fixed:** Resolved a display driver dependency issue that prevented the Flint 4 front-panel screen from initializing at boot. The screen now wakes up reliably with the MilkFlint4 boot splash and slideshow, and **LCD Setup** reports live panel connection and service status directly in the interface.
- **Startup page CPU freeze fixed:** Rewrote service status inspection on **System → Startup** so loading the page no longer spawns dozens of sequential checks or spikes the router’s CPU to 100%. The page now opens quickly without stuttering or freezing router traffic.
- **Accurate error reporting (no more false “permissionDenied” messages):** Fixed an issue where missing or unavailable router services (for example on **Notifications** or **Startup**) were mislabeled as permission errors instead of clear status messages.
- **Faster LCD Setup reloads:** Reloading the front-panel service from the UI no longer stalls on long boot wait timers.

---

## New Native Network & System Controls

Advanced OpenWrt router settings are now built straight into MilkFlint4’s Monokai dark interface — with Command Palette (`Ctrl+K` / `Cmd+K`) search and inline **Why?** help hints:

- **WAN MAC address cloning, MTU & DHCP hostname (`Internet`):** Clone, randomize, or reset your WAN MAC address, set a custom WAN MTU, and configure the DHCP hostname sent to your ISP.
- **Wi-Fi custom BSSID (`Wi-Fi → Networks & radios`):** Set, randomize, or reset a custom MAC address (BSSID) per wireless network, with unicast MAC validation.
- **Interfaces & devices (`Network → Interfaces & devices`):** View live Ethernet ports, switch ports, bridges, and VLAN devices; configure MAC overrides, MTU, IPv6 toggle, promiscuous mode, TX queue length, bridge ports/STP/IGMP snooping, 802.1q / 802.1ad QinQ VLANs, and MACVLAN interfaces; plus edit protocols and run live **Up / Down / Renew / Restart** interface actions.
- **Static routes (`Network → Static routes`):** Create, edit, toggle, and remove custom IPv4 and IPv6 static routes across your router interfaces.
- **Process signals (`Processes`):** Expand any running program in the live Processes sheet to send **Reload (HUP)**, **Terminate (TERM)**, or **Kill (KILL)** signals safely with inline confirmation.
- **Installed packages (`System → About this router`):** Searchable table showing every installed firmware package with version and installed size.

---

## Upgrade Files

- **Keep settings (Sysupgrade):** `milkflint4-1.10.2-*-glinet_gl-be14000-squashfs-sysupgrade.bin`
- **Fresh install (Factory):** `milkflint4-1.10.2-*-glinet_gl-be14000-squashfs-factory.bin`

Verify the published SHA-256 checksum for your chosen file before flashing.
