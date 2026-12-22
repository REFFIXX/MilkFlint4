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

**MilkFlint4 3.2.0** is open-source, stock-based **OpenWrt `main`** firmware tuned specifically for the **GL.iNet Flint 4 (`GL-BE14000`)** — pairing kernel **6.18** and upstream **mt76** Wi‑Fi 7 with a fast, touchscreen-matched **Monokai milk** web UI.

- **Pure Flint 4 focus:** GL-BE14000 only, clean OpenWrt `main` drivers, no closed `mt_wifi` blobs, no ported sysctl hacks.
- **Everyday power-user UI:** Dedicated **VLANs & ports**, live **10G WAN / PHY** health, native **Software & Packages (`apk`)**, **Performance tuning** with live readback, and **LuCI App Launcher** when you need it.
- **Built-in stack:** Persistent **AdGuard Home**, **Burrow VPN** (ProtonVPN, IVPN, Mullvad, NordVPN, WireGuard), **banIP**, **Wi‑Fi Radar & Mesh**, **Smart Queue (CAKE)**, and **TProxy / BBR** kernel modules ready to go.

> [!TIP]
> **Upgrading from 2.0.0–3.0.0?** Leave **Keep settings** ON.  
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
      <p><b>4. Burrow VPN (latest upstream) &amp; IVPN</b><br>
      Direct <b>IVPN</b> Account ID + 2FA sign-in (MultiHop &amp; AntiTracker DNS) alongside <b>ProtonVPN</b>, <b>Mullvad</b>, <b>NordVPN</b>, and generic WireGuard — with kill switch, custom DNS, IPv6 policy, and watchdog recovery.</p>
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
    <td><code>burrow</code> (upstream <code>v0.4.0</code> + Proton fix, pin <code>9a76828</code>), <code>burrow-proton</code>, <code>burrow-ivpn</code>, <code>burrow-mullvad</code>, <code>burrow-nord</code>, <code>burrow-wireguard</code></td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><b>Touchscreen LCD</b></td>
    <td><code>glinet-panel-ui</code> (Monokai milk LVGL theme) + <code>udhcpsnoop</code> (Connected devices) + <code>milkflint4-lcd-control</code></td>
  </tr>
</table>

<h2><img src="https://img.shields.io/badge/%E2%97%8F-ffd866?style=flat-square" alt=""> Releases</h2>

### 3.2.0

Finishes VLAN integration across the UI with friendly VLAN labels and filter pills in **All devices**, **per-VLAN VPN policy routing** in **Send through a VPN** (auto-integrated with AdGuard Home DNS leak protection), empty-VLAN badges, and a concise `br-vlan<ID>` design note. Adds honest `Live:` daemon/interface chips to **UPnP**, **Tailscale**, and **WireGuard**, moves **Performance tuning** to the sticky **`SaveBar`**, adds contextual **Open Logs** recovery on failed applies, persists **10G WAN / PHY link & error history** (72 checkpoints, 5 min throttle), and adds **on-router config snapshots** (max 5 `/etc/config` checkpoints) in **Backup & reset**. **Keep settings from 2.0.0 through 3.1.0.** See [`docs/RELEASE-3.2.0.md`](docs/RELEASE-3.2.0.md).

### 3.1.0

Adds a dedicated **VLANs & ports** page (`#/vlans`) with live 10-port Flint 4 socket awareness, dedicated bridges (`br-vlan<vid>`), untagged + tagged 802.1Q trunks, Wi-Fi SSID bindings, DHCP pools, **Block WAN subnet**, and automatic WAN-port lockout/move safeguards. Unlocks the Wi-Fi transmit power picker (`1–30 dBm` / `1–1000 mW` on stock `cfg80211`/`regdb`/`mt76` with explicit disclaimer), adds **Wi-Fi country confirmation** to the 4-step First-Boot Setup Checklist, reorganizes the sidebar (all URLs kept), streamlines the default Monokai milk Home grid to 7 widgets, ships kernel-matched `kmod-nft-tproxy`, `kmod-nft-socket`, and opt-in `kmod-tcp-bbr` (`cubic` stays default), enables software flow offloading once on fresh installs (`flow_offloading_hw=0`), and upgrades **Performance tuning** with live readback and safe `conntrack_max` Auto reset. **Keep settings from 2.0.0 through 3.0.0.** See [`docs/RELEASE-3.1.0.md`](docs/RELEASE-3.1.0.md).

### 3.0.0

