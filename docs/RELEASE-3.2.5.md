# MilkFlint4 3.2.5

OpenWrt `main` · kernel **6.18** · GL.iNet GL-BE14000 (Flint 4) only · **Monokai milk** theme.

## Highlights

- Carries forward the **3.2.4 VLAN DNS fixes**: per-VLAN DHCP DNS servers, including a DNS server on another subnet when routing and firewall rules permit it.
- A VLAN, or the home network, can use a DNS server on another network of the router, such as a Pi-hole on a homelab VLAN. The firewall now opens port 53 of that one server, and nothing else there. Before, an isolated VLAN got the address and could not reach it.
- **Devices** shows online and offline devices in two groups. **Clear** takes devices that are gone off the list. A device you named or reserved stays, and a cleared device comes back when it connects.
- **Device control** shows its live status again. It failed on every load since 2.2.7.
- The **Content filtering** log opens again.
- The country database download in **banIP** ends as updated or failed. It could stay on “started” with the button locked.
- A VLAN with its own DNS server no longer has its lookups redirected to the router when **catch devices with their own DNS** is on. The DNS server of the main network is set only on the **DNS** page, which also handles IPv6.
- Bundles the **AdGuard Home v1.0.3** server and redesigned web interface, built with Go 1.27.5.
- Builds that AdGuard Home web interface from `client_v2/`, which is the frontend tree the 1.0.3 source tarball actually ships.
- Updates `odhcpd` (neighbour discovery relay fixes) and `ubox` (`logread` no longer hangs when the log service or a remote log server does not answer).
- Keeps the Wi-Fi driver and core network packages of 3.2.3: `mt76`, `hostapd`, `netifd`, `uci`, and `firewall4`, with the three MilkFlint mt76 fixes.
- Updates Burrow VPN to upstream **v0.4.1** while retaining MilkFlint's native settings RPC, Proton error details, IVPN integration, and provider package wiring.
- **Works from the first boot**
  - The **Firewall log**, the blocked probes on **Live traffic**, and the 24-hour data history are on after a fresh flash. The country database downloads itself, and updates itself every 30 days.
  - The extras stay off until you turn them on: AdGuard Home, Smart Queue, banIP, Multi-WAN, Tailscale, UPnP, and USB sharing.
- **What you turn on stays on**
  - Multi-WAN, Tailscale, and USB sharing (Samba, network discovery, and DLNA) come back after a keep-settings upgrade. Before, their settings were kept, but the services stayed off.
  - The firewall log starts again after an upgrade. Its switch showed on, but nothing was logged.
- **Logs survive a restart**
  - The system, Wi-Fi, and firewall logs are kept on the router's storage, with a limit: 3 MB for each system log, and 7 days or 32 MB for the firewall log. An upgrade to 3.2.5 turns this on once. You can turn it off on **Logs** and **Firewall log**.
  - Saving the firewall log works. The switch was there before, but no line was ever written, and **Clear** did not clear.
  - A keep-settings upgrade keeps the firewall log too.
  - The **banIP** page keeps its blocked addresses and its graph.
- **banIP: allow only these countries**
  - The country rules are there right after a restart. They needed a download before the internet was up, so they could be missing until a setting changed.
  - The lists are updated daily, the old rules stay until the new ones are loaded, and the page says so if a list could not be downloaded.
  - IPv6 on the WAN keeps working: neighbour discovery and the provider's router are not treated as another country.
  - Every connection in the internet zone is covered, such as a second WAN or a USB modem.
