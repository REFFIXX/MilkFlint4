# MilkFlint4 2.2.8

- Disconnected Wi-Fi devices no longer show as `Wired · LAN` while stale ARP entries age out
- Network Quality and Data Usage history persist across reboots and sysupgrades
- Burrow updated to `v0.4.0` + upstream Proton fix (`9a76828`) with Proton error-reason diagnostics
- Removed the stale 1.x `@milkflint` apk feed entry and `adguardhome@milkflint` world tag so `apk update` and `apk add` work cleanly again
- Fixed Beamforming, Spatial Reuse, MU/OFDMA, and Target Wake Time status on GL-BE14000 multi-radio `phy0` (`hostapd-phy0.<n>.conf`)
- Applied static-review security hardening to VPN profile permissions, USB share path validation/writes, and `milkflint-bcrypt`

Coming from 2.0.0 through 2.2.7, keep your settings.

The Ethernet driver, the two switches, Wireless Ethernet Dispatch, and the Wi-Fi driver are the same ones as 2.2.7.

## Disconnected Wi-Fi clients

- `milkflint.neighbors` now reads `AF_BRIDGE` FDB entries via `rtnl` (ignoring permanent router/port entries) and reports bridge port membership and whether that port is wireless
- All devices, Home wired counts, and Device control now ignore stale bridge neighbors that still point at a wireless AP port or have already been flushed from a populated bridge, so out-of-range phones drop off cleanly instead of showing as **Wired · LAN**
- Idle wired devices on Ethernet ports remain online as before

## Network Quality and Data Usage persistence

- `keep.d/milkflint` now preserves `/etc/nlbwmon`, `/etc/milkflint/usage-history.json`, `/root/milkflint-netquality`, and `/etc/milkflint/netquality.json` across sysupgrades
- Network Quality saves its 1-hour live sample buffer on stop and checkpoints to flash every 15 minutes, restoring recent samples on boot
- Data Usage saves its optional 24-hour history snapshot on stop and checkpoints every 30 minutes instead of deleting it on reboot; both copies are removed when history is turned off
- Default `nlbwmon` `commit_interval` moves from `24h` to `1h` (when unset or still `24h`) so an unexpected power loss keeps recent counts

## Burrow and Proton VPN

- Burrow feed bumped from `v0.3.2` (`01156582`) to `v0.4.0` + upstream Proton client version fix (`9a76828`, adds AirVPN and includes the AdGuard renew-loop fix)
- Dropped the now-upstream `110-proton-app-version.patch` and added `110-proton-error-details.patch` so Proton `Code 8002, HTTP 422` errors include `Details.LoginFailedReason` (e.g. `[WrongPassword]` or `[UsernameDoesNotExist]`)
- Clarified the Proton sign-in hint in **Burrow VPN** to note using your main Proton account login (not OpenVPN/IKEv2 service credentials)

## Package feed (`apk`) fix (#58)

- `adguardhome/uci-defaults` no longer adds the stale 1.x `@milkflint` `milkflint-packages.pages.dev` repository or rewrites `adguardhome` to `adguardhome@milkflint` in `/etc/apk/world` (MilkFlint4 2.x ships AdGuard Home in the firmware image with `PACKAGE_FEED_READY = false`)
- On upgrades that retained the old `milkflint-packages.pages.dev` feed entry or `adguardhome@milkflint` world tag, first-boot setup cleans them up so `apk update` no longer warns `UNTRUSTED signature` and `apk add` commits cleanly again

## Multi-radio Wi-Fi status (#57)

- `milkflint.wifi` (`beamforming`, `spatial_reuse`, `muru`, and `twt`) now resolves UCI radio names (`radio0`/`radio1`/`radio2`), multi-radio phys (`phy0.0`/`phy0.1`/`phy0.2`), AP interfaces (`phy0.<n>-ap0`), and bare phys (`phy0`), checking `/var/run/hostapd/phy0.<n>-*` sockets and `/var/run/hostapd-phy0.<n>.conf` on MT7996 while keeping single-radio fallback
- The **Beamforming** and **Target Wake Time** UI cards now pass the UCI radio name instead of the shared bare `phy0`, so 2.4, 5, and 6 GHz each report their own live hostapd state

## Security hardening (#56)

- `vpn/rpcd.uc` now creates/chmods `/etc/milkflint` to `0700`, writes `vpn-profiles.json.tmp` with mode `0600` before renaming, and clarifies the header comment on which methods return keys
- `usb-share/rpcd.uc` now rejects `\n`, `\r`, `"`, and `\0` (in addition to `..` and `'`) in share and media paths, writes `/etc/exports` directly via `writefile()`, and uses the native `uci` cursor API instead of shell `uci` commands
- `milkflint-bcrypt` now uses `explicit_bzero()` (including error paths and random salt buffer), constant-time hash comparison in `check` mode, and closes `/dev/urandom` on short/failed reads

## On the router

- A wired device and a phone both show online.
- Disconnecting the phone from Wi-Fi removes it from Wired · LAN.
- Network Quality and Data Usage charts survive a reboot.
- `apk update` shows no `@milkflint` `UNTRUSTED signature` warning, and `apk add` succeeds.
- The Wi-Fi Driver **Beamforming** card shows active beamforming on 2.4, 5, and 6 GHz.
- The WAN link is up.
- Settings from the previous version are still there.