Adds the Domain Ownership Matrix in `AGENTS.md`, static guardrails in `scripts/check-milkflint.py`, `scripts/release-prep.py`, and CI `ucode -c` compile checking. Upgrades **Why?** helpers (`explain()`) with `recommended` cues, turns **LuCI access** into an auto-discovered third-party **App Launcher** with a background 1 h / 24 h auto-off timer, and ships native **Software & Packages** (`apk` with pinned/runtime locks, `--` option safety, and snapshot `kmod-*` guard), **10G WAN / PHY diagnostics & gentle bounce**, **Logs → Firewall** tab, **First-Boot Setup Checklist**, **Cross-Feature Health & Conflict Detector**, **Redacted Diagnostics Bundle** (IPv4/IPv6/MAC masked), SQM 90% presets, LCD live preview, expanded `keep.d` log/radar persistence, and upstream `mtk_eth_soc` RX DMA backport (`8bd78f48`). **Keep settings from 2.0.0 through 2.2.8.** See [`docs/RELEASE-3.0.0.md`](docs/RELEASE-3.0.0.md).

### 2.2.8

Stops disconnected Wi-Fi devices from showing as `Wired · LAN` while their stale ARP entry ages out by checking bridge FDB port membership. Preserves Network Quality and Data Usage history across reboots and sysupgrades (with periodic flash checkpoints and 1 h `nlbwmon` commits). Bumps Burrow to `v0.4.0` + upstream Proton fix (`9a76828`) and surfaces Proton's `LoginFailedReason` on `Code 8002` sign-in errors. Removes the stale 1.x `@milkflint` `apk` feed entry and `adguardhome@milkflint` world tag (#58), fixes multi-radio Beamforming/Spatial Reuse/MU/TWT reporting on GL-BE14000 `phy0` (#57), and applies security hardening to VPN profiles, USB sharing, and `milkflint-bcrypt` (#56). **Keep settings from 2.0.0 through 2.2.7.** See [`docs/RELEASE-2.2.8.md`](docs/RELEASE-2.2.8.md).

### 2.2.7

Moving the internet port now carries over cloned/live MAC, MTU (including under VLANs), and Smart Queue. Home and AP/router mode switching follow the live WAN port, with proper SQM and hardware-offload handling. Fixes banIP MaxMind block mode (WireGuard allow-through, regions, auto-sync, key preserved across sysupgrade), AbuseIPDB IPv6 filtering, Device Control daily budget timing and shared-person threshold, CPU governor persistence on boot, DHCP import comments/duplicates, VPN profile error handling, Tailscale login URL fallback, Content Filtering ads list, USB sharing unmount/NFS/SSD handling, and UI edge cases. **Keep settings from 2.0.0 through 2.2.6.** See [`docs/RELEASE-2.2.7.md`](docs/RELEASE-2.2.7.md).

### 2.2.6

Device control can limit a person’s devices to a shared number of traffic minutes. Firewall Log shows country flags and an AbuseIPDB lookup. banIP can take country lists from a MaxMind license key, and a country block includes WireGuard unless you let it through. All devices can import DHCP reservations from a GL.iNet dhcp file. Any Flint 4 socket can be the internet port. LuCI access sits under Advanced. **Keep settings from 2.0.0 through 2.2.5.** See [`docs/RELEASE-2.2.6.md`](docs/RELEASE-2.2.6.md).

### 2.2.5

USB sharing can start MiniDLNA for TVs, off until that switch is on. The VPN menu item is WireGuard, with a pre-shared key you can see and edit. banIP can allow only selected countries inbound, and Off still disables it. The Internet page names the 10G copper WAN, the SFP+ LAN port, the 2.5G ports, and the 1G ports. **Keep settings from 2.0.0 through 2.2.4.** See [`docs/RELEASE-2.2.5.md`](docs/RELEASE-2.2.5.md).

### 2.2.4

Patches three mt7996 bugs on the October driver, updates dnsproxy to 0.87.1, takes the sqm-scripts startup-failure fix, and moves Burrow to 0.3.2. Security gains Firewall Log, off until that page turns it on. Images are GL-BE14000 only. A clean flash is a basic router: Wi-Fi stays off until you turn it on, and that save brings 2.4, 5, and 6 GHz up without a reboot. Extra services stay off until their page turns them on. **Keep settings from 2.0.0 through 2.2.3.** See [`docs/RELEASE-2.2.4.md`](docs/RELEASE-2.2.4.md).

### 2.2.3

Stops `apk` from asking downloads.openwrt.org for a Burrow index that is not there, keeps the snapshot signing key selected, removes the LuCI Footstrap theme page, sends Proton the client version it currently accepts, and lets Connect register a tunnel key that is not there yet. **Keep settings from 2.0.0 through 2.2.2.** See [`docs/RELEASE-2.2.3.md`](docs/RELEASE-2.2.3.md).

### 2.2.2

Applies the Wi-Fi address check when Wi-Fi starts, skips another band’s address on the shared radio, ships `kmod-inet-diag` and `kmod-netlink-diag` in this image’s kernel, and saves Guest, beamforming, and panel-opacity settings the way the page shows them. **Keep settings from 2.0.0 through 2.2.1.** See [`docs/RELEASE-2.2.2.md`](docs/RELEASE-2.2.2.md).

