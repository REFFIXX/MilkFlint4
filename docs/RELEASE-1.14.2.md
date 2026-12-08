# MilkFlint4 1.14.2

MilkFlint4 1.14.2 is a hotfix for **1.14.1** on the **GL.iNet GL-BE14000 (Flint 4)** that completes the upgrade to OpenWrt main’s bleeding-edge wireless stack (`ucode`, `hostapd`, `netifd`, `wifi-scripts`, and `/etc/board-base.json`), fixing the `utils.uc` compile crash on boot and restoring Wi-Fi radio detection, `netifd` wireless startup, `hostapd`, and the **Networks & radios** page. You can keep your existing settings when upgrading from **1.14.1**, **1.14**, **1.11.x**, **1.10.x**, or **1.8**.

## Fixes & Updates in 1.14.2

- **Bleeding-Edge OpenWrt Main Wireless Stack Aligned** — Synced the companion packages required by the bleeding-edge `wifi-scripts` introduced in 1.14.1:
  - **`ucode` `2026-10-28`** (`dfc64d41`, ABI `20261009`) — Supports `export function` without trailing semicolons and runtime `import()`, fixing the `/usr/share/ucode/wifi/utils.uc` syntax error on boot (`luci-rpc.getWirelessDevices: notFound`) and `/lib/wifi/mac80211.uc`.
  - **`hostapd` / `wpad-mbedtls` `2026-08-07`** (`831364bf`) — Matches `wifi-scripts` centralized `macaddr_sync`, Wi-Fi 7 MLO RSNE Override 2 (`rsn_override_mlo_compat`, `mld_emlsr`/`mld_emlmr`), and `CONFIG_OCV=y`.
  - **`netifd` `2026-11-23`** (`bd6f4d48`) — Updated `main.uc`, `utils.uc`, `proto.uc`, `packet-steering.uc`, and reload data triggers alongside MilkFlint’s bridge-port `multicast_to_unicast`/`hairpin_mode` reload fix preserved in `wireless-device.uc`.
  - **`base-files` `/etc/board-base.json` Layout** — Updated `board_detect`, `82_config_generate`, `sysupgrade`, and the `/etc/board.json -> /tmp/sysinfo/board.json` symlink so `wifi-detect.uc` populates radio/band capabilities cleanly on boot while preserving Keep Settings compatibility.
- **Automated `ucode` Compile Gate in CI** — Added a build-time verification step using the firmware’s exact host `ucode` compiler to compile-check all 16 wireless/netifd `ucode` scripts (`netifd`, `wifi-scripts`, `iwinfo`, `hostapd.uc`, `wpa_supplicant.uc`) inside the built root filesystem before publishing any release.

Includes all fixes from **1.14.1**: `mt7996e` Wi-Fi 7 driver build fix, front-panel Monokai milk touchscreen UI (`video-support` + `input-support`), Upgrade page `MilkFlint4` Keep Settings default and releases link, `mt7996e` firmware-trouble and IRQ log tracking, login password notice fix, and Cortex-A73 instruction scheduling (`-mtune=cortex-a73`).