- **Security fixes** from OpenWrt for the DNS and DHCP server (dnsmasq, among them CVE-2026-149676 and CVE-2026-133730), SSH (dropbear 2026.95), and OpenSSL 3.5.10. The firmware build now stops when OpenWrt fixes a hole in one of these packages and this firmware does not have the fix yet.
- **Guest Wi-Fi and VLANs give devices an address.** The pages saved these networks without the option that turns DHCP on, so a device could join and got no IPv4 address. The upgrade repairs the networks you already have.
- **SSH keys on Router access work over HTTP.** With a key on the router, the page failed to load at `http://192.168.8.1`, and adding a key did nothing. It worked only over HTTPS.
- **IVPN sign-in works** in Burrow VPN. The request never left the router, and the page said that the connection failed.
- **USB sharing, a new page** (by simonsolts)
  - Each USB disk has its own card with its free space and its shares. **Eject** it before you unplug it.
  - **Add a share** takes a few steps: choose the folder, who can open it, what each person can do, and if guests can open it.
  - Pause a share and resume it later. Its settings and files stay.
  - Choose folders for TVs and players (DLNA). They do not need a network share.
  - A disk and its shares come back after a restart and after a keep-settings upgrade.
  - People with a share account can save files on the disk. File names with accents are correct on FAT32 and NTFS disks.
  - Format refuses if the disk is not the one the page showed, or if something still uses it. If a disk cannot be mounted, its empty folder is removed, so nothing is saved on the router itself.
  - The page does not start NFS, and stops the NFS server that the page of 3.2.3 and 3.2.4 started. A setup made over SSH is left alone.
  - **After the upgrade, make your shares again**, and choose your folders for TVs again. Old shares use a folder path that no longer works. The files on the disks stay. If sharing was off, all old shares are paused once, so they do not open with your first new share.
- **Cloudflare Tunnel**
  - A new page connects the router to a tunnel you made in the Cloudflare dashboard. Paste the token, turn it on, and the page shows the connection or the last error.
  - The program is not in the image. The page installs it (about 9 MB), and the router installs it again by itself after a firmware upgrade.
- **USB modem or phone as a backup connection**
  - A USB modem, or an Android phone with USB tethering, can take over when the main connection stops. Set it up in the new card on **Internet** or **Multi-WAN**.
  - Works with CDC Ethernet, RNDIS, NCM, QMI, and MBIM devices. A modem with a SIM asks for the APN, and for the PIN if the SIM has one.
  - Setting one up turns Multi-WAN on. Without a modem set up, nothing changes.
  - One modem at a time, IPv4 only. iPhones do not work.
  - The tests of the connection use up to about 30 MB of mobile data a month.
- **Pre-release audit and reliability fixes**
  - USB format refuses mount, share, account, sharing, and DLNA changes while a format is running. The page locks those controls, shows that a format is running, and unlocks them when it finishes.
  - The format script rechecks the disk size and serial number after unmount and again before `mkfs`, so a swapped disk is not erased.
  - If the format script stops before it finishes, the format status is marked as an error instead of staying `running`.
  - Creating a share account writes `/etc/passwd` and `/etc/group` through a temporary file, keeps those files readable (`0644`), and gives the new user a free id from 1000. The previous rewrite could leave the files unreadable to ubusd, and the next free id could be 65535.
  - The USB folder list ignores a late reply for a disk the page is no longer showing.
  - Content filtering clears the previous “applied” message when the policy is edited again.
  - `/etc/milkflint` is created with mode `0700` by notifications, device control, network quality, and data statistics.
  - A release tag must match `CONFIG_VERSION_NUMBER` in `milkflint/diffconfig` before the firmware publish step runs.
  - dnsproxy builds with the pinned Go 1.27 toolchain, the same host compiler AdGuard Home uses.
- **Firmware build**
  - Pins the four OpenWrt package feeds to one commit, so the same tag always builds the same packages.
  - A newer upstream package is a notice and no longer stops the build. A new security advisory still does.
  - Caches downloads and compiler output between firmware builds, and keeps `CONFIG_DEVEL`, `CONFIG_AUTOREMOVE`, and `CONFIG_CCACHE` through `make defconfig`.
  - Installs the feed host tools AdGuard Home and the Go toolchain need, including `node` and `golang-bootstrap`.
  - Leaves the unused video feed out, so its Qt Kconfig cycle does not break `defconfig`.
- Keeps the GL-BE14000 board configuration, kernel 6.18, firewall/UI integration, and config-preserving upgrade path.

## Upgrade notes

- **Keep settings: ON** when upgrading from **2.0.0** through **3.2.4**.
- **Keep settings: OFF** (`sysupgrade -n`) when coming from GL.iNet stock, official OpenWrt, or MilkFlint4 `1.x`.

## Tested

- In a virtual OpenWrt router: the first boot, a restart, a keep-settings upgrade, LAN, DNS, IPv6, a VLAN, a DNS server on another network, UPnP, SSH keys, time limits, content filtering, and Multi-WAN failover.
- Not tested on a Flint 4 before the release: Wi-Fi, USB disks, a USB modem, and a TV as a media player.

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
