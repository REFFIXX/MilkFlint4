<p align="center">
  <img src="milkflint/logo.svg" width="140" alt="MilkFlint4 — four-facet flint, half full of milk">
</p>

<h1 align="center">MilkFlint4</h1>

<p align="center">
  <strong>OpenWrt that actually <em>feels</em> like a Flint 4</strong><br>
  <code>GL-BE14000</code> · MT7988A · <strong>kernel 6.18</strong> · Wi‑Fi 7 · 10G WAN · LCD that isn’t a blank stare
</p>

<p align="center">
  <a href="https://github.com/REFFIXX/MilkFlint4/releases"><img src="https://img.shields.io/badge/status-stable-a9dc76?style=flat-square&labelColor=2d2a2e" alt="stable"></a>
  <a href="https://github.com/REFFIXX/MilkFlint4/releases"><img src="https://img.shields.io/badge/kernel-6.18-78dce8?style=flat-square&labelColor=2d2a2e" alt="kernel 6.18"></a>
  <a href="https://github.com/REFFIXX/MilkFlint4/releases"><img src="https://img.shields.io/badge/roaming-802.11r%2Fk%2Fv-ff6188?style=flat-square&labelColor=2d2a2e" alt="Wi-Fi roaming"></a>
  <a href="https://github.com/REFFIXX/MilkFlint4/releases"><img src="https://img.shields.io/badge/mesh-802.11s-ab9df2?style=flat-square&labelColor=2d2a2e" alt="802.11s mesh"></a>
  <a href="https://github.com/REFFIXX/MilkFlint4/releases"><img src="https://img.shields.io/badge/theme-Monokai%20milk-fcfcfa?style=flat-square&labelColor=2d2a2e&color=ff6188" alt="Monokai milk"></a>
  <a href="https://github.com/REFFIXX/MilkFlint4/releases"><img src="https://img.shields.io/badge/LCD-logo%20on-ffd866?style=flat-square&labelColor=2d2a2e" alt="LCD splash"></a>
  <a href="https://openwrt.org"><img src="https://img.shields.io/badge/base-OpenWrt%20main-fc9867?style=flat-square&labelColor=2d2a2e" alt="OpenWrt main"></a>
</p>

---

If you’ve been waiting for OpenWrt on the **GL-BE14000** that doesn’t treat the box like a generic MT7988 brick — this is it.

**MilkFlint4** is everyday MilkFlint on Flint 4: live dashboard, content filtering & parental controls, Burrow VPN, Wi‑Fi 7, Wi‑Fi health, network diagnostics, Dynamic DNS, AdGuard Home, banIP, SQM, WireGuard, schedules, device control, themes, upgrade, Performance Tuning — on **OpenWrt main / kernel 6.18**, with MT7988 / MT7996 / YT9224 / RTL8261C wired in properly. The front-panel LCD lights up with the MilkFlint4 logo and **stays on**.

The look is ours: **Monokai milk** (soft charcoal / milk panels, pink `#ff6188`, cyan, green). Honey milk and friends live under **System → Themes**. Footstrap LuCI matches.

Keep a stock GL.iNet recovery image before you flash. Then grab a release, flash it, watch the pink **4** light up, and go break a speed test.

<h2><img src="https://img.shields.io/badge/%E2%97%8F-ff6188?style=flat-square" alt=""> Features</h2>

