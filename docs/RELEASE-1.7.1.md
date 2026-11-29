# MilkFlint4 1.7.1 — mbedtls 3.6.8 + Monokai dark default

Security and UI polish on top of **1.6.1**. This is the **only** 1.7-line
image to flash (the interim `v1.7` tag was withdrawn). Keep settings is fine
from MilkFlint4 **1.6** / **1.6.1**.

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

### Theme upgrade path
- Browsers that had **Follow system** before this line (stored as a missing
  `milkflint.theme` key) keep **system** after upgrade; only a truly empty
  browser defaults to **dark**

### Hardening
- VPN client profiles: WireGuard keys and endpoint/mtu/port/keepalive/address bounds validated in `profile_ok`
- LCD Setup ACL: splash reload/restart only (`lcd-ctl` stays with Schedules crontab)
- AdGuard ACL: unused feed `update_check` / `update` removed while the MilkFlint package feed is off

### Radar scan / 5 GHz recovery
- After a radar scan, if DFS non-occupancy left the home channel unusable (5 GHz
  stays down for ~30 minutes), MilkFlint moves that radio to **channel 36** so
  the band returns, and says so in the UI
- Nearby-network scan and radar scan cannot run at the same time on the shared
  MT7996 wiphy

### Nearby networks (shared phy)
- Sequential band scans now **keep** each band’s results before the next
  `FLUSH` (MT7996 one-phy). Previously the last band could wipe 2.4 / 5 GHz
  neighbours from the list while LuCI Channel Analysis still showed them

Theme everywhere remains **Monokai milk**.

---

## Upgrade

- Sysupgrade: `milkflint4-1.7.1-*-glinet_gl-be14000-squashfs-sysupgrade.bin`
- Factory (fresh): `…-squashfs-factory.bin`

Compare the UI SHA-256 with this release page before confirming.
