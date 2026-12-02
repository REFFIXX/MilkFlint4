# MilkFlint4 1.10

MilkFlint4 1.10 is a major feature release for the **GL.iNet GL-BE14000 (Flint 4)** built on **MilkFlint4 1.8** and kernel **6.18**. It introduces **Native Content Filtering & Parental Controls** without sacrificing multi-gig hardware acceleration, brings VPN, Network Diagnostics, Wi-Fi Health, Dynamic DNS, and Firewall previews fully into the native **Monokai dark** interface, and polishes the UI all the way up to **4K monitors**.

> **Safe upgrade:** Upgrading from **MilkFlint4 1.8** preserves your existing settings, Wi-Fi config, and Device Control people/groups automatically.

---

## What’s New

### Content Filtering & Parental Controls
Keep your network safe and manage kids’ apps without slowing down your connection.
- **Full 10G & Wi-Fi Speed:** Unlike DPI-based filtering that turns off hardware acceleration, MilkFlint filters at the DNS and firewall level so your 10G wired and Wi-Fi 7 hardware offload stays active at full speed.
- **One-Click Protection Presets:** Pick **Off**, **Safe**, **Family**, or **Strict**, or fine-tune Adult content, Malware & phishing, Ads & trackers, and **SafeSearch / YouTube Restricted Mode** across Google, YouTube, Bing, DuckDuckGo, Pixabay, and Yandex.
- **Categories & 100+ Apps:** Block entire categories (Social media, Games, Streaming & video, Shopping, Gambling, Chat & messaging, Dating) or search and toggle individual apps like TikTok, Roblox, YouTube, Instagram, Discord, Steam, and Netflix.
- **Per-Person Profiles & Timed App Breaks:** Uses the same people and devices already set up in **Device Control**—no duplicate lists. Give each person their own rules and set scheduled **Timed app breaks** separate from bedtime internet pauses.
- **Custom Rules, Live Tester & Activity Feed:** Add custom allow/block domains, test any website before saving, and review blocked requests per person with one-click **Allow for person** or **Allow everywhere**.
- **Anti-Bypass Protection & Blocklists:** Prevent devices from sneaking around filters with transparent DNS intercept, encrypted DNS (DoT/DoQ/DoH) blocking, Firefox Auto-DoH & Apple iCloud Private Relay controls, and curated HaGeZi category blocklists with one-click updates.

### Built-In VPN (Burrow)
- Configure VPN tunnels completely inside MilkFlint—choose exit/entry locations, multi-hop mode, routed networks, kill switch, custom DNS, IPv6 policy, rotation, and automatic watchdog recovery.
- Includes secure **Proton sign-in with 2FA** handled directly in your browser so your password is never sent in plain text to the router.

### Network Diagnostics
- Built-in **Ping**, **Traceroute**, **DNS lookup**, and **Route lookup** tools right under **Network**.
- Live **WAN, Gateway, Internet, and DNS health checks** alongside searchable IPv4/IPv6 connected devices (neighbour table) and routing tables—available in both Router and Access Point modes.

### Wi-Fi Health
- See all connected Wi-Fi clients ranked weakest-signal first with plain-language link quality ratings, signal strength, and troubleshooting tips.
- View roaming (802.11r/k/v), band steering, mesh peer status, and a readable event feed explaining roaming handoffs, disconnects, and DFS radar events in plain English.

### Firewall & Port Forward Preview
- Before saving any firewall rule or port forward, a live **Change preview** card explains in plain language what the rule allows, blocks, or exposes to the internet—with clear warnings for risky setups and a before/after summary when editing.

### UPnP with Full IPv6 Support
- View and manage **IPv6 pinholes** alongside IPv4 port mappings, clear all active mappings together in one click, and keep UPnP **off by default** with **Secure Mode on** for safety.

### Dynamic DNS, Cleaner Menus & 4K Monokai Polish
- Manage **Dynamic DNS** and **backup restores** natively in MilkFlint.
- Everything now lives inside MilkFlint’s **Monokai dark** interface—no more bouncing out to legacy router menus.
- Improved menu organization, better Access Point mode controls, updated search keywords, and crisp responsive scaling for **QHD and 4K displays**.

### Security & Stability
- Includes the latest compatible **OpenWrt 25.12.6** web server and DNS security fixes.
- Keeps all Flint 4 10G, Wi-Fi 7, and wireless driver tuning untouched and preserves every stability fix from 1.8.

---

## Upgrade Files

- **Keep settings (Sysupgrade):** `milkflint4-1.10-*-glinet_gl-be14000-squashfs-sysupgrade.bin`
- **Fresh install (Factory):** `milkflint4-1.10-*-glinet_gl-be14000-squashfs-factory.bin`

Verify the published SHA-256 checksum for your chosen file before flashing.