<table>
  <tr>
    <td width="50%" valign="top">
      <p><img src="milkflint/docs/readme/badges/feat-roaming.svg" alt="Wi-Fi roaming" height="22"></p>
      <p><b>Wi‑Fi → Wi‑Fi roaming</b><br>
      802.11r / k / v + <code>usteer</code>, shared mobility domain, “Why?” hints with recommended settings for multi‑AP handoff.</p>
    </td>
    <td width="50%" valign="top">
      <p><img src="milkflint/docs/readme/badges/feat-mesh.svg" alt="802.11s mesh" height="22"></p>
      <p><b>Wi‑Fi → Mesh</b><br>
      <code>mesh11sd</code> Main / peer roles, shared identity, live topology, first-boot script to deploy more OpenWrt <b>25.x</b> APs.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <p><img src="milkflint/docs/readme/badges/feat-monokai.svg" alt="Monokai milk" height="22"></p>
      <p>Soft charcoal / milk panels · pink / cyan / green · Honey milk, Plain milk, Moss, Minimamilk one click away · Footstrap LuCI.</p>
    </td>
    <td width="50%" valign="top">
      <p><img src="milkflint/docs/readme/badges/feat-lcd.svg" alt="LCD splash" height="22"></p>
      <p>MilkFlint4 logo on the 320×240 panel at boot — and it <b>stays on</b>. Pink <b>4</b> on the front like it owns the place.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <p><img src="milkflint/docs/readme/badges/feat-wifi7.svg" alt="Wi-Fi 7" height="22"></p>
      <p>MT7996 tri‑band · <b>WED</b> on by default · latency-first radio defaults · full MilkFlint Wi‑Fi / guests / schedules.</p>
    </td>
    <td width="50%" valign="top">
      <p><img src="milkflint/docs/readme/badges/feat-10g-sqm.svg" alt="10G + SQM" height="22"></p>
      <p>Real <code>wan</code> on RTL8261C · multi-queue CAKE · RSS · AdGuard Home, banIP, WireGuard, Performance Tuning.</p>
    </td>
  </tr>
</table>

<h2><img src="https://img.shields.io/badge/%E2%97%8F-ab9df2?style=flat-square" alt=""> Screenshots</h2>

<table>
  <tr>
    <td align="center" width="50%"><img src="milkflint/docs/readme/home-monokai-dark.png" width="480" alt="Home"><br><sub><b>Home</b></sub></td>
    <td align="center" width="50%"><img src="milkflint/docs/readme/themes-monokai-dark.png" width="480" alt="Themes"><br><sub><b>Themes</b> — Monokai milk</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="milkflint/docs/readme/content-filtering-monokai-dark.png" width="480" alt="Content filtering"><br><sub><b>Content filtering</b> — presets, apps &amp; per-person profiles</sub></td>
    <td align="center" width="50%"><img src="milkflint/docs/readme/burrow-vpn-monokai-dark.png" width="480" alt="Burrow VPN"><br><sub><b>Burrow VPN</b> — native provider tunnels</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="milkflint/docs/readme/network-diagnostics-monokai-dark.png" width="480" alt="Network diagnostics"><br><sub><b>Network diagnostics</b> — ping, trace, DNS &amp; live health</sub></td>
    <td align="center" width="50%"><img src="milkflint/docs/readme/wifi-health-monokai-dark.png" width="480" alt="Wi-Fi health"><br><sub><b>Wi‑Fi health</b> — link quality, roaming &amp; events</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="milkflint/docs/readme/firewall-preview-monokai-dark.png" width="480" alt="Firewall change preview"><br><sub><b>Firewall change preview</b> — exposure &amp; risk check</sub></td>
    <td align="center" width="50%"><img src="milkflint/docs/readme/upnp-monokai-dark.png" width="480" alt="UPnP"><br><sub><b>UPnP</b> — IPv4 mappings &amp; IPv6 PCP pinholes</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="milkflint/docs/readme/roaming-monokai-dark.png" width="480" alt="Wi-Fi roaming"><br><sub><b>Wi‑Fi roaming</b></sub></td>
    <td align="center" width="50%"><img src="milkflint/docs/readme/mesh-monokai-dark.png" width="480" alt="Mesh"><br><sub><b>Mesh</b></sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="milkflint/docs/readme/wifi-monokai-dark.png" width="480" alt="Networks & radios"><br><sub><b>Networks &amp; radios</b></sub></td>
    <td align="center" width="50%"><img src="milkflint/docs/readme/sqm-monokai-dark.png" width="480" alt="Smart Queue"><br><sub><b>Smart Queue</b></sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="milkflint/docs/readme/tuning-monokai-dark.png" width="480" alt="Performance tuning"><br><sub><b>Performance tuning</b></sub></td>
    <td align="center" width="50%"><img src="milkflint/docs/readme/firewall-monokai-dark.png" width="480" alt="Firewall"><br><sub><b>Firewall</b></sub></td>
  </tr>
