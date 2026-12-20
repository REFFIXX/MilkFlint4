# MilkFlint4 2.2.8

- Disconnected Wi-Fi devices no longer show as `Wired · LAN` while stale ARP entries age out
- Network Quality and Data Usage history persist across reboots and sysupgrades
- Burrow updated to `v0.4.0` + upstream Proton fix (`9a76828`) with Proton error-reason diagnostics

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

## On the router

- A wired device and a phone both show online.
- Disconnecting the phone from Wi-Fi removes it from Wired · LAN.
- Network Quality and Data Usage charts survive a reboot.
- The WAN link is up.
- Settings from the previous version are still there.
