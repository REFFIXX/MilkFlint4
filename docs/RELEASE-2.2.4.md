# MilkFlint4 2.2.4

MilkFlint4 2.2.4 patches three bugs in the October mt7996 driver, updates dnsproxy, sqm-scripts, and Burrow, and keeps a clean flash as a basic router. Extra features stay off until their page turns them on. Keep settings from 2.0.0 through 2.2.3.

## Wi-Fi driver

The image stays on the October mt76 pin. These three fixes are local patches. The driver is not rebased.

- **VHT MCS 10 and 11 keep a power limit.** The rate table padded those two rates with zeros, and the firmware then capped them at power 0. They now use the MCS 9 limit for the same bandwidth.
- **A short TX-free event no longer drops the frames already freed.** The walk stops at the end of the event and the free list is still consumed. The same one-word change exists upstream for other MediaTek drivers. This image only changes mt7996.
- **The radio is set up before it is registered.** EEPROM, MAC, beamforming, and the duplicate WTBL run before the interface is offered to the system. If EEPROM or beamforming fails, the radio does not register. The LED mux still runs after registration, which is when the LED pin is known.

## Packages

- **dnsproxy 0.87.1.** The image builds `package/milkflint/dnsproxy` at 0.87.1, which updates Go and fixes a panic (GHSA-8xv2-p3c9-j63f). Encrypted DNS stays off until the DNS page turns it on.
- **sqm-scripts reports a failed start.** One commit past the feed, from 20 October 2026. If shaping does not start, the script returns that failure instead of publishing success. Smart Queue stays off until its page turns a queue on. CAKE is unchanged.
- **Burrow 0.3.2.** The pin moves to `01156582`. Proton sign-in still sends `linux-vpn-gui@7.0.0`. 0.3.2 adds a choice for the TLS fingerprint of a tunnel’s AdGuard connection. Tunnels stay off until you connect one.
- **Firewall log.** The image compiles [luci-app-log](https://github.com/REFFIXX/luci-app-log) `19c6e87` (`luci-app-log-viewer` 5.0.0) and its GeoIP library. Security → Firewall Log is the page for it. Logging stays off until that page turns it on. It records packets the firewall is about to drop. Country names stay blank until you download the local database from that page.

## Clean install

A flash with Keep settings off is a wired router: LAN, DHCP, the firewall, and the provider’s DNS. Wi-Fi stays off until you name it on Networks & radios. The fresh-install country is GB until you save the country the router is in.

These stay off until their own page turns them on: AdGuard Home, banIP, Smart Queue, UPnP, Multi-WAN, USB sharing (Samba, NFS, and Windows discovery), encrypted DNS, Tailscale, and firewall logging. A keep-settings upgrade from 2.0.0 through 2.2.3 keeps the services you already enabled.

## Interface

- **Menu.** Home, then Internet, then Devices, Wi-Fi, and Speed. LAN comes before IPv6. Firewall Log sits under Firewall, then ACCESS Luci, then Router access. Name & time sits near the top of System.
- **Performance tuning is unchanged in what it sets.** Software flow offload on, hardware flow offload off, packet steering Standard, CPU governor schedutil. Hardware flow offload stays off while Smart Queue is on, and both pages say so. No Wireless Ethernet Dispatch, no extra sysctls.
- **Content filtering no longer mentions Wireless Ethernet Dispatch.** It says it filters DNS, needs AdGuard Home, and leaves Smart Queue and flow offload as you set them.
- **Turning Wi-Fi on after a clean install does not need a reboot.** Save reloads the radios that are already registered. 2.4 and 5 GHz start as WPA2/WPA3. 6 GHz starts as WPA3. A 6 GHz card left off no longer blocks that save, and an open 6 GHz network is OWE (encrypted, no password). WPA2 is not offered on 6 GHz.
- **SYN flood protection is one shared limit.** The firewall accepts 200 new connections a second to the router, counted together, not per device. The page says so.
- **GL-MT6000 is not in this tree.** Device tree, image recipe, board setup, and U-Boot for Flint 2 are removed. Images are GL-BE14000 only. The upgrade page still recognizes a Flint 2 filename so it is not treated as this firmware.

## On the router

- A wired device and a phone both show online.
- The WAN link is up.
- Settings from the previous version are still there.