</table>

More screenshots (light + dark): [`milkflint/docs/forum/`](milkflint/docs/forum/).

<h2><img src="https://img.shields.io/badge/%E2%97%8F-78dce8?style=flat-square" alt=""> Hardware</h2>

Not “it boots.” *Wired in properly* — MT7988 / MT7996 / YT9224 / RTL8261C treated as a Flint 4, not a generic brick.

<!-- Fixed-width SVG pills (shields.io sizes badges by text length) -->
<table>
  <tr>
    <td width="170" align="center" valign="middle"><img src="milkflint/docs/readme/badges/hw-10g-wan.svg" alt="10G WAN" height="22"></td>
    <td>RTL8261C — firmware load, soft-reset, USXGMII flap skip, MDIO 2.5 MHz, <code>eee-broken-*</code>, hotplug recovery</td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><img src="milkflint/docs/readme/badges/hw-wan-path.svg" alt="WAN path" height="22"></td>
    <td>Real <code>wan</code> — not Flint 2 <code>ports</code> / <code>eth1</code> cargo-cult</td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><img src="milkflint/docs/readme/badges/hw-wifi7.svg" alt="Wi-Fi 7" height="22"></td>
    <td>MT7996 tri-band · <b>WED</b> on by default (<code>mt7996e wed_enable=Y</code>)</td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><img src="milkflint/docs/readme/badges/hw-rss.svg" alt="RSS" height="22"></td>
    <td>Hardware RSS on <code>wan</code> (PDMA 0–3)</td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><img src="milkflint/docs/readme/badges/hw-panel.svg" alt="Panel" height="22"></td>
    <td>ST7789 + CST3530 — lit, driven, branded (logo stays after boot)</td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><img src="milkflint/docs/readme/badges/hw-fan.svg" alt="Fan" height="22"></td>
    <td>PWM from ~45 °C</td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><img src="milkflint/docs/readme/badges/hw-switch-phy.svg" alt="Switch / PHY" height="22"></td>
    <td>YT9224 + YT8824 · SFP+ present</td>
  </tr>
</table>

After a hard 10G PHY wedge: **power-cycle** (warm reboot is not enough). Upstream refs: openwrt#26690 / #26691.

<details>
<summary><b>Ports &amp; board</b></summary>

<br>

<table>
  <tr>
    <td width="170" align="center" valign="middle"><img src="milkflint/docs/readme/badges/hw-wan.svg" alt="WAN" height="22"></td>
    <td>10G RJ45 → <code>wan</code></td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><img src="milkflint/docs/readme/badges/hw-lan.svg" alt="LAN" height="22"></td>
    <td><code>lan2</code>–<code>lan5</code> (2.5G) · <code>lan6</code>–<code>lan9</code> (1G) · <code>sfp</code> (SFP+)</td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><img src="milkflint/docs/readme/badges/hw-soc.svg" alt="SoC" height="22"></td>
    <td>MT7988A (4× A73) · <b>kernel 6.18</b> · 2 GB DDR4 / eMMC</td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><img src="milkflint/docs/readme/badges/hw-console.svg" alt="Console" height="22"></td>
    <td><code>ttyS0</code> 115200 8N1</td>
  </tr>
</table>

</details>

<h2><img src="https://img.shields.io/badge/%E2%97%8F-a9dc76?style=flat-square" alt=""> What’s in the image</h2>

