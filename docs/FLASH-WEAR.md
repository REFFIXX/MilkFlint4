# Flash Wear Protection & `diffconfig` Audit (MilkFlint4 3.0.0)

This document tracks every persistent flash/eMMC write path in MilkFlint4 and records the GL-BE14000 `diffconfig` footprint review so future changes never silently wear out storage or bloat the image.

## Persistent write intervals

| Store | Path | Interval / Cap | Persisted across sysupgrade (`keep.d`) |
| --- | --- | --- | --- |
| Data Usage (`nlbwmon`) | `/etc/nlbwmon` | `commit_interval = 1h` | Yes |
| Data Usage 24 h history | `/etc/milkflint/usage-history.json` | `SAVE_EVERY = 1800` (30 min) + save on stop | Yes |
| Network Quality 1 h buffer | `/etc/milkflint/netquality.json` | `SAVE_EVERY = 900` (15 min) + save on stop | Yes |
| Network Quality daily history | `/root/milkflint-netquality` | Daily rollup | Yes |
| AdGuard Home workdir | `/srv/adguardhome` | AdGuard Home internal flush (eMMC) | Yes |
| Wi-Fi radar event log | `/root/milkflint-wifi/radar.log` | `MAX = 65536` (64 KB rotation, 1 backup) | Yes (`keep.d`) |
| Persistent logs (`persist=1`) | `/root/milkflint-logs` | Managed by `logs-keeper` | Yes (`keep.d`) |
| Device Control daily usage | `/etc/milkflint/device-control-usage.json` | Write-on-change / daily reset | Yes (`keep.d`) |
| Device metadata | `/etc/milkflint/devices.json` | `MAX_BYTES = 65536` (64 KB), throttled write-on-change | Yes (`conffiles`) |

## Guardrail

`scripts/check-milkflint.py` (`check_flash_wear()`) enforces that `SAVE_EVERY` in both `usage-history` and `netquality` stays at **>= 300 seconds (5 minutes)** so frequent flash checkpointing cannot be introduced accidentally.

## `milkflint/diffconfig` GL-BE14000 audit

- **Board scope:** Single target (`CONFIG_TARGET_mediatek_filogic_DEVICE_glinet_gl-be14000=y`), no extra board profiles or third-party DTS overlays.
- **Disk safety during CI builds:** `CONFIG_AUTOREMOVE=y` drops build trees after packaging so GitHub runners do not fill disk on `adguardhome` and `samba4`.
- **Kernel modules (`kmod-*`):** Every `kmod-*` entry (`mt7996e`, `tun`, `inet-diag`, `netlink-diag`, `nf-conntrack-netlink`, `gre`, `gre6`, `vxlan`, `nft-bridge`, `sched-*`, `ifb`, `usb-storage`, `fs-*`, `sfp`, `hwmon-pwmfan`, `drm-panel-mipi-dbi`, `input-touchscreen-hynitron-cst3530`, `phy-realtek`) is intentionally baked into the firmware because snapshot `kmod-*` packages from openwrt.org do not match this firmware's kernel 6.18.
- **Feeds:** `CONFIG_FEED_burrow=m` and `CONFIG_FEED_logviewer=m` prevent `apk update` from hitting non-existent OpenWrt indexes; `CONFIG_PACKAGE_openwrt-keyring=y` trusts snapshot OpenWrt indexes.
- **Result:** No unused/redundant bloat packages found to safely drop in 3.0.0.
