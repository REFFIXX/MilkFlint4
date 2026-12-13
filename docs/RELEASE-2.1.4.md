# MilkFlint4 2.1.4

MilkFlint4 2.1.4 starts Smart Queue when Guest Wi-Fi or the VPN client saves a queue, and reports it when UPnP or Smart Queue fails to start. Keep settings from 2.0.0 through 2.1.3.

## Fixes

- **Guest Wi-Fi speed limit and VPN client shaper.** Both wrote an `sqm` queue and left `/etc/init.d/sqm` disabled, so CAKE never started unless Smart Queue had already been saved on its own page. Those saves now call `milkflint.sqm` `sync`, which enables and restarts sqm when any queue is on, and stops and disables it when none are. Moving the internet queue onto PPPoE does the same.
- **A save that does not start the service.** UPnP and Smart Queue used to ignore a failed `sync`. The page now says the settings were saved and the service did not update.
- **AdGuard Home updates.** `update_check` and `update` are in the admin ACL, so the feed buttons can call them when that card is turned on.
- **SFP cage, 1000BASE-X and 2500BASE-X.** Those modes were written with the YT921x bit field, so the cage came up as SGMII and the module never linked. They now use the YT922x field, the same fix as OpenWrt `967-56`, tested upstream on a GL-BE14000 with a 2500BASE-X GPON stick. The 10G RJ45 WAN is unchanged: OpenWrt [#26690](https://github.com/openwrt/openwrt/issues/26690) and [#26691](https://github.com/openwrt/openwrt/issues/26691) are still open.
- **Why? on two switches that are easy to mix up.** AdGuard Home’s on/off switch explains that Content filter is a separate choice. Private Relay explains that it blocks `use-application-dns.net` and `mask.icloud.com`.

## Unchanged

UPnP still starts `miniupnpd` from its page. A Smart Queue download or upload of 0 is still “don’t shape this direction”. AdGuard Home v1.0.2 still creates `/srv` before the first save.
