<p align="center">
  <img src="milkflint/logo.svg" width="140" alt="MilkFlint4 — four-facet flint, half full of milk">
</p>

<h1 align="center">MilkFlint4</h1>

<p align="center">
  <strong>Stock upstream OpenWrt <code>main</code> for Flint 4 + Monokai milk UI &amp; 6 curated addons</strong><br>
  <code>GL-BE14000</code> · MT7988A · <strong>kernel 6.18</strong> · Wi‑Fi 7 · 10G WAN · Monokai Touchscreen UI
</p>

<p align="center">
  <a href="https://milkflint.dk"><img src="https://img.shields.io/badge/website-milkflint.dk-ff6188?style=flat-square&labelColor=2d2a2e" alt="milkflint.dk"></a>
  <a href="https://milkflint.dk/demo/"><img src="https://img.shields.io/badge/live%20demo-try%20UI%20now-a9dc76?style=flat-square&labelColor=2d2a2e" alt="Live Demo"></a>
  <a href="https://github.com/REFFIXX/MilkFlint4/releases"><img src="https://img.shields.io/badge/kernel-6.18-78dce8?style=flat-square&labelColor=2d2a2e" alt="kernel 6.18"></a>
  <a href="https://github.com/REFFIXX/MilkFlint4/releases"><img src="https://img.shields.io/badge/roaming-802.11r%2Fk%2Fv-ff6188?style=flat-square&labelColor=2d2a2e" alt="Wi-Fi roaming"></a>
  <a href="https://github.com/REFFIXX/MilkFlint4/releases"><img src="https://img.shields.io/badge/mesh-802.11s%20%2B%20usteer-ab9df2?style=flat-square&labelColor=2d2a2e" alt="802.11s mesh"></a>
  <a href="https://github.com/REFFIXX/MilkFlint4/releases"><img src="https://img.shields.io/badge/theme-Monokai%20milk-fcfcfa?style=flat-square&labelColor=2d2a2e&color=ff6188" alt="Monokai milk"></a>
  <a href="https://github.com/REFFIXX/MilkFlint4/releases"><img src="https://img.shields.io/badge/LCD-touchscreen%20UI-ffd866?style=flat-square&labelColor=2d2a2e" alt="LCD touchscreen UI"></a>
  <a href="https://openwrt.org"><img src="https://img.shields.io/badge/base-OpenWrt%20main-fc9867?style=flat-square&labelColor=2d2a2e" alt="OpenWrt main"></a>
</p>

---

**MilkFlint4 3.2.8** is open-source, stock-based **OpenWrt `main`** firmware tuned specifically for the **GL.iNet Flint 4 (`GL-BE14000`)** — pairing kernel **6.18** and upstream **mt76** Wi‑Fi 7 with a fast, touchscreen-matched **Monokai milk** web UI.

- **Pure Flint 4 focus:** GL-BE14000 only, clean OpenWrt `main` drivers, no closed `mt_wifi` blobs, no ported sysctl hacks.
- **Everyday power-user UI:** Dedicated **VLANs & Ports**, live **10G WAN / PHY** health, native **Software & Packages (`apk`)**, **Performance tuning** with live readback, and **LuCI App Launcher** when you need it.
- **Built-in stack:** Persistent **AdGuard Home**, **Burrow VPN** (AirVPN, ProtonVPN, IVPN, Mullvad, NordVPN, WireGuard), **banIP**, **Live Traffic** (3D globe & pipeline), **Wi‑Fi Radar & Mesh**, **Smart Queue (CAKE)**, and **TProxy / BBR** kernel modules ready to go.

> [!TIP]
> **Upgrading from 2.0.0–3.2.7?** Leave **Keep settings** ON.
> **Coming from GL.iNet stock, official OpenWrt, or 1.x?** Uncheck **Keep settings** (or run `sysupgrade -n`).

<h2><img src="https://img.shields.io/badge/%E2%97%8F-ff6188?style=flat-square" alt=""> Features</h2>

