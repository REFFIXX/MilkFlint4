<p align="center">
  <img src="milkflint/logo.svg" width="140" alt="MilkFlint4 — four-facet flint, half full of milk">
</p>

<h1 align="center">MilkFlint4</h1>

<p align="center">
  <strong>OpenWrt that actually <em>feels</em> like a Flint 4</strong><br>
  <code>GL-BE14000</code> · MT7988A · <strong>kernel 6.18</strong> · Wi‑Fi 7 · 10G WAN · LCD that isn’t a blank stare
</p>

<p align="center">
  <a href="https://milkflint.dk"><img src="https://img.shields.io/badge/website-milkflint.dk-ff6188?style=flat-square&labelColor=2d2a2e" alt="milkflint.dk"></a>
  <a href="https://milkflint.dk/demo/"><img src="https://img.shields.io/badge/live%20demo-try%20UI%20now-a9dc76?style=flat-square&labelColor=2d2a2e" alt="Live Demo"></a>
  <a href="https://github.com/REFFIXX/MilkFlint4/releases"><img src="https://img.shields.io/badge/kernel-6.18-78dce8?style=flat-square&labelColor=2d2a2e" alt="kernel 6.18"></a>
  <a href="https://github.com/REFFIXX/MilkFlint4/releases"><img src="https://img.shields.io/badge/roaming-802.11r%2Fk%2Fv-ff6188?style=flat-square&labelColor=2d2a2e" alt="Wi-Fi roaming"></a>
  <a href="https://github.com/REFFIXX/MilkFlint4/releases"><img src="https://img.shields.io/badge/mesh-802.11s%20%2B%2025.x%20APs-ab9df2?style=flat-square&labelColor=2d2a2e" alt="802.11s mesh + OpenWrt 25.x APs"></a>
  <a href="https://github.com/REFFIXX/MilkFlint4/releases"><img src="https://img.shields.io/badge/theme-Monokai%20milk-fcfcfa?style=flat-square&labelColor=2d2a2e&color=ff6188" alt="Monokai milk"></a>
  <a href="https://github.com/REFFIXX/MilkFlint4/releases"><img src="https://img.shields.io/badge/LCD-touchscreen%20UI-ffd866?style=flat-square&labelColor=2d2a2e" alt="LCD touchscreen UI"></a>
  <a href="https://openwrt.org"><img src="https://img.shields.io/badge/base-OpenWrt%20main-fc9867?style=flat-square&labelColor=2d2a2e" alt="OpenWrt main"></a>
</p>

---

**MilkFlint4** is OpenWrt built properly for the **GL.iNet Flint 4 (`GL-BE14000`)** — running **OpenWrt main / kernel 6.18** with its MT7988A, MT7996 Wi‑Fi 7, YT9224 switch, RTL8261C 10G WAN, and 320×240 front-panel LCD wired in from the ground up.

- **Full-Speed Filtering & Privacy:** DNS + firewall **Content Filtering & Parental Controls** (keeping 10G & Wi‑Fi 7 hardware offload active), native **Burrow VPN**, **banIP** threat feeds, and persistent **AdGuard Home** on `/srv/adguardhome`.
- **Whole-Home Wi‑Fi & Multi-Gig Tuning:** Tri-band **Wi‑Fi 7 + WED**, **OpenWrt 25.x Access Points & 802.11s Mesh**, multi-queue **CAKE SQM**, and latency-first kernel tuning.
- **100% Native Monokai Dark UI:** Zero-flash **Monokai milk** theme with QHD/4K scaling, live diagnostics, firewall change previews, and a Monokai-styled 320×240 front-panel touchscreen UI.

