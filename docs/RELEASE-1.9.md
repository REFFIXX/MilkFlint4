# MilkFlint4 1.9 — native VPN controls and Monokai UI improvements

MilkFlint4 1.9 continues from 1.8 and retains its GL-BE14000 target, existing
features, and board-specific driver and PHY configuration. It does not update
the MT76 wireless driver or firmware.

## Highlights

### MilkFlint interface

- Expanded the native MilkFlint UI for VPN, Dynamic DNS, backup and restore,
  firewall, Wi-Fi, SQM, network quality, and system settings, with consistent
  MilkFlint Monokai styling and contextual help.
- Added a native Burrow VPN settings editor for routed networks, exit and entry
  locations, hop mode, MTU, DNS, IPv6 policy, kill switch, automatic routing,
  rotation, watchdog, handshake timeout, and retry count.
- Added validated Burrow settings read and write methods to the pinned feed
  through a maintained patch. The browser does not write Burrow UCI directly;
  Burrow validates values and commits settings.
- Added Proton SRP sign-in to the native Burrow page, including two-factor
  verification. Password proof generation runs in the browser; the password is
  not sent to MilkFlint's router API.
- Added account management and tunnel lifecycle controls for Burrow without
  sending users to Burrow's LuCI configuration.
- Improved native Dynamic DNS management, LuCI avoidance redirects, backup
  restore handling, sidebar actions, and help text.

### Reliability and retained features

- Retains the 1.8 fixes for radar scan startup and stop races, monotonic router
  time display, persistent AdGuard Home query history, and sidebar reboot.
- Retains ntfy notifications, Dynamic DNS, Burrow provider integrations,
  WireGuard client profiles and routing, SQM controls, and network quality
  tools from the development line.
- Preserves the GL-BE14000 MT7988A, MT7996, YT9224, and RTL8261C configuration.
  MT76 source and firmware pins remain unchanged.

## Validation

The MilkFlint UI source has been checked with TypeScript, ESLint, Prettier,
unit tests, browser tests, and a production build. Firmware images are produced
by the `v1.9` GitHub Actions build and attached to this release after the build
completes successfully.

## Upgrade

- Sysupgrade: `milkflint4-1.9-*-glinet_gl-be14000-squashfs-sysupgrade.bin`
- Factory image: `milkflint4-1.9-*-glinet_gl-be14000-squashfs-factory.bin`

Verify the published SHA-256 for the selected image before upgrading.