<table>
  <tr>
    <td width="170" align="center" valign="middle"><img src="milkflint/docs/readme/badges/img-ui.svg" alt="UI" height="22"></td>
    <td>100% native Monokai UI: live <b>Home</b>, Content filtering, Burrow VPN, Network diagnostics, Wi‑Fi health, Dynamic DNS, UPnP IPv6, Firewall preview, AdGuard Home, banIP, SQM, WireGuard, schedules, device control, themes, upgrade, Performance Tuning</td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><img src="milkflint/docs/readme/badges/img-roaming.svg" alt="Roaming" height="22"></td>
    <td><b>Wi‑Fi → Wi‑Fi roaming</b> — 802.11r/k/v + <code>usteer</code>, shared mobility domain, “Why?” recommended settings</td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><img src="milkflint/docs/readme/badges/img-mesh.svg" alt="Mesh" height="22"></td>
    <td><b>Wi‑Fi → Mesh</b> — <code>mesh11sd</code> Main/peer, shared identity, live topology, first-boot script for OpenWrt 25.x APs</td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><img src="milkflint/docs/readme/badges/img-theme.svg" alt="Theme" height="22"></td>
    <td><b>Monokai milk</b> default · Honey milk / Plain milk / Moss / Minimamilk · Footstrap LuCI</td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><img src="milkflint/docs/readme/badges/img-lcd.svg" alt="LCD" height="22"></td>
    <td>Boot splash paints the logo on the 320×240 panel and leaves it on</td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><img src="milkflint/docs/readme/badges/img-sqm-vpn.svg" alt="SQM / VPN" height="22"></td>
    <td>Multi-queue CAKE (1 Gbit Eth / 500 Mbit PPPoE) · queue-per-CPU IFBs · VPN <b>Use VPN’s DNS</b> · CAKE ECN/DSCP retry</td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><img src="milkflint/docs/readme/badges/img-wifi.svg" alt="Wi-Fi" height="22"></td>
    <td>UL MU-MIMO/OFDMA <b>off</b> (latency-first) · US country · 6 GHz PSC <b>37</b> · WED on · BE latency tweak on 5+6 GHz</td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><img src="milkflint/docs/readme/badges/img-steering.svg" alt="Steering" height="22"></td>
    <td>Hardware <b>RSS</b> on <code>wan</code> (PDMA 0–3) · multi-queue CAKE egress on <code>mtk_soc_eth</code></td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><img src="milkflint/docs/readme/badges/img-packages.svg" alt="Packages" height="22"></td>
    <td><code>wpad-mbedtls</code> · <code>usteer</code> · <code>mesh11sd</code> · full <code>CONFIG_ALL_KMODS</code> (don’t pull snapshot <code>kmod-*</code> from openwrt.org)</td>
  </tr>
</table>

#### Performance defaults

Seeded once by `99-milkflint4-flint4-perf`. Change later under **Performance Tuning** — edits stick.

- CPU governor: `performance`
- RSS forced · RX coalesce 20 µs
- Software + hardware flow offload + WED
- Large TCP buffers · high conntrack

#### What this is not

- Not stock GL.iNet UI / cloud stack
- Not Flint 2 with the labels swapped
- Not a **6.12** kernel driver tree — this is **6.18** + OpenWrt main `cake_mq` backports

## Add OpenWrt 25.x access points

MilkFlint4 ships **Wi‑Fi roaming** (802.11r/k/v + `usteer`) and **802.11s mesh** (`mesh11sd`) as first-class **Wi‑Fi** pages — with plain-language “Why?” help and recommended settings.

<p align="center">
  <img src="milkflint/docs/readme/roaming-monokai-dark.png" width="480" alt="Wi-Fi roaming">
  &nbsp;
  <img src="milkflint/docs/readme/mesh-monokai-dark.png" width="480" alt="Mesh">
</p>

Use other OpenWrt **25.12+** boxes as APs — same mobility domain for roaming, same mesh identity for backhaul.

