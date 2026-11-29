# MilkFlint4 1.7 — mbedtls 3.6.8 + Monokai dark default

Security and UI polish on top of **1.6.1**. Flash this if you are on **1.6** or
**1.6.1**. Keep settings is fine.

---

## Highlights

### TLS / crypto
- **mbedtls 3.6.7 → 3.6.8** (November 2026 advisory; release tarball hash pinned)

### UI look & feel
- **Monokai milk + dark** for new browsers (explicit **System** still follows the OS)
- First paint no longer flashes white on OS-light devices before CSS loads
- Light/dark body colour eases with theme motion tokens
- Home sparklines draw a clean flat on the first sample (no right-edge sliver)
- Page crawl covers **Startup** and **LCD Setup** (`verify-all-pages`)

### Hardening
- VPN client profiles: WireGuard keys and endpoint/mtu/port/keepalive/address bounds validated in `profile_ok`
- LCD Setup ACL: splash reload/restart only (`lcd-ctl` stays with Schedules crontab)
- AdGuard ACL: unused feed `update_check` / `update` removed while the MilkFlint package feed is off

Theme everywhere remains **Monokai milk**.

---

## Upgrade

- Sysupgrade: `milkflint4-1.7-*-glinet_gl-be14000-squashfs-sysupgrade.bin`
- Factory (fresh): `…-squashfs-factory.bin`

Compare the UI SHA-256 with this release page before confirming.