<table>
  <tr>
    <td width="50%" valign="top">
      <p><b>1. Firewall Previews &amp; Diagnostics</b><br>
      Plain-English Firewall &amp; Port Forward <em>Change previews</em>, built-in Ping / Traceroute / DNS / Route lookup, UPnP IPv6 pinholes (<code>miniupnpd-nftables</code>), <code>nlbwmon</code>, Dynamic DNS, GRE, and Multi-WAN (<code>mwan3</code>).</p>
    </td>
    <td width="50%" valign="top">
      <p><b>2. Wi‑Fi Radar, Health &amp; Mesh</b><br>
      Polar nearby-network radar, 5 GHz DFS radar scanner, weakest-client ranking, 802.11r/k/v + <code>usteer</code>, and <code>mesh11sd</code> (quiet until configured).</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <p><b>3. Persistent AdGuard Home</b><br>
      Native AdGuard Home integration with work directory and query history persisted on <code>/srv/adguardhome</code>, plus <code>dnsproxy</code> and <code>dnsmasq-full</code> (<code>nftset</code> domain bypass).</p>
    </td>
    <td width="50%" valign="top">
      <p><b>4. Burrow VPN (latest upstream), AirVPN &amp; IVPN</b><br>
      Native <b>AirVPN</b> (API key, device manager, Entry/Port rules) and <b>IVPN</b> (Account ID + 2FA, MultiHop &amp; AntiTracker DNS) alongside <b>ProtonVPN</b>, <b>Mullvad</b>, <b>NordVPN</b>, and generic WireGuard — with kill switch, custom DNS, IPv6 policy, and watchdog recovery.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <p><b>5. banIP Firewall &amp; Feeds</b><br>
      Kernel nftables IP blocking with live drop graphs, curated FireHOL / Threat / DoH / Bogon feeds, IP lookup, auto-blocklist, and automatic <code>wg_out</code> interface cleanup &amp; restart after VPN removal.</p>
    </td>
    <td width="50%" valign="top">
      <p><b>6. Monokai Touchscreen UI &amp; LCD Setup</b><br>
      Interactive <code>glinet-panel-ui</code> touchscreen styled in <b>Monokai milk</b>, plus <b>System → LCD Setup</b> for brightness, sleep timeout, auto-lock, 24‑hour clock, temperature units, weather coordinates, and scheduled wake/blank/idle.</p>
    </td>
  </tr>
  <tr>
    <td colspan="2" valign="top">
      <p><b>Monokai milk Web UI (Default at First Boot)</b><br>
      Served immediately at <code>/</code> after flash · zero-flash dark boot · QHD/4K scaling · <code>Ctrl+K</code> search · Honey milk, Plain milk, Moss, and Minimamilk one click away.</p>
    </td>
  </tr>
</table>

<h2><img src="https://img.shields.io/badge/%E2%97%8F-a9dc76?style=flat-square" alt=""> Live Interactive Demo</h2>