1. Flash each AP with OpenWrt **25.12+** plus `mesh11sd` and full `wpad-mbedtls` (drop `wpad-basic-*`). Firmware Selector → customize packages, e.g. `-wpad-basic-mbedtls wpad-mbedtls mesh11sd ip-full vxlan`.
2. On the Flint 4 **Mesh** page, copy the **first-boot script** (same `auto_mesh_id` / gate SSID / key) and paste it into Firmware Selector’s “Script to run on first boot”, or run it once on a fresh AP.
3. Keep **`portal_detect=1`** on every node. One node with **WAN → ISP** becomes Main/portal; other nodes leave WAN unplugged and become peers. (Do not use `portal_detect=5` unless you need a VXLAN trunk peer.)
4. First-boot scripts start with **`auto_config=0`** (confidence test). After `mesh11sd status` looks healthy, set `auto_config=1` (or `mesh11sd auto_config enable`).
5. On every AP SSID used for clients: match the **mobility domain** and enable 802.11r/k/v; run `usteer` (or rely on the MilkFlint router + matching FT). Do **not** run dawn and usteer together.
6. Stuck? Check channel tracking, power-cycle a confidence-test peer, and don’t hand-edit wireless/network while mesh11sd auto-config owns the mesh.

<h2><img src="https://img.shields.io/badge/%E2%97%8F-ffd866?style=flat-square" alt=""> Releases</h2>

### 1.10.2

Fixes front-panel LCD boot initialization, Startup page CPU spikes, and false permission errors, plus brings full advanced OpenWrt network and system controls natively into the Monokai dark interface (keep settings from **1.10.1**, **1.10**, or **1.8**). See [`docs/RELEASE-1.10.2.md`](docs/RELEASE-1.10.2.md).

- **LCD, Startup & Error Fixes** — Fixed front-panel LCD driver initialization at boot with live panel status on **LCD Setup**, eliminated the 100% CPU freeze when opening **Startup**, and replaced misleading “permission denied” alerts when a backend service is unavailable
- **WAN & Wi-Fi MAC Customization** — Added MAC cloning/randomizer, custom MTU, and DHCP hostname on **Internet**, plus per-radio custom BSSID overrides on **Wi-Fi**
- **Interfaces, Devices & Static Routes** — New **Network → Interfaces & devices** page (MAC overrides, MTU, bridges, 802.1q/802.1ad VLANs, MACVLAN, live up/down/renew/restart) and **Network → Static routes** (IPv4 & IPv6)
- **Processes & Installed Packages** — Added **Reload / Terminate / Kill** controls with confirmation in **Processes**, and a searchable **Installed packages** inventory on **About this router**

### 1.10.1

Focused bug-fix and UI performance release built on **1.10** (keep settings from **1.10** or **1.8**). See [`docs/RELEASE-1.10.1.md`](docs/RELEASE-1.10.1.md).

- **Content Filtering & AdGuard Home** — Eliminated 10-second AdGuard config flash writes, ensured turning filtering off clears global protections cleanly, preserved custom blocklists/rules when ad blocking is off, kept Quick Allow/Block rules intact, added Ecosia SafeSearch, fixed Sunday–Saturday break schedules, and isolated reloads from VPN DNS
- **Built-in VPN, DDNS & Network Tools** — Fixed Burrow VPN column layout, comma-separated inputs, login/apply error handling, and removal confirmations; fixed WireGuard dead-tunnel rule cleanup, Dynamic DNS loading/10-minute default/Cloudflare lookups, Notifications save persistence, and Diagnostics DNS MX records
- **Wi-Fi, Mesh & Hardware** — Fixed `usteer` roaming toggles and migration, neighboring AP/roam stats, initial mesh seeding, boot radar log monitoring, WED hardware offload detection, LCD idle-mode CPU usage and WAN IP scoping, and sysupgrade preservation of alerts & Device Control
- **Monokai Dark & UI Speed** — Trimmed ~25 KB of redundant theme CSS, consolidated tiny JS chunks for faster router HTTP/1.1 loads, added zero-flash Monokai dark boot + parallel state preload, and smoothed polling, dashboard cards, charts, and LCD slide ordering

### 1.10

