# MilkFlint4 2.1.5

MilkFlint4 2.1.5 lists clients on every LAN the router holds, including idle wired devices and phones on another mesh node, and adds Tailscale with the TUN driver it needs. Tailscale stays off until its page turns it on. Keep settings from 2.0.0 through 2.1.4.

## Fixes

- **Clients on another VLAN.** All devices and Home counted a neighbour only when it sat in the main LAN subnet. A live client on a guest or other interface subnet, still present in the neighbour table, showed as offline. Neighbours now match every local IPv4 subnet the router itself has an address on. The internet side and a /32 tunnel address stay out.
- **Idle wired devices.** A device you can still open by its address sits in the kernel’s STALE state between packets. The list required REACHABLE, so it looked offline. STALE, DELAY, PROBE, and a permanent neighbour count as online. FAILED and INCOMPLETE stay offline.
- **Wi-Fi clients on another mesh node.** Stations associated only with a remote usteer access point were missing from this router’s hostapd list, so they showed as wired with no network name, band, or signal. Those stations now come from usteer. Signal, network name, and band show. Byte totals, link rate, and connected time stay blank when usteer does not send them.

## Tailscale

- **kmod-tun and tailscale.** Both are in the image. The TUN driver has to be built with this kernel; the public package feed’s kmod-tun is for another kernel, which is why installing Tailscale stopped on “kmod-tun is not available”.
- **Off until you turn it on.** The image leaves Tailscale’s service disabled, including on a new router and on the first boot of this version. People who never use it do not get the daemon or its UDP port.
- **Tailscale page.** Under VPN: a switch, the connection state, and Tailscale’s login link. Logging in from the page does not hand the router’s DNS to Tailscale and does not accept other nodes’ routes. Exit node and subnet routing stay on the command line. Turning the switch off stops the daemon and keeps the login for next time. Log out removes this router from the tailnet.

## On the router

- A wired device and a phone both show online.
- The WAN link is up.
- Settings from the previous version are still there.
