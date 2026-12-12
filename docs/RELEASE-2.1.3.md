# MilkFlint4 2.1.3

MilkFlint4 2.1.3 starts UPnP when the page says it is on, and lets Smart Queue leave the download unshaped. Keep settings from 2.0.0 through 2.1.2.

## Fixes

- **UPnP.** Turning Automatic port opening on wrote `upnpd.config.enabled` and left `/etc/init.d/miniupnpd` disabled, so the daemon never started. Saving now enables and restarts it when the switch is on, and stops and disables it when the switch is off (the WAN hotplug starts it again if the init script stays enabled). ucitrack is told the config file is `upnpd`, not `miniupnpd`. miniupnpd is a procd service, so that track only names the config; the init script is what starts it.
- **Smart Queue.** A download or upload of **0** is saved. sqm-scripts treats 0 as “don’t shape this direction”, so a download of 0 is egress only. A blank, a negative, or a speed that rounds below 1 kbit/s is still refused.

## Not this firmware

The December 2026 `mt_wifi` WPA2/WPA3 bypass is MediaTek’s closed driver. It does the handshake itself and does not use hostapd. MilkFlint4 is OpenWrt `mt76` (`kmod-mt7996e` on the Flint 4) with `wpad` / hostapd doing WPA. That bug does not apply here. Stock GL.iNet firmware on other models that still ship `mt_wifi` is a different image.

## Unchanged

AdGuard Home v1.0.2, the `/srv` directory created before its first save, Burrow VPN v0.3.1, the Performance and USB pages, the `ap-mld` ethtool guard, and ACCESS Luci off until you turn it on.
