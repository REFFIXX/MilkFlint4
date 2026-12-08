# MilkFlint4 1.14.1

MilkFlint4 1.14.1 is a critical hotfix for **1.14** on the **GL.iNet GL-BE14000 (Flint 4)**, restoring Wi-Fi radio detection, channel width selection, and the front-panel touchscreen UI, plus fixing the login screen password prompt and adding Cortex-A73 CPU tuning. You can keep your existing settings when upgrading from **1.14**, **1.11.x**, **1.10.x**, or **1.8**.

## Fixes in 1.14.1

- **Wi-Fi Radios & Channel Widths Restored** — Fixed an `mt76` driver compatibility mismatch that prevented the MT7996 Wi-Fi driver from building into the 1.14 image, and updated OpenWrt’s wireless scripts (`wifi-scripts`) to match `backports-7.2`, eliminating `utils.uc` null errors and restoring country/channel-width options.
- **Front-Panel Touchscreen UI Restored** — Added OpenWrt’s `video-support` and `input-support` packages required by the `glinet-panel-ui` touchscreen controller so the Monokai milk display initializes and renders normally on boot.
- **Login Screen Password Hint Fixed** — Collapsed the “New router or factory reset?” notice so routers with an administrator password set no longer look like they have no password.
- **Cortex-A73 Instruction Scheduling** — Added `-mtune=cortex-a73` alongside the `-mcpu=cortex-a53` ABI for Flint 4’s quad Cortex-A73 cores.
- **Upgrade Keep-Settings & Releases Link Fixed** — Recognized `MilkFlint4` as a MilkFlint distribution and GL.iNet `be14000` stock image names in the Upgrade page so **Keep settings** defaults ON for MilkFlint4 upgrades, and pointed the releases link to `REFFIXX/MilkFlint4`.
- **Flint 4 Wi-Fi 7 (`mt7996e`) Log & IRQ Tracking** — Updated `log-lines.uc` firmware-trouble detection and `logs-keeper` interrupt counters to track `mt7996e` alongside `mt7915e`, and updated remaining Flint 2 UI hints to Flint 4 / `mt7996`.
- **Build Verification Gates & mt76 Cleanup** — Updated `mt76` patches for `backports-7.2` `ieee80211_mgmt` action layouts, disabled unused Flint 2 `mt7915`/legacy firmware kmods in `diffconfig`, and added automated checks to ensure the Wi-Fi driver, touchscreen UI, web UI, and Burrow VPN providers are all present in the root filesystem before any firmware release is published.

Includes all features from **1.14**: Wi-Fi 7 Multi-Link Operation (MLO), Monokai milk touchscreen UI & LCD Setup, refreshed `mt76`/`mac80211` drivers with opt-in WED, Burrow v0.2.2 ProtonVPN fixes + native IVPN sign-in, Multi-WAN (`mwan3`), GRE tunneling, and the 1.11.1 banIP VPN-removal fix.
