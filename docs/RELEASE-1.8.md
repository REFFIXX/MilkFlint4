# MilkFlint4 1.8 — router alerts, DDNS, Burrow VPN, and reliability fixes

Upgrade path: keep settings from MilkFlint4 **1.7.1**. The first boot after
upgrade migrates the default AdGuard Home query log from `/tmp` to persistent
storage; existing custom query log paths are preserved.

---

## Highlights

### Reliability fixes
- **Radar scan** now reports a failed worker start instead of waiting forever.
  Stop requests made during startup are retained and handled when the worker
  starts, so the 5 GHz recovery action responds during that race.
- **System time display** is based on a monotonic elapsed timer between router
  clock samples, avoiding browser-timer drift and backward jumps during refresh.
- **AdGuard Home history** now stores query logs alongside its persistent work
  data. Existing installations using the default temporary path are migrated
  at service start; explicitly customized paths are left alone.
- **Reboot** is available from the sidebar with a confirmation step.

### VPN and networking
- **Burrow VPN** is included from a pinned upstream revision, with Proton VPN,
  NordVPN, Mullvad, and WireGuard integrations. The MilkFlint VPN page links to
  Burrow’s LuCI configuration and explains the impact of routing and kill
  switch choices.
- **Dynamic DNS** has its own MilkFlint network page. It uses OpenWrt
  `ddns-scripts`, including the Cloudflare provider extension, and LuCI’s
  provider-specific configuration and help.
- **ntfy notifications** can report new DHCP leases and interface-down events.
  Server, topic, optional access token, and event toggles are configured in
  MilkFlint. Credentials stay on the router; event delivery runs in the
  background.

### OpenWrt and Flint 4 hardware
- Retains the pinned OpenWrt / LuCI / package feed revisions and the existing
  GL-BE14000 MT7988A, MT7996, YT9224, and RTL8261C configuration. No broad
  upstream kernel, wireless-driver, or PHY-firmware refresh is included in
  this release because the reviewed upstream differences do not establish a
  safe replacement for the board-specific WAN PHY mitigations.

## Upgrade

- Sysupgrade: `milkflint4-1.8-*-glinet_gl-be14000-squashfs-sysupgrade.bin`
- Factory (fresh): `milkflint4-1.8-*-glinet_gl-be14000-squashfs-factory.bin`

Compare the UI SHA-256 with the published release page before confirming.
