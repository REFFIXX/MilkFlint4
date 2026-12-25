# MilkFlint4 3.2.6

OpenWrt `main` · kernel **6.18.68** · GL.iNet GL-BE14000 (Flint 4) only · **Monokai milk** theme.

## Highlights

### Newer OpenWrt and Wi-Fi driver

- Based on OpenWrt `main` of 24 December 2026.
- The Wi-Fi driver (`mt76`, 17 December 2026), `mac80211`, `hostapd`, `wifi-scripts`, `netifd`, `uci`, and `firewall4` move together, from the same OpenWrt commit.
- The driver frees the beamforming state of a device that leaves. Before, a router that was up for long could stop beamforming to new devices.
- The driver recovers better when the Wi-Fi chip stops answering, and has fixes for roaming, power saving, and radar channels.
- The three MilkFlint fixes for `mt76` are part of the driver now.

## Upgrade notes

- **Keep settings: ON** when upgrading from **2.0.0** through **3.2.5**.
- **Keep settings: OFF** (`sysupgrade -n`) when coming from GL.iNet stock, official OpenWrt, or MilkFlint4 `1.x`.

## On-router checks

- A wired device and a phone both show online.
- The WAN link is up.
- Settings from the previous version are still there.
- Confirm all three Wi-Fi bands start and a client can associate on each band.