Explore the **MilkFlint4 Monokai milk** router UI in your browser at **[milkflint.dk/demo/](https://milkflint.dk/demo/)** with **zero login required**.

<h2><img src="https://img.shields.io/badge/%E2%97%8F-a9dc76?style=flat-square" alt=""> What’s in the image</h2>

<table>
  <tr>
    <td width="170" align="center" valign="middle"><b>Base</b></td>
    <td>Stock upstream <b>OpenWrt <code>main</code></b> (kernel <b>6.18</b>, <code>glinet_gl-be14000</code>) — stock drivers, software flow offloading on fresh install (hardware offload off), no default SQM</td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><b>UI &amp; Theme</b></td>
    <td><code>milkflint-ui</code> (<b>Monokai milk</b> default at <code>/</code>, dedicated <b>VLANs &amp; ports</b>), <code>milkflint-bcrypt</code>, <code>luci</code>, <code>luci-ssl</code>, <code>luci-theme-footstrap</code></td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><b>Diagnostics &amp; Net</b></td>
    <td><code>miniupnpd-nftables</code>, <code>nlbwmon</code>, <code>ddns-scripts</code>, <code>gre</code>, <code>mwan3</code>, <code>kmod-nft-tproxy</code>, <code>kmod-nft-socket</code>, <code>kmod-tcp-bbr</code> (opt-in)</td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><b>Wi‑Fi &amp; Mesh</b></td>
    <td><code>wpad-mbedtls</code>, <code>usteer</code>, <code>mesh11sd</code>, <code>ip-full</code>, <code>vxlan</code>, <code>kmod-nft-bridge</code></td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><b>DNS &amp; Filtering</b></td>
    <td><code>adguardhome</code> (<code>/srv/adguardhome</code>), <code>dnsproxy</code>, <code>dnsmasq-full</code> (<code>nftset</code>), <code>banip</code></td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><b>Burrow VPN</b></td>
    <td><code>burrow</code> (upstream <code>v0.4.1</code> + MilkFlint Proton and native-settings patches, pin <code>45328c3</code>), <code>burrow-airvpn</code>, <code>burrow-proton</code>, <code>burrow-ivpn</code>, <code>burrow-mullvad</code>, <code>burrow-nord</code>, <code>burrow-wireguard</code></td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><b>Touchscreen LCD</b></td>
    <td><code>glinet-panel-ui</code> (Monokai milk LVGL theme) + <code>udhcpsnoop</code> (Connected devices) + <code>milkflint4-lcd-control</code></td>
  </tr>
</table>

<h2><img src="https://img.shields.io/badge/%E2%97%8F-ffd866?style=flat-square" alt=""> Releases</h2>

### 3.2.8

**New:** a **Fan** card in Performance Tuning, where you choose when the fan starts, an **icon** for each device, and an **iPerf3** server for speed tests at home. **Fixed:** Content Filtering did not block most apps, such as TikTok, and said that it did. Home called all Wi-Fi temperatures "2.4 GHz". Main Network can use a DNS server on another VLAN. A Time Machine backup filled the system log. A release now also waits for tests that send real packets. **Keep settings from 2.0.0 through 3.2.7.** See the [3.2.8 release notes](docs/RELEASE-3.2.8.md).

### 3.2.7

**Undo by itself:** a change that locks you out goes back after about a minute. **A page for each device** with its data, blocked sites, VPN, pause, and a new **speed limit**. **Alerts on your phone** for a new device, internet down, an attack blocked, and new firmware. A **Weekly Report** of data, outages, blocked threats, and Wi-Fi health. **Smart Queue** measures your line and suggests the limits. **Fixed:** with the kill switch off, devices could go around a working VPN that was quiet for a while. **Keep settings from 2.0.0 through 3.2.6.** See the [3.2.7 release notes](docs/RELEASE-3.2.7.md).

### 3.2.6

Moves to OpenWrt `main` of 24 December 2026, with the newer Wi-Fi driver (`mt76`) and the network packages that belong to it. Brings **banIP 2.0.1**, which now protects every internet line, a **Live Traffic** page with filters, speeds, and replay, and **AmneziaWG** in **Send Through a VPN**, for networks that block VPNs. **USB Sharing** now shows what a format deletes, and each step of it. **Fixed:** Data Usage counted far too much with hardware flow offload on, devices went around a working VPN with the kill switch off, and Multi-WAN could cut the VPN off. **Keep settings from 2.0.0 through 3.2.5.** See the [3.2.6 release notes](docs/RELEASE-3.2.6.md).

### 3.2.5

**New:** a rebuilt **USB sharing** page, a USB modem or Android phone as a backup internet connection, **Cloudflare Tunnel**, and AdGuard Home 1.0.3 with its redesigned interface. **Devices** shows online and offline devices apart. **Fixed:** guest, IoT, and VLAN devices get an address, SSH keys on **Router access** work over HTTP, a DNS server on another network can be used, and IVPN sign-in works. Multi-WAN, Tailscale, USB sharing, and the logs stay on after an upgrade. Includes security fixes for dnsmasq, dropbear, and OpenSSL. Held core packages (`mt76`, `hostapd`, `netifd`, `uci`, `firewall4`) are the same as in 3.2.3. **Keep settings from 2.0.0 through 3.2.4**, and make your USB shares again after the upgrade. See the [3.2.5 release notes](docs/RELEASE-3.2.5.md).

### 3.2.3

Fixes the 3.2.2 forum reports: Burrow country/server pickers, Firewall Log `invalidArgument`, GeoIP download/status/byte counts, and IoT networks labelled Guest with DHCP off. **USB sharing** can show disk state, format a disk as ext4 or exFAT, pick a folder, create share accounts, choose a TV folder, and offer Time Machine on ext4. Sharing and DLNA stay off until turned on. Idle **mesh11sd** no longer stops **odhcpd**, so LAN IPv6 stays up after reboot, and a keep-settings upgrade starts **UPnP** again when it was already on. Held core packages (`mt76`, `hostapd`, `netifd`, `uci`) stay unchanged. **Keep settings from 2.0.0 through 3.2.2.** See [`docs/RELEASE-3.2.3.md`](docs/RELEASE-3.2.3.md).

### 3.2.2

Hotfix for **Live traffic** (`#/traffic-flow`) freezing the entire admin panel: removes the synchronous `bus.call('iwinfo', 'info', ...)` self-call inside `rpcd` (which deadlocked the single-threaded `rpcd` event loop across all browsers) and reads Wi-Fi band frequencies directly via `nl80211` instead, streams `/proc/net/nf_conntrack`, negative-caches GeoIP misses with `timeout 2` guards, adds a permanent `check_rpcd_no_self_call()` guardrail in `scripts/check-milkflint.py`, and fixes `TimelineStrip` scaling. Also adds a dedicated **Wi-Fi → IoT Wi-Fi** (`#/wifi-iot`) page alongside **Guest Wi-Fi** (`#/wifi-guest`) with **IoT / Smart home** badges on **VLANs & ports** (keeping existing `br-guest*` bridges intact for safe upgrades). Held core packages (`mt76`, `hostapd`, `netifd`, `uci`) stay unchanged. **Keep settings from 2.0.0 through 3.2.1.** See [`docs/RELEASE-3.2.2.md`](docs/RELEASE-3.2.2.md).

### 3.2.1

Adds **Live traffic** (`#/traffic-flow`) with a theme-aware **3D spinning world globe** (offline Natural Earth coastlines + bundled **DB-IP Lite Country/ASN**, CC BY 4.0), live **Flint 4 device pipeline**, **Top countries / ASNs**, clickable **TCP & UDP Port Treemaps**, **Live streams**, **Blocked probes**, and a scrolling timeline. Also adds native **Burrow AirVPN** support (`burrow-airvpn`, API-key setup, **AirVPN devices** manager, exclusive per-tunnel device picker, and **Entry 1 / 3** + **Port 1637 / 47107 / 51820** rules). Declutters UI copy across **Home**, **All devices**, **Live traffic**, and network pages, and collapses advisory Home banners into a compact header **notices** pill. Fixes the ~45–50 min LAN IPv6 renewal drop (`dhcp.lan.ra_default='1'`, `20–60 s` RA intervals, configurable under **Network → IPv6**), duplicate `milkflint.traffic` ubus object collision (now `milkflint.trafficflow`), `ApplyStatus` toast stacking behind dialogs (`z-[60]`), `wifi_be` first-boot ordering, premature DFS fallback and `'lost'` status handling in **Radar scan**, `zone_vlan*` ownership badges on **Firewall → Zones**, modal apply-error visibility on **Static routes** &amp; **Multi-WAN**, stale `usePoll` errors, **Time** clock sync, multi-radio `phy0` guards on `wifi-muru`/`wifi-twt`/`wifi-spr`, **USB sharing** Edit/Delete confirmation &amp; per-action spinners, and UX/error-handling polish across **Burrow VPN**, **Tailscale**, **LuCI access**, **LCD Setup**, **Startup**, **All devices**, and **Data usage**. Held core packages (`mt76`, `hostapd`, `netifd`, `uci`) stay unchanged. **Keep settings from 2.0.0 through 3.2.0.** See [`docs/RELEASE-3.2.1.md`](docs/RELEASE-3.2.1.md).

### 3.2.0

Finishes VLAN integration across the UI with friendly VLAN labels and filter pills in **All devices**, **per-VLAN VPN policy routing** in **Send through a VPN** (auto-integrated with AdGuard Home DNS leak protection), empty-VLAN badges, and a concise `br-vlan<ID>` design note. Adds honest `Live:` daemon/interface chips to **UPnP**, **Tailscale**, and **WireGuard**, moves **Performance tuning** to the sticky **`SaveBar`**, adds contextual **Open Logs** recovery on failed applies, persists **10G WAN / PHY link & error history** (72 checkpoints, 5 min throttle), and adds **on-router config snapshots** (max 5 `/etc/config` checkpoints) in **Backup & reset**. **Keep settings from 2.0.0 through 3.1.0.** See [`docs/RELEASE-3.2.0.md`](docs/RELEASE-3.2.0.md).

### 3.1.0

Adds a dedicated **VLANs & ports** page (`#/vlans`) with live 10-port Flint 4 socket awareness, dedicated bridges (`br-vlan<vid>`), untagged + tagged 802.1Q trunks, Wi-Fi SSID bindings, DHCP pools, **Block WAN subnet**, and automatic WAN-port lockout/move safeguards. Unlocks the Wi-Fi transmit power picker (`1–30 dBm` / `1–1000 mW` on stock `cfg80211`/`regdb`/`mt76` with explicit disclaimer), adds **Wi-Fi country confirmation** to the 4-step First-Boot Setup Checklist, reorganizes the sidebar (all URLs kept), streamlines the default Monokai milk Home grid to 7 widgets, ships kernel-matched `kmod-nft-tproxy`, `kmod-nft-socket`, and opt-in `kmod-tcp-bbr` (`cubic` stays default), enables software flow offloading once on fresh installs (`flow_offloading_hw=0`), and upgrades **Performance tuning** with live readback and safe `conntrack_max` Auto reset. **Keep settings from 2.0.0 through 3.0.0.** See [`docs/RELEASE-3.1.0.md`](docs/RELEASE-3.1.0.md).

### 3.0.0

Adds the Domain Ownership Matrix in `AGENTS.md`, static guardrails in `scripts/check-milkflint.py`, `scripts/release-prep.py`, and CI `ucode -c` compile checking. Upgrades **Why?** helpers (`explain()`) with `recommended` cues, turns **LuCI access** into an auto-discovered third-party **App Launcher** with a background 1 h / 24 h auto-off timer, and ships native **Software & Packages** (`apk` with pinned/runtime locks, `--` option safety, and snapshot `kmod-*` guard), **10G WAN / PHY diagnostics & gentle bounce**, **Logs → Firewall** tab, **First-Boot Setup Checklist**, **Cross-Feature Health & Conflict Detector**, **Redacted Diagnostics Bundle** (IPv4/IPv6/MAC masked), SQM 90% presets, LCD live preview, expanded `keep.d` log/radar persistence, and upstream `mtk_eth_soc` RX DMA backport (`8bd78f48`). **Keep settings from 2.0.0 through 2.2.8.** See [`docs/RELEASE-3.0.0.md`](docs/RELEASE-3.0.0.md).


<h2><img src="https://img.shields.io/badge/%E2%97%8F-fc9867?style=flat-square" alt=""> Install</h2>

### 1. Grab the image

From [Releases](https://github.com/REFFIXX/MilkFlint4/releases), download **only**:

```text
milkflint4-*-glinet_gl-be14000-squashfs-sysupgrade.bin
```

Do **not** flash a factory / preloader image through GL.iNet recovery — leave the stock bootloader alone.

### 2. Flash (web UI — easiest)

**Keep settings: OFF** when flashing **3.2.8** from GL.iNet stock, official OpenWrt, or MilkFlint4 `1.x`. From **2.0.0** through **3.2.7**, keep settings is OK.

| You’re on | Open | What to do |
|---|---|---|
| **GL.iNet stock** | LuCI → **System → Backup / Flash Firmware** | Upload the `.bin` · **uncheck** Keep settings · flash |
| **Official OpenWrt** | **System → Backup / Flash Firmware** | Upload the `.bin` · **uncheck** Keep settings · flash |
| **MilkFlint4 `1.x`** | **System → Upgrade → Local Upgrade** | Upload the `.bin` · **uncheck** Keep settings · flash |

Wait **3–5 minutes**. The router reboots directly into the **Monokai milk** web UI.

### 3. Flash (SSH — optional)

**From GL.iNet stock** (`192.168.8.1`):

```sh
scp -O milkflint4-*-glinet_gl-be14000-squashfs-sysupgrade.bin root@192.168.8.1:/tmp/
ssh root@192.168.8.1
cat /tmp/sysinfo/board_name    # must print: glinet,gl-be14000
sysupgrade -T /tmp/milkflint4-*-glinet_gl-be14000-squashfs-sysupgrade.bin
sysupgrade -n /tmp/milkflint4-*-glinet_gl-be14000-squashfs-sysupgrade.bin
```

**From OpenWrt / MilkFlint4 (`192.168.1.1`):**

```sh
sysupgrade -n /tmp/milkflint4-*-glinet_gl-be14000-squashfs-sysupgrade.bin
```

SSH drops mid-flash — that’s normal. Wait **3–5 minutes**.

### 4. First boot

1. Cable into any `lan2`–`lan9`.
2. Open `http://192.168.1.1` — it loads straight into the **Monokai milk** UI with an empty root password; follow the 4-step setup checklist or set a password under **System → Router access**.
3. Front panel boots into the interactive **Monokai milk** touchscreen UI (customize brightness, sleep, auto-lock, clock, and weather in **System → LCD Setup**).
4. Wi‑Fi starts off with a `GB` bootstrap country so 5 GHz can initialize; pick or confirm your country under **Networks & radios** before turning Wi‑Fi on, and use **WPA3** on 6 GHz.

### 5. Back to stock GL.iNet

Reset + power-on → recovery at `http://192.168.1.1` (PC at `192.168.1.2/24`) → vendor image from [dl.gl-inet.com](https://dl.gl-inet.com/).

<h2><img src="https://img.shields.io/badge/%E2%97%8F-78dce8?style=flat-square" alt=""> Support</h2>

* [milkflint.dk](https://milkflint.dk/) · [Live Interactive Demo](https://milkflint.dk/demo/)  
* [Releases](https://github.com/REFFIXX/MilkFlint4/releases)  
* [OpenWrt Forum](https://forum.openwrt.org)  
* Upstream: [OpenWrt](https://openwrt.org)

<h2><img src="https://img.shields.io/badge/%E2%97%8F-ab9df2?style=flat-square" alt=""> License</h2>

GPL-2.0 as OpenWrt / MilkFlint — see `COPYING` and `LICENSES/`.
