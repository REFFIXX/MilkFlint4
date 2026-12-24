# MilkFlint4 3.2.4

OpenWrt `main` · kernel **6.18** · GL.iNet GL-BE14000 (Flint 4) only · **Monokai milk** theme.

## Highlights

- **DNS per VLAN:** Set one or more IPv4 DNS servers in each network's DHCP settings under **Network → VLANs & ports**. Existing DHCP options are preserved. A server on another subnet can be announced when routes and firewall rules allow its DNS traffic.
- **Routed DNS servers:** The DNS page accepts a device DNS server on another IPv4 subnet. Network reachability still depends on routing and firewall policy.
- **AdGuard Home v1.0.3:** Updates the bundled server and its web interface to the current 1.0.3 release.

## Upgrade notes

- **Keep settings: ON** when upgrading from **2.0.0** through **3.2.3**.
- **Keep settings: OFF** (`sysupgrade -n`) when coming from GL.iNet stock, official OpenWrt, or MilkFlint4 `1.x`.

## On-router checks

- A wired device and a phone both show online.
- The WAN link is up.
- Settings from the previous version are still there.
- Set a per-VLAN DNS server and confirm a client receives it in its DHCP lease.
- Confirm AdGuard Home reports v1.0.3 and opens its updated interface.