### 2.2.1

Keeps a Wi-Fi band joinable when a hardware address is set, adds that setting to Guest and IoT, and shows Connected devices on the front panel. An address the radio cannot answer is skipped when Wi-Fi starts. **Keep settings from 2.0.0 through 2.2.0.** See [`docs/RELEASE-2.2.1.md`](docs/RELEASE-2.2.1.md).

### 2.2.0

Names the LAN and the mesh node a device is on, adds a front-panel slideshow (off until switched on) and On / Off / Idle controls, and shows the speed the WAN port negotiated. A hard wedge of the 10G WAN chip still needs a power cycle. **Keep settings from 2.0.0 through 2.1.5.** See [`docs/RELEASE-2.2.0.md`](docs/RELEASE-2.2.0.md).

### 2.1.5

Lists clients on every LAN the router holds, including idle wired devices (`STALE`/`DELAY`/`PROBE`) and Wi-Fi clients on another `usteer` mesh node. Adds **Tailscale** with `kmod-tun`, left disabled until turned on from **VPN → Tailscale**. **Keep settings.** See [`docs/RELEASE-2.1.5.md`](docs/RELEASE-2.1.5.md).

### 2.1.4

Guest Wi-Fi’s speed limit and the VPN client’s shaper start **Smart Queue** (`sqm` was written and `/etc/init.d/sqm` stayed disabled). A failed UPnP or Smart Queue start is shown on the page. **Keep settings.** See [`docs/RELEASE-2.1.4.md`](docs/RELEASE-2.1.4.md).

### 2.1.3

Turning **UPnP** on starts `miniupnpd` (the page used to set `enabled` and leave the init script disabled). **Smart Queue** accepts a download or upload of **0**, which leaves that direction unshaped. **Keep settings.** See [`docs/RELEASE-2.1.3.md`](docs/RELEASE-2.1.3.md).

### 2.1.2

Fixes turning **AdGuard Home** on. The first save writes `/srv/adguardhome/AdGuardHome.yaml`, OpenWrt has no `/srv`, and the old `mkdir()` did not create it, so the page said it could not write the settings. **Keep settings from 2.0.0, 2.1.0, or 2.1.1.** See [`docs/RELEASE-2.1.2.md`](docs/RELEASE-2.1.2.md).

### 2.1.1

Fixes two pages that died on open in 2.1.0: **Performance tuning** (`milkflint.tuning.status`) and **USB sharing** (`milkflint.usb.status`). Both scripts called `readfile` / `lsdir` without importing them, so rpcd returned `unknownError`. Same image otherwise. **Keep settings from 2.0.0 or 2.1.0.** See [`docs/RELEASE-2.1.1.md`](docs/RELEASE-2.1.1.md).

### 2.1.0

Stability and features on the same OpenWrt `main` / kernel **6.18** base. Fixes the `ap-mld` ethtool crash, allows US 6 GHz APs at 12 dBm LPI (`NO-OUTDOOR` stays), and adds opt-in **ACCESS Luci**, **Smart Queue** (installed, off), **USB sharing** (off), and a small **Performance tuning** page (flow offload, packet steering, CPU governor — no WED). **AdGuard Home v1.0.2** and **Burrow VPN v0.3.1**. **Keep settings from 2.0.0 is OK.** From 1.x or stock, do not keep settings. See [`docs/RELEASE-2.1.0.md`](docs/RELEASE-2.1.0.md).

### 2.0.0

Clean rebase onto stock upstream **OpenWrt `main`** (kernel **6.18**) for **GL-BE14000 (Flint 4)**. Ships the Monokai milk web UI at first boot and the 6 addon stacks (**Firewall Previews &amp; Diagnostics**, **Wi‑Fi Radar / Health / Mesh**, **Persistent AdGuard Home**, **Burrow VPN `v0.3.0` + IVPN**, **banIP**, and **Monokai Touchscreen UI &amp; LCD Setup**) with no default SQM or custom kernel tweaks. **Clean install required (do not keep settings).** See [`docs/RELEASE-2.0.0.md`](docs/RELEASE-2.0.0.md).

<h2><img src="https://img.shields.io/badge/%E2%97%8F-fc9867?style=flat-square" alt=""> Install</h2>

### 1. Grab the image

From [Releases](https://github.com/REFFIXX/MilkFlint4/releases), download **only**:

```text
milkflint4-*-glinet_gl-be14000-squashfs-sysupgrade.bin
```

Do **not** flash a factory / preloader image through GL.iNet recovery — leave the stock bootloader alone.

### 2. Flash (web UI — easiest)

**Keep settings: OFF** when flashing **3.2.0** from GL.iNet stock, official OpenWrt, or MilkFlint4 `1.x`. From **2.0.0** through **3.1.0**, keep settings is OK.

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