Major feature release built on **1.8** (keeping existing settings and Device Control people). See [`docs/RELEASE-1.10.md`](docs/RELEASE-1.10.md).

- **Content filtering & parental controls** — One-click presets (**Off / Safe / Family / Strict**), SafeSearch & YouTube Restricted Mode, 7 categories + 100+ searchable apps, per-person profiles with timed app breaks, custom allow/block rules, live domain tester, activity feed, anti-bypass protection (port-53 intercept, DoT/DoQ/DoH, Private Relay), and curated HaGeZi blocklists — all while keeping 10G & Wi‑Fi hardware offload active
- **Native Burrow VPN** — Complete tunnel/routing configuration in MilkFlint plus browser-side Proton SRP sign-in with 2FA
- **Network diagnostics & Wi‑Fi health** — Ping, traceroute, DNS & route lookup, live WAN/DNS health, neighbour & routing tables, weakest-first client link ratings, and plain-language roaming/steering/mesh events
- **Firewall change preview & UPnP IPv6** — Live exposure/risk warnings before saving firewall rules or port forwards, plus IPv6 PCP pinholes and 1-click clear in UPnP
- **Native Dynamic DNS, 4K UI & security** — 100% native **Monokai dark** interface with zero legacy UI exits, QHD/4K scaling, and OpenWrt **25.12.6** web server & DNS security fixes

### 1.8

Radar, clock, and AdGuard history fixes · ntfy alerts · Cloudflare DDNS · Burrow VPN. Upgrade from **1.7.1**; see [`docs/RELEASE-1.8.md`](docs/RELEASE-1.8.md).

### 1.7.1

Sole **1.7**-line image (interim `v1.7` was withdrawn). Keep settings from **1.6** / **1.6.1**.

- **mbedtls 3.6.8** — November 2026 advisory; release tarball hash pinned  
- **Monokai milk + dark** for new browsers · no white first-paint flash · pre-1.7 “Follow system” migrates cleanly  
- **Radar scan** — after DFS non-occupancy, 5 GHz falls back to channel **36** so the band returns; nearby ↔ radar mutually exclusive on the shared MT7996 wiphy  
- **Nearby networks** — keep each band’s results across sequential `FLUSH` on the shared MT7996 phy (empty list while LuCI still saw neighbours)  
- Hardening — VPN `profile_ok` bounds, LCD / AdGuard ACL trim  
- Includes **1.6.1** nearby-scan fix (AP ifnames, bands sequential — no more `Object busy` on Scan every band)

### 1.6

- **LCD Setup** — front-panel slideshow, ON / OFF / Idle, schedule hooks  
- **Router depth** — SSH + keys, Startup / `rc.local`, LAN leases + live connections, first-seen + live speed  
- **VPN client** — named profiles, dead-tunnel honesty, sites that stay direct  
- Optional last-24h usage · AGH/banIP Package updates cards (firmware path, no fake feed)  
- Everything from **1.5** (roaming/mesh/WAN/country correctness) and **1.1** (roaming + mesh UI)  
- Dark Monokai milk UI media: [`docs/media/1.6-monokai-dark/`](docs/media/1.6-monokai-dark/)

### 1.5

- Roaming / mesh correctness, Home MLO-safe rates, US country + 6 GHz PSC help, 10G WAN mitigations

### 1.1

- **Wi‑Fi roaming** (802.11r/k/v + `usteer`) and **802.11s mesh** (`mesh11sd`) in the MilkFlint UI  
- Image ships `wpad-mbedtls`, `usteer`, `mesh11sd`  
- Everything from **1.0.1**: LCD splash · **1.0**: Flint 4 / 6.18, Monokai milk, MilkFlint userspace defaults  

