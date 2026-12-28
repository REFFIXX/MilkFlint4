> [!IMPORTANT]
> **MilkFlint4 is now [LinkWRT](https://github.com/REFFIXX/LinkWRT).** The same firmware with a more professional name and look, and one home for all five routers. New versions come only there.
>
> **Your settings come along.** Get the `sysupgrade.bin` for your Flint 4 from [LinkWRT 4.0.0](https://github.com/REFFIXX/LinkWRT/releases/tag/v4.0.0-gl-be14000), open **System → Upgrade**, choose the file, and leave Keep settings on. Everything here stays online.

<p align="center">
  <a href="https://milkflint.dk/demo4/"><img src="docs/media/readme/hero.svg" width="100%" alt="MilkFlint4. The Flint 4, unlocked. For the GL-BE14000: Wi-Fi 7, two 10G ports, a touchscreen, kernel 6.18."></a>
</p>

<p align="center">
  <b>Stock OpenWrt, a UI you will enjoy, and everything your home network needs.</b><br>
  No account. No cloud. Full LuCI when you want it.
</p>

<p align="center">
  <a href="https://github.com/REFFIXX/MilkFlint4/releases/latest"><img src="https://img.shields.io/github/v/release/REFFIXX/MilkFlint4?label=release&color=ff6188&style=flat-square&labelColor=2d2a2e" alt="Latest release"></a>
  <a href="https://github.com/REFFIXX/MilkFlint4/actions/workflows/check.yml"><img src="https://img.shields.io/github/actions/workflow/status/REFFIXX/MilkFlint4/check.yml?branch=main&label=checks&style=flat-square&labelColor=2d2a2e" alt="Checks"></a>
  <a href="https://openwrt.org"><img src="https://img.shields.io/badge/base-OpenWrt%20main-78dce8?style=flat-square&labelColor=2d2a2e" alt="OpenWrt main"></a>
  <a href="https://milkflint.dk/demo4/"><img src="https://img.shields.io/badge/live%20demo-try%20it-a9dc76?style=flat-square&labelColor=2d2a2e" alt="Live demo"></a>
  <a href="https://milkflint.dk"><img src="https://img.shields.io/badge/website-milkflint.dk-ab9df2?style=flat-square&labelColor=2d2a2e" alt="milkflint.dk"></a>
</p>

<p align="center">
  <b><a href="https://milkflint.dk/demo4/">▶ Try the live demo</a></b> &nbsp;·&nbsp;
  <a href="https://github.com/REFFIXX/MilkFlint4/releases/latest">Download</a> &nbsp;·&nbsp;
  <a href="#-install">Install</a> &nbsp;·&nbsp;
  <a href="https://github.com/REFFIXX/MilkFlint4/wiki">Wiki</a>
</p>

<p align="center">
  <a href="https://milkflint.dk/demo4/#/traffic-flow"><img src="docs/media/readme/live-traffic-loop.webp" width="100%" alt="Live Traffic in MilkFlint4: connections move over a 3D globe and through the router to each device"></a><br>
  <sub><b>Live Traffic</b>, from the demo. Turn the globe, click a country, or replay the last 10 minutes.</sub>
</p>

**MilkFlint4 3.2.13** is open-source firmware for the **GL.iNet Flint 4 (`GL-BE14000`)**, and only for that router. It is stock **OpenWrt `main`** with open Wi‑Fi drivers and a fast web UI for everything you do every day.

Have a **Flint 2**? Its sister is **[MilkFlint2](https://github.com/REFFIXX/MilkFlint2)**: the same UI, the same OpenWrt, and the same fixes. In **beta** for the **[Beryl AX](https://github.com/REFFIXX/MilkBerylAX)**, the **[Beryl 7](https://github.com/REFFIXX/MilkBerylBeryl7)**, and the **[Brume 2](https://github.com/REFFIXX/MilkBrume2)**, and as **[MilkUI](https://github.com/REFFIXX/MilkUI)** for other routers with OpenWrt.

> [!TIP]
> **From MilkFlint4 2.0.0–3.2.12:** leave **Keep settings** on.
> **From GL.iNet stock, official OpenWrt, or 1.x:** turn **Keep settings** off (or run `sysupgrade -n`).

<h2><img src="https://img.shields.io/badge/%E2%97%8F-a9dc76?style=flat-square" alt=""> Live demo</h2>

Click around in the real UI at **[milkflint.dk/demo4](https://milkflint.dk/demo4/)**. No login and no router needed.

<table>
  <tr>
    <td width="50%"><a href="https://milkflint.dk/demo4/#/dashboard"><img src="docs/media/readme/home.png" alt="Home: ping, internet, Wi-Fi, and devices"></a></td>
    <td width="50%"><a href="https://milkflint.dk/demo4/#/vlans"><img src="docs/media/readme/vlans.png" alt="VLANs and Ports: a map of the sockets on the router"></a></td>
  </tr>
</table>

<h2><img src="https://img.shields.io/badge/%E2%97%8F-ff6188?style=flat-square" alt=""> Features</h2>

<table>
  <tr>
    <td width="50%" valign="top">
      <p><b>🛟 You can’t lock yourself out</b><br>
      A change that cuts you off <b>goes back by itself</b> after about a minute. The firewall shows what a change does before you save it, and snapshots take you back to settings that worked.</p>
    </td>
    <td width="50%" valign="top">
      <p><b>🌍 See your network live</b><br>
      <b>Live Traffic</b> draws every connection on a <b>3D globe</b> or a <b>flat map</b>, with filters, speeds, and replay. The world map and the country data are on the router, so nothing is sent away.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <p><b>📱 A page for every device</b><br>
      Its data use, blocked sites, a <b>speed limit</b>, pause, its own <b>icon</b>, and the VPN on or off for only that device. Schedules and daily limits are in <b>Device Control</b>.</p>
    </td>
    <td width="50%" valign="top">
      <p><b>🔔 It tells you first</b><br>
      <b>Alerts on your phone</b> for a new device, internet down, an attack blocked, or new firmware. A <b>Weekly Report</b> of data, outages, and blocked threats stays on the router.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <p><b>🔐 VPN without the pain</b><br>
      <b>Burrow VPN</b> for ProtonVPN, Mullvad, NordVPN, AirVPN, IVPN, and WireGuard. Kill switch, server rotation, and a VPN for each device or VLAN. <b>AmneziaWG</b> for networks that block VPNs, <b>Tailscale</b>, and <b>Cloudflare Tunnel</b>.</p>
    </td>
    <td width="50%" valign="top">
      <p><b>🛡️ Block the bad stuff</b><br>
      <b>AdGuard Home</b> with history that survives a restart, <b>Content Filtering</b> of apps and sites for each person, and <b>banIP</b> on every internet line.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <p><b>📡 Wi‑Fi 7 and mesh</b><br>
      2.4, 5, and 6 GHz with <b>MLO</b>, on the open <code>mt76</code> driver. Guest and IoT networks, a radar of nearby networks, DFS scan, roaming (802.11r/k/v and <code>usteer</code>), and <code>mesh11sd</code>.</p>
    </td>
    <td width="50%" valign="top">
      <p><b>🎮 Low ping under load</b><br>
      <b>Smart Queue</b> (CAKE) measures your line and suggests the limits, so a big download does not ruin a game. <b>Network Quality</b> gives your line a score, and <b>iPerf3</b> tests the speed at home.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <p><b>🔀 VLANs you can understand</b><br>
      A map of the real sockets on the router. Click a port or a Wi‑Fi name into a network, give it its own DNS, and keep guests and <b>IoT</b> away from the rest.</p>
    </td>
    <td width="50%" valign="top">
      <p><b>🌐 Always online</b><br>
      <b>Multi‑WAN</b> moves to the next line when one fails. A <b>USB modem or a phone</b> can be the backup.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <p><b>⌨️ A terminal in the browser</b><br>
      The command line of your router, in Monokai colours, with copy and paste. No SSH program needed.</p>
    </td>
    <td width="50%" valign="top">
      <p><b>🐢 What changed, and why is it slow?</b><br>
      <b>History</b> has every change of your settings and the way back. <b>Why Is It Slow?</b> finds the cause and says what to do.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <p><b>💾 Your own small NAS</b><br>
      Share a USB disk with people and rights, back up a Mac with <b>Time Machine</b>, or play films on the TV. Format as ext4 or exFAT, and eject safely.</p>
    </td>
    <td width="50%" valign="top">
      <p><b>🖥️ Touchscreen and fan</b><br>
      The front screen wears <b>Monokai milk</b> too. Set its brightness, sleep, lock, clock, and weather, and choose <b>Quiet</b>, <b>Cooler</b>, or <b>Coolest</b> for the fan.</p>
    </td>
  </tr>
</table>

**Monokai milk** from the first start, with Honey milk, Plain milk, Moss, and Minimamilk one click away. Press `Ctrl+K` to find any page. **Why?** explains the choices that matter. Sharing, blocking, VPN, and Smart Queue stay **off until you turn them on**.

<h2><img src="https://img.shields.io/badge/%E2%97%8F-fc9867?style=flat-square" alt=""> Hardware</h2>

<table>
  <tr>
    <td width="170" align="center" valign="middle"><b>Processor</b></td>
    <td>MediaTek MT7988A (Filogic 880), 4 × Arm Cortex‑A73</td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><b>Memory</b></td>
    <td>2 GB RAM · 64 GB flash</td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><b>Wi‑Fi 7</b></td>
    <td>2.4 GHz up to 688 Mbit/s · 5 GHz up to 4323 Mbit/s · 6 GHz up to 8646 Mbit/s, with 320 MHz channels and MLO</td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><b>10G</b></td>
    <td><b>WAN/LAN 1</b> (RJ45, internet by default) and <b>SFP+</b> (LAN by default)</td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><b>2.5G</b></td>
    <td><b>WAN/LAN 2</b> and <b>LAN 3–5</b></td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><b>1G</b></td>
    <td><b>LAN 6–9</b></td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><b>USB</b></td>
    <td>USB‑A and USB‑C, for disks, modems, and phones</td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><b>Screen</b></td>
    <td>2.4‑inch touchscreen</td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><b>Cooling</b></td>
    <td>Fan, and you choose when it starts</td>
  </tr>
</table>

Speeds are the maximum that GL.iNet gives for each band.

<h2><img src="https://img.shields.io/badge/%E2%97%8F-78dce8?style=flat-square" alt=""> What’s in the image</h2>

<table>
  <tr>
    <td width="170" align="center" valign="middle"><b>Base</b></td>
    <td>Stock <b>OpenWrt <code>main</code></b>, kernel <b>6.18</b>, <code>glinet_gl-be14000</code>. Open Wi‑Fi drivers</td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><b>UI</b></td>
    <td><code>milkflint-ui</code>, <code>luci</code>, <code>luci-ssl</code>, <code>luci-theme-footstrap</code>, <code>uhttpd-mod-ucode</code></td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><b>Wi‑Fi &amp; mesh</b></td>
    <td><code>kmod-mt7996e</code>, <code>wpad-mbedtls</code>, <code>usteer</code>, <code>mesh11sd</code>, <code>vxlan</code></td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><b>Network</b></td>
    <td><code>mwan3</code>, <code>sqm-scripts</code>, <code>miniupnpd-nftables</code>, <code>nlbwmon</code>, <code>ddns-scripts</code>, <code>gre</code>, <code>kmod-nft-tproxy</code>, <code>kmod-nft-socket</code>, <code>kmod-tcp-bbr</code></td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><b>DNS &amp; blocking</b></td>
    <td><code>adguardhome</code>, <code>dnsproxy</code>, <code>dnsmasq-full</code> (<code>nftset</code>), <code>banip</code></td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><b>VPN</b></td>
    <td><code>burrow</code> with <code>airvpn</code>, <code>proton</code>, <code>ivpn</code>, <code>mullvad</code>, <code>nord</code>, <code>wireguard</code> · <code>kmod-wireguard</code>, <code>kmod-amneziawg</code>, <code>tailscale</code></td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><b>USB</b></td>
    <td><code>samba4-server</code>, <code>minidlna</code>, <code>wsdd2</code>, <code>nfs-kernel-server</code>, ext4 / exFAT / NTFS3 / FAT, <code>uqmi</code>, <code>umbim</code>, <code>usb-modeswitch</code></td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><b>Touchscreen</b></td>
    <td><code>glinet-panel-ui</code>, <code>udhcpsnoop</code>, <code>milkflint4-lcd-control</code></td>
  </tr>
</table>

More is one click away in **Software & Packages** (`apk`).

<h2><img src="https://img.shields.io/badge/%E2%97%8F-ab9df2?style=flat-square" alt=""> Tested before every release</h2>

A release goes out only after it passes all of these:

- **Two virtual routers.** One turns every feature on, upgrades, and checks that your settings still work. The other gets a clean flash and a power cut.
- **Real packets** through the firewall, Device Control, and the VPN, to see what gets through and what does not.
- **The image itself**, to see that no package is missing.

<h2><img src="https://img.shields.io/badge/%E2%97%8F-ffd866?style=flat-square" alt=""> Releases</h2>

### 3.2.13

**New:** a **live log** in AdGuard Home, an **iPhone** as your backup internet, **DNS servers you allow** while encrypted DNS is blocked, and **your own files** in every backup and upgrade. **Fixed:** **Smart Queue** runs on the internet port. It started on a leftover example port, so it did not keep your line smooth. The upgrade puts it right and keeps your speeds. **Keep settings from 2.0.0 through 3.2.12.** See the [3.2.13 release notes](docs/RELEASE-3.2.13.md).

### 3.2.12

**New:** **Upgrade** finds and gets the newest version with one button. **Internet from another Wi-Fi**, also as a backup for the cable. **Eight guest and IoT networks**, each with its own VLAN and roaming. The **Terminal** shows the icons of your prompt and takes a font of your own. **Packages from a file** come back after an upgrade. **Fixed:** Live Traffic shows the real speed with hardware offload on, and Wi-Fi Health goes by the signal. **Keep settings from 2.0.0 through 3.2.11.** See the [3.2.12 release notes](docs/RELEASE-3.2.12.md).

### 3.2.11

**New:** a **Terminal** in the browser, a flat **2D map** in **Live Traffic** that can fill the window, **History** of every change of your settings with a way back, and **Why Is It Slow?**, which gives one answer. **Keep settings from 2.0.0 through 3.2.10.** See the [3.2.11 release notes](docs/RELEASE-3.2.11.md).

### 3.2.10

**Fixed:** a **theme** that you made yourself stays after a reload. **VLANs** never leave a port or a Wi-Fi without a network. A device whose name has a `_` can be saved. **Access point mode** works with a provider that uses a VLAN. A name with a hidden second line is refused everywhere. **Keep settings from 2.0.0 through 3.2.9.** See the [3.2.10 release notes](docs/RELEASE-3.2.10.md).

### 3.2.9

**New:** **Mesh** works with or without a cable, and a **live map** shows your routers and how strong each link is. **Wi-Fi Roaming** moves a phone with a weak signal, and the phone stays online. The whole UI is **calmer**: names and controls first, explanations behind a small **?**, and **Wi-Fi Driver** is new from the ground up. The **packages** that you installed come back after an upgrade, from the next one on. **Languages** for LuCI and for the weather and the date on the front panel. **Keep settings from 2.0.0 through 3.2.8.** See the [3.2.9 release notes](docs/RELEASE-3.2.9.md).

### 3.2.8

**New:** a **Fan** card in Performance Tuning, where you choose when the fan starts, an **icon** for each device, and an **iPerf3** server for speed tests at home. The **Burrow VPN** page is much easier to read. **Fixed:** Content Filtering did not block most apps, such as TikTok, and said that it did. Home called all Wi-Fi temperatures "2.4 GHz". Main Network can use a DNS server on another VLAN. A Time Machine backup filled the system log. A release now also waits for tests that send real packets. **Keep settings from 2.0.0 through 3.2.7.** See the [3.2.8 release notes](docs/RELEASE-3.2.8.md).

### 3.2.7

**Undo by itself:** a change that locks you out goes back after about a minute. **A page for each device** with its data, blocked sites, VPN, pause, and a new **speed limit**. **Alerts on your phone** for a new device, internet down, an attack blocked, and new firmware. A **Weekly Report** of data, outages, blocked threats, and Wi-Fi health. **Smart Queue** measures your line and suggests the limits. **Fixed:** with the kill switch off, devices could go around a working VPN that was quiet for a while. **Keep settings from 2.0.0 through 3.2.6.** See the [3.2.7 release notes](docs/RELEASE-3.2.7.md).

### 3.2.6

Moves to OpenWrt `main` of 24 December 2026, with the newer Wi-Fi driver (`mt76`) and the network packages that belong to it. Brings **banIP 2.0.1**, which now protects every internet line, a **Live Traffic** page with filters, speeds, and replay, and **AmneziaWG** in **Send Through a VPN**, for networks that block VPNs. **USB Sharing** now shows what a format deletes, and each step of it. **Fixed:** Data Usage counted far too much with hardware flow offload on, devices went around a working VPN with the kill switch off, and Multi-WAN could cut the VPN off. **Keep settings from 2.0.0 through 3.2.5.** See the [3.2.6 release notes](docs/RELEASE-3.2.6.md).

### 3.2.5

**New:** a rebuilt **USB sharing** page, a USB modem or Android phone as a backup internet connection, **Cloudflare Tunnel**, and AdGuard Home 1.0.3 with its redesigned interface. **Devices** shows online and offline devices apart. **Fixed:** guest, IoT, and VLAN devices get an address, SSH keys on **Router access** work over HTTP, a DNS server on another network can be used, and IVPN sign-in works. Multi-WAN, Tailscale, USB sharing, and the logs stay on after an upgrade. Includes security fixes for dnsmasq, dropbear, and OpenSSL. Held core packages (`mt76`, `hostapd`, `netifd`, `uci`, `firewall4`) are the same as in 3.2.3. **Keep settings from 2.0.0 through 3.2.4**, and make your USB shares again after the upgrade. See the [3.2.5 release notes](docs/RELEASE-3.2.5.md).

All downloads are in [Releases](https://github.com/REFFIXX/MilkFlint4/releases).

<h2><img src="https://img.shields.io/badge/%E2%97%8F-fc9867?style=flat-square" alt=""> Install</h2>

### 1. Grab the image

From [Releases](https://github.com/REFFIXX/MilkFlint4/releases), download **only**:

```text
milkflint4-*-glinet_gl-be14000-squashfs-sysupgrade.bin
```

Do **not** flash a factory / preloader image through GL.iNet recovery — leave the stock bootloader alone.

### 2. Flash (web UI — easiest)

**Keep settings: OFF** when flashing **3.2.13** from GL.iNet stock, official OpenWrt, or MilkFlint4 `1.x`. From **2.0.0** through **3.2.12**, keep settings is OK.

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

<h2><img src="https://img.shields.io/badge/%E2%97%8F-78dce8?style=flat-square" alt=""> Help</h2>

* [Wiki](https://github.com/REFFIXX/MilkFlint4/wiki): how to set things up, step by step
* [Q&A](https://github.com/REFFIXX/MilkFlint4/discussions/categories/q-a): questions about your setup
* [Report a bug or suggest an idea](CONTRIBUTING.md): what to write, so that we can help quickly
* [milkflint.dk](https://milkflint.dk/) · [GL.iNet forum](https://forum.gl-inet.com) · [OpenWrt forum](https://forum.openwrt.org)

<h2><img src="https://img.shields.io/badge/%E2%97%8F-ab9df2?style=flat-square" alt=""> License</h2>

GPL-2.0, as OpenWrt. See `COPYING` and `LICENSES/`.

<h2><img src="https://img.shields.io/badge/%E2%97%8F-a9dc76?style=flat-square" alt=""> Want to help?</h2>

- ⭐ **Star the repo**, so that more people find it.
- 💬 **[Open an issue](https://github.com/REFFIXX/MilkFlint4/issues/new/choose)** and tell us what works on your router, and what does not.
- 🧈 Have a Flint 2? You can have the whole thing **today**: [MilkFlint2](https://github.com/REFFIXX/MilkFlint2). Any other router with OpenWrt: [MilkUI](https://github.com/REFFIXX/MilkUI)

<br>

<p align="center">
  <b>Smooth. Milky. AMAZE AMAZE.</b><br>
  <sub>MilkFlint4 is a community project for <a href="https://openwrt.org">OpenWrt</a>, and not made by GL.iNet or the OpenWrt project.</sub>
</p>
