# MilkFlint4 3.2.5

OpenWrt `main` · kernel **6.18** · GL.iNet GL-BE14000 (Flint 4) only · **Monokai milk** theme.

## Highlights

- Carries forward the **3.2.4 VLAN DNS fixes**: per-VLAN DHCP DNS servers, including a DNS server on another subnet when routing and firewall rules permit it.
- Keeps the bundled **AdGuard Home v1.0.3** server and redesigned web interface.
- Builds that AdGuard Home web interface from `client_v2/`, which is the frontend tree the 1.0.3 source tarball actually ships.
- Updates the upstream `mt76`, `hostapd`, `netifd`, `uci`, `odhcpd`, `ubox`, and `firewall4` source pins.
- Drops MilkFlint mt76 patches whose fixes are now present in upstream mt76.
- Updates Burrow VPN to upstream **v0.4.1** while retaining MilkFlint's native settings RPC, Proton error details, IVPN integration, and provider package wiring.
- Keeps the GL-BE14000 board configuration, kernel 6.18, firewall/UI integration, and config-preserving upgrade path.

## Upgrade notes

- **Keep settings: ON** when upgrading from **2.0.0** through **3.2.4**.
- **Keep settings: OFF** (`sysupgrade -n`) when coming from GL.iNet stock, official OpenWrt, or MilkFlint4 `1.x`.

## On-router checks

- A wired device and a phone both show online.
- The WAN link is up.
- Settings from the previous version are still there.
- Confirm all three Wi-Fi bands start and a client can associate on each band.
- Set a per-VLAN DNS server and confirm a client receives it in its DHCP lease; test a server on another subnet when routing and firewall rules allow it.
- Confirm AdGuard Home reports v1.0.3 and opens its redesigned interface.
- Confirm Burrow accounts and instances are present, and that a tunnel can connect and disconnect.