Notes: [`docs/RELEASE-1.10.1.md`](docs/RELEASE-1.10.1.md) · [`docs/RELEASE-1.10.md`](docs/RELEASE-1.10.md) · [`docs/RELEASE-1.8.md`](docs/RELEASE-1.8.md) · [`docs/RELEASE-1.7.1.md`](docs/RELEASE-1.7.1.md) · [`docs/RELEASE-1.6.1.md`](docs/RELEASE-1.6.1.md) · [`docs/RELEASE-1.6.md`](docs/RELEASE-1.6.md) · [`docs/RELEASE-1.5.md`](docs/RELEASE-1.5.md) · [`docs/RELEASE-1.1.2.md`](docs/RELEASE-1.1.2.md) · [`docs/RELEASE-1.1.1.md`](docs/RELEASE-1.1.1.md) · [`docs/RELEASE-1.1.md`](docs/RELEASE-1.1.md) · [`docs/RELEASE-1.0.1.md`](docs/RELEASE-1.0.1.md) · [`docs/RELEASE-1.0.md`](docs/RELEASE-1.0.md)

<h2><img src="https://img.shields.io/badge/%E2%97%8F-fc9867?style=flat-square" alt=""> Install</h2>

### 1. Grab the image

From [Releases](https://github.com/REFFIXX/MilkFlint4/releases), download **only**:

```text
milkflint4-*-glinet_gl-be14000-squashfs-sysupgrade.bin
```

Do **not** flash a factory / preloader image through GL.iNet recovery — leave the stock bootloader alone.

### 2. Flash (web UI — easiest)

**Keep settings: off** on the first MilkFlint4 flash (from GL.iNet or from plain OpenWrt). Later MilkFlint4 → MilkFlint4 upgrades can keep settings.

| You’re on | Open | What to do |
|---|---|---|
| **GL.iNet stock** | LuCI → **System → Backup / Flash Firmware** | Upload the `.bin` · **uncheck** keep settings · flash |
| **Official OpenWrt** | **System → Backup / Flash Firmware** | Same — upload · **do not** keep settings · flash |
| **MilkFlint4** | **System → Upgrade → Local Upgrade** | Upload · keep settings only if you’re already on MilkFlint4 |

Wait **3–5 minutes**. The box reboots into MilkFlint4.

### 3. Flash (SSH — optional)

**From GL.iNet stock** (`192.168.8.1`):

```sh
scp -O milkflint4-*-glinet_gl-be14000-squashfs-sysupgrade.bin root@192.168.8.1:/tmp/
ssh root@192.168.8.1
cat /tmp/sysinfo/board_name    # must print: glinet,gl-be14000
sysupgrade -T /tmp/milkflint4-*-glinet_gl-be14000-squashfs-sysupgrade.bin
sysupgrade -n /tmp/milkflint4-*-glinet_gl-be14000-squashfs-sysupgrade.bin
```

**From OpenWrt / MilkFlint4:**

```sh
sysupgrade -n /tmp/milkflint4-*-glinet_gl-be14000-squashfs-sysupgrade.bin
```

SSH drops mid-flash — that’s normal. Wait **3–5 minutes**.

### 4. First boot

1. Cable into any `lan2`–`lan9`
2. Open `http://192.168.1.1` — empty password → set one under **Admin Password**
3. Front panel should show the MilkFlint4 logo (stays on)
4. Wi‑Fi country defaults to **US** (6 GHz LPI). Use **WPA3** on 6 GHz
5. WED is on by default; turn on firewall hardware flow offloading when you want Wi‑Fi ↔ WAN off the CPU

### 5. Back to stock GL.iNet

Reset + power-on → recovery at `http://192.168.1.1` (PC at `192.168.1.2/24`) → vendor image from [dl.gl-inet.com](https://dl.gl-inet.com/).

## Support

* [Releases](https://github.com/REFFIXX/MilkFlint4/releases)  
* [OpenWrt Forum](https://forum.openwrt.org)  
* Build / WSL notes: [`docs/DEV-WSL.md`](docs/DEV-WSL.md)  
* Upstream: [OpenWrt](https://openwrt.org) · [OddBlueDog MilkFlint](https://github.com/OddBlueDog/openwrt)

## License

GPL-2.0 as OpenWrt / MilkFlint — see `COPYING` and `LICENSES/`.
