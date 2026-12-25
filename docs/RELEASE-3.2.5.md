# MilkFlint4 3.2.5

OpenWrt `main` · kernel **6.18** · GL.iNet GL-BE14000 (Flint 4) only · **Monokai milk** theme.

## Highlights

### New

- **USB sharing, a new page** (by simonsolts)
  - Each USB disk has its own card with its free space and its shares. **Eject** it before you unplug it.
  - **Add a share** takes a few steps: choose the folder, who can open it, what each person can do, and if guests can open it.
  - Pause a share and resume it later. Its settings and files stay.
  - Choose folders for TVs and players (DLNA). They do not need a network share.
  - A disk and its shares come back after a restart and after a keep-settings upgrade.
  - File names with accents are correct on FAT32 and NTFS disks.
  - Format refuses if the disk is not the one the page showed, or if something still uses it.
  - **After the upgrade, make your shares again**, and choose your folders for TVs again. Old shares use a folder path that no longer works. The files on the disks stay. If sharing was off, all old shares are paused once, so they do not open with your first new share.
  - The page does not start NFS, and stops the NFS server that the page of 3.2.3 and 3.2.4 started. A setup made over SSH is left alone.
- **USB modem or phone as a backup connection**
  - A USB modem, or an Android phone with USB tethering, can take over when the main connection stops. Set it up in the new card on **Internet** or **Multi-WAN**.
  - Works with CDC Ethernet, RNDIS, NCM, QMI, and MBIM devices. A modem with a SIM asks for the APN, and for the PIN if the SIM has one.
  - One modem at a time, IPv4 only. iPhones do not work. The tests of the connection use up to about 30 MB of mobile data a month.
- **Cloudflare Tunnel**
  - A new page connects the router to a tunnel you made in the Cloudflare dashboard. Paste the token, turn it on, and the page shows the connection or the last error.
  - The page installs the program (about 9 MB), and the router installs it again by itself after a firmware upgrade.
- **AdGuard Home 1.0.3** with its redesigned interface.
- **Devices** shows online and offline devices in two groups. **Clear** takes devices that are gone off the list. A device you named or reserved stays, and a cleared device comes back when it connects.

### Fixed

- **Guest Wi-Fi, IoT Wi-Fi, and VLANs give devices an address.** The pages saved these networks without the option that turns DHCP on, so a device could join and got no IPv4 address. The upgrade repairs the networks you already have.
- **SSH keys on Router access work over HTTP.** With a key on the router, the page failed to load at `http://192.168.8.1`, and adding a key did nothing. It worked only over HTTPS.
- **A DNS server on another network of the router** works, such as a Pi-hole on a homelab VLAN. The firewall opens port 53 of that one server, and nothing else there.
- A VLAN with its own DNS server no longer has its lookups redirected to the router when **catch devices with their own DNS** is on.
- **IVPN sign-in works** in Burrow VPN. The request never left the router.
- **Device control** shows its live status again, and the **Content filtering** log opens again.
- The country database download in **banIP** ends as updated or failed. It could stay on “started” with the button locked.

### What you turn on stays on

- Multi-WAN, Tailscale, USB sharing, and the firewall log come back after a keep-settings upgrade. Before, their settings were kept, but the services stayed off.
- The system, Wi-Fi, and firewall logs survive a restart and a keep-settings upgrade: 3 MB for each system log, and 7 days or 32 MB for the firewall log. An upgrade to 3.2.5 turns this on once. You can turn it off on **Logs** and **Firewall log**.
- The **banIP** page keeps its blocked addresses and its graph.
- After a fresh flash, the **Firewall log**, **Live traffic**, the country database, and the 24-hour data history work at once. The extras stay off until you turn them on: AdGuard Home, Smart Queue, banIP, Multi-WAN, Tailscale, UPnP, and USB sharing.

### banIP: allow only these countries

- The country rules are there right after a restart. They needed a download before the internet was up, so they could be missing until a setting changed.
- The lists are updated daily, the old rules stay until the new ones are loaded, and the page says so if a list could not be downloaded.
- IPv6 on the WAN keeps working, and every connection in the internet zone is covered, such as a second WAN or a USB modem.

### Security

- Fixes from OpenWrt for the DNS and DHCP server (dnsmasq, among them CVE-2026-149676 and CVE-2026-133730), SSH (dropbear 2026.95), and OpenSSL 3.5.10.
- The firmware build now stops when OpenWrt fixes a hole in one of these packages and this firmware does not have the fix yet.

### Under the hood

- The Wi-Fi driver and core network packages are those of 3.2.3: `mt76`, `hostapd`, `netifd`, `uci`, and `firewall4`, with the three MilkFlint mt76 fixes.
- Burrow VPN **v0.4.1**, and updates of `odhcpd` (neighbour discovery relay fixes) and `ubox` (`logread` no longer hangs when a log server does not answer).
- The OpenWrt package feeds are pinned to one commit, so the same tag always builds the same packages.

## Upgrade notes

- **Keep settings: ON** when upgrading from **2.0.0** through **3.2.4**.
- **Keep settings: OFF** (`sysupgrade -n`) when coming from GL.iNet stock, official OpenWrt, or MilkFlint4 `1.x`.

## On-router checks

- A wired device and a phone both show online.
- The WAN link is up.
- Settings from the previous version are still there.
- Confirm all three Wi-Fi bands start and a client can associate on each band.
- Set a per-VLAN DNS server and confirm a client receives it in its DHCP lease; test a server on another VLAN too.
- Turn on Multi-WAN, Tailscale, and USB sharing in 3.2.4, upgrade with Keep settings, and confirm all three run without a visit to their pages.
- Restart, and confirm that **Logs**, **Firewall log**, and the AdGuard Home query log still show lines from before.
- Open **Devices**, turn a phone's Wi-Fi off, and confirm it moves to the offline group and can be cleared.
- Open **Device control** and **Content filtering** and confirm both load without an error.
- Confirm AdGuard Home reports v1.0.3 and opens its redesigned interface.
- Confirm Burrow accounts and instances are present, and that a tunnel can connect and disconnect.
- Open **USB sharing** and confirm a plugged-in disk shows its filesystem, and that Format asks for the disk name and refuses a disk whose size or serial number changed.
- Add a USB share, open it from a computer, pause and resume it, restart the router, and confirm that it opens again. Eject the disk, plug it in again, and confirm the same.
- Add a media library and confirm that a TV or player finds it.
- Plug in an Android phone with USB tethering, press **Use as backup…** on **Internet**, and confirm it says **Ready** while traffic stays on the WAN.
- Unplug the WAN cable and confirm a LAN device is back online through the phone, then plug it in and confirm new connections use the WAN.
- Do the same with a QMI or MBIM modem. The full list is in [`PLAN-usb-modem.md`](PLAN-usb-modem.md).
- Install Cloudflare Tunnel, save a token, turn it on, and confirm **Connected**, also after a restart.
- Without a modem, confirm that Multi-WAN is still off after the upgrade if it was off before.