> **Before you flash:** Keep a stock GL.iNet recovery image handy. Grab the latest release from **[milkflint.dk](https://milkflint.dk/)** or **[GitHub Releases](https://github.com/REFFIXX/MilkFlint4/releases)**, try the **[Live Demo](https://milkflint.dk/demo/)**, then flash and go break a speed test.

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
      <p><b>Wi‑Fi → Mesh &amp; OpenWrt 25.x APs</b><br>
      <code>mesh11sd</code> Main / peer roles (quiet until configured), shared identity, live topology, first-boot script to deploy OpenWrt <b>25.x</b> APs.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <p><img src="milkflint/docs/readme/badges/feat-monokai.svg" alt="Monokai milk" height="22"></p>
      <p>Zero-flash Monokai dark · QHD/4K scaling · <code>Ctrl+K</code> search · Honey milk, Plain milk, Moss, Minimamilk one click away · Footstrap LuCI.</p>
    </td>
    <td width="50%" valign="top">
      <p><img src="milkflint/docs/readme/badges/feat-lcd.svg" alt="LCD splash" height="22"></p>
      <p>Interactive 320×240 touchscreen UI (<code>glinet-panel-ui</code>) styled in <b>Monokai milk</b> — manage brightness, sleep, auto-lock, clock &amp; weather in <b>System → LCD Setup</b>.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <p><img src="milkflint/docs/readme/badges/feat-wifi7.svg" alt="Wi-Fi 7" height="22"></p>
      <p>MT7996 tri‑band · refreshed <code>mt76</code> / <code>mac80211</code> · opt-in <b>WED</b> · fast 5 GHz startup (skips DFS wait) · polar Wi‑Fi radar, health &amp; schedules.</p>
    </td>
    <td width="50%" valign="top">
      <p><img src="milkflint/docs/readme/badges/feat-10g-sqm.svg" alt="10G + SQM" height="22"></p>
      <p>Real <code>wan</code> on RTL8261C · multi-queue CAKE · RSS · Content Filtering at 10G speed, Burrow VPN, banIP, persistent AdGuard Home &amp; Tuning.</p>
    </td>
  </tr>
</table>

<h2><img src="https://img.shields.io/badge/%E2%97%8F-a9dc76?style=flat-square" alt=""> Live Interactive Demo</h2>

Explore the real **MilkFlint4 Monokai dark** router UI directly in your browser at **[milkflint.dk/demo/](https://milkflint.dk/demo/)** — running against a live in-browser router simulator with **zero login required**:

- **[Home Dashboard](https://milkflint.dk/demo/#/dashboard)** — Live CPU, temperatures, 10G/2.5G ports &amp; Wi‑Fi 7 telemetry
- **[Content Filtering](https://milkflint.dk/demo/#/content-filtering)** — Presets, 100+ apps, per-person profiles (`Sam`, `Alex`), domain tester &amp; blocked feed
- **[OpenWrt 25.x Mesh](https://milkflint.dk/demo/#/mesh)** &amp; **[Wi‑Fi Roaming](https://milkflint.dk/demo/#/wifi-roaming)** — First-boot AP scripts, `usteer`, and 802.11r/k/v handoff
- **[Burrow VPN](https://milkflint.dk/demo/#/burrow-vpn)** — Proton VPN, IVPN, Mullvad, NordVPN &amp; WireGuard tunnels, kill switch, routing &amp; rotation settings
- **[banIP](https://milkflint.dk/demo/#/banip)** &amp; **[AdGuard Home](https://milkflint.dk/demo/#/adguardhome)** — Live nftables drop graphs, IP lookup, and DNS insights
- **[Wi‑Fi Radar](https://milkflint.dk/demo/#/wifi-scan)** &amp; **[Data Statistics](https://milkflint.dk/demo/#/data-statistics)** — Interactive 2.4 / 5 / 6 GHz polar scan and per-device usage

Downloads, SHA-256 checksums, and quick-flash instructions are always up to date on **[milkflint.dk](https://milkflint.dk/)**.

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
    <td>MT7996 tri-band · refreshed <code>mt76</code> / <code>mac80211</code> · <b>WED</b> opt-in (enable in Performance Tuning)</td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><img src="milkflint/docs/readme/badges/hw-rss.svg" alt="RSS" height="22"></td>
    <td>Hardware RSS on <code>wan</code> (PDMA 0–3)</td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><img src="milkflint/docs/readme/badges/hw-panel.svg" alt="Panel" height="22"></td>
    <td>ST7789 + CST3530 — interactive LVGL touchscreen UI (<code>glinet-panel-ui</code>) styled in Monokai milk</td>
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
    <td>100% native Monokai UI: live <b>Home</b>, Content filtering, Burrow VPN, Network diagnostics, Wi‑Fi health, Multi-WAN (<code>mwan3</code>), Dynamic DNS, UPnP IPv6, Firewall preview, Interfaces &amp; VLANs, GRE tunnels, Static routes, persistent <code>/srv/adguardhome</code> AdGuard Home, banIP, SQM, WireGuard, LCD Setup, schedules, device control, themes, upgrade, Performance Tuning</td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><img src="milkflint/docs/readme/badges/img-roaming.svg" alt="Roaming" height="22"></td>
    <td><b>OpenWrt 25.x Access Points · Roaming</b> — 802.11r/k/v + <code>usteer</code>, shared mobility domain, “Why?” recommended settings</td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><img src="milkflint/docs/readme/badges/img-mesh.svg" alt="Mesh" height="22"></td>
    <td><b>OpenWrt 25.x Access Points · Mesh</b> — <code>mesh11sd</code> Main/peer (quiet until configured), shared identity, live topology, first-boot provisioning script</td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><img src="milkflint/docs/readme/badges/img-theme.svg" alt="Theme" height="22"></td>
    <td><b>Monokai milk</b> default · zero-flash dark boot · QHD/4K scaling · Honey milk / Plain milk / Moss / Minimamilk · Footstrap LuCI</td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><img src="milkflint/docs/readme/badges/img-lcd.svg" alt="LCD" height="22"></td>
    <td>OpenWrt <code>glinet-panel-ui</code> touchscreen controller styled in <b>Monokai milk</b> · brightness, sleep, auto-lock, weather &amp; wake/blank/idle in <b>System → LCD Setup</b></td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><img src="milkflint/docs/readme/badges/img-sqm-vpn.svg" alt="SQM / VPN" height="22"></td>
    <td>Multi-queue CAKE (1 Gbit Eth / 500 Mbit PPPoE) · queue-per-CPU IFBs · Burrow VPN (Proton, IVPN, Mullvad, NordVPN, WireGuard) · CAKE ECN/DSCP retry</td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><img src="milkflint/docs/readme/badges/img-wifi.svg" alt="Wi-Fi" height="22"></td>
    <td>Fast 5 GHz startup (auto skips DFS wait by default) · UL MU-MIMO/OFDMA <b>off</b> (latency-first) · US country · 6 GHz PSC <b>37</b> · WED opt-in · refreshed mt76 &amp; mac80211</td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><img src="milkflint/docs/readme/badges/img-steering.svg" alt="Steering" height="22"></td>
    <td>Hardware <b>RSS</b> on <code>wan</code> (PDMA 0–3) · multi-queue CAKE egress on <code>mtk_soc_eth</code></td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><img src="milkflint/docs/readme/badges/img-packages.svg" alt="Packages" height="22"></td>
    <td><code>wpad-mbedtls</code> · <code>usteer</code> · <code>mesh11sd</code> · <code>glinet-panel-ui</code> · <code>mwan3</code> · <code>gre</code> · <code>burrow</code> · full <code>CONFIG_ALL_KMODS</code> (don’t pull snapshot <code>kmod-*</code> from openwrt.org)</td>
  </tr>
</table>

<h2><img src="https://img.shields.io/badge/%E2%97%8F-ffd866?style=flat-square" alt=""> Releases</h2>

### 1.14.2

Hotfix for **1.14.1** on Flint 4: aligns the full bleeding-edge OpenWrt main wireless stack (`ucode 2026-10-28`, `hostapd 2026-08-07`, `netifd 2026-11-23`, `wifi-scripts`, and `/etc/board-base.json`), fixing the `utils.uc` boot crash and `luci-rpc.getWirelessDevices: notFound`, preserving MilkFlint’s bridge-port reload fix, and adding an automated `ucode` compile-check gate in CI. See [`docs/RELEASE-1.14.2.md`](docs/RELEASE-1.14.2.md).

### 1.14.1

Hotfix for **1.14** on Flint 4: restores the MT7996 Wi‑Fi driver, `wifi-scripts` channel/width detection, and the Monokai milk touchscreen UI (`video-support`/`input-support`), fixes the login screen password notice, and adds `-mtune=cortex-a73` tuning. See [`docs/RELEASE-1.14.1.md`](docs/RELEASE-1.14.1.md).

### 1.14

Major Wi-Fi 7, touchscreen, driver, and VPN release for Flint 4: **Multi-Link Operation (MLO)** across bands on **Networks &amp; radios** (counted once across Home, Clients, and Wi‑Fi Health), Monokai milk front-panel touchscreen UI, refreshed `mt76`/`mac80211` Wi‑Fi drivers with opt-in WED, Burrow **v0.2.2** ProtonVPN fixes + native **IVPN** sign-in, Multi-WAN (`mwan3`), GRE tunneling, and the **1.11.1** banIP VPN-removal fix. See [`docs/RELEASE-1.14.md`](docs/RELEASE-1.14.md).

### 1.11.0

Improves 5 GHz startup, AdGuard history persistence, clock stability, mesh startup defaults, front-panel LCD initialization, and reboot control. See [`docs/RELEASE-1.11.0.md`](docs/RELEASE-1.11.0.md).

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
3. Front panel boots into the interactive Monokai milk touchscreen UI (customize brightness, sleep, and layout in **System → LCD Setup**)
4. Wi‑Fi country defaults to **US** (6 GHz LPI). Use **WPA3** on 6 GHz
5. WED is opt-in by default for stability; enable WED and firewall hardware flow offloading in **Performance Tuning** when you want Wi‑Fi ↔ WAN off the CPU

### 5. Back to stock GL.iNet

Reset + power-on → recovery at `http://192.168.1.1` (PC at `192.168.1.2/24`) → vendor image from [dl.gl-inet.com](https://dl.gl-inet.com/).

## Support

* [milkflint.dk](https://milkflint.dk/) · [Live Interactive Demo](https://milkflint.dk/demo/)  
* [Releases](https://github.com/REFFIXX/MilkFlint4/releases)  
* [OpenWrt Forum](https://forum.openwrt.org)  
* Build / WSL notes: [`docs/DEV-WSL.md`](docs/DEV-WSL.md)  
* Upstream: [OpenWrt](https://openwrt.org) · [OddBlueDog MilkFlint](https://github.com/OddBlueDog/openwrt)

## License

GPL-2.0 as OpenWrt / MilkFlint — see `COPYING` and `LICENSES/`.
