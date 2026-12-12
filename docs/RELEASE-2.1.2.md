# MilkFlint4 2.1.2

MilkFlint4 2.1.2 fixes turning AdGuard Home on. Keep settings from 2.0.0, 2.1.0, or 2.1.1.

## Fix

- **AdGuard Home enable.** The first save writes `/srv/adguardhome/AdGuardHome.yaml`. OpenWrt does not ship `/srv`, and the script's `mkdir()` does not create a missing parent, so the page stopped with "The router couldn't write AdGuard Home's settings." The save now creates `/srv`, the work directory, and the query log directory first. The image also ships `/srv/adguardhome/querylog`.

## Checked with this release

Every other first-save path writes under `/etc`, `/tmp`, or `/var/run`, which exist on a booted OpenWrt, and creates its own directory before the file. The Performance and USB scripts still import `readfile` and `lsdir`. AdGuard Home stays v1.0.2, schema 35, and the YAML keys match that version.

## Unchanged

Burrow VPN v0.3.1, the `ap-mld` ethtool guard, US 6 GHz at 12 dBm LPI, ACCESS Luci off until you turn it on, Smart Queue installed and off, USB sharing off.
