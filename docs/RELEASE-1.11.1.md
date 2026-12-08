# MilkFlint4 1.11.1

MilkFlint4 **1.11.1** is a small hotfix for the GL.iNet GL-BE14000 (Flint 4).

## Fixes

- **banIP after VPN removal:** Removing the WireGuard VPN now removes its `wg_out` interface from banIP's saved IPv4 and IPv6 WAN interface selections. If banIP is enabled, MilkFlint restarts it after applying the cleanup. This prevents banIP from stopping with `no wan interface 'wg_out'` after the VPN is removed.

## Upgrade files

- **Keep settings (Sysupgrade):** `milkflint4-1.11.1-*-glinet_gl-be14000-squashfs-sysupgrade.bin`
- **Fresh install (Factory):** `milkflint4-1.11.1-*-glinet_gl-be14000-squashfs-factory.bin`

Verify the published SHA-256 checksum for your chosen file before flashing.
