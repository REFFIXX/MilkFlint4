# MilkFlint4 3.2.3

OpenWrt `main` · kernel **6.18** · GL.iNet GL-BE14000 (Flint 4) only · **Monokai milk** theme.

## Highlights

- **3.2.2 forum fixes**
  - **Burrow VPN** loads the provider country, city, and server lists, so AirVPN and the other providers can be picked instead of typed as codes.
  - **Firewall Log** `events` and `set_key` declare ubus argument schemas, so the page no longer fails with `invalidArgument`.
  - **GeoIP** downloads from `raw.githubusercontent.com` with a 180 second timeout. Keep-settings upgrades rewrite the old github.com URL. The download UI keeps polling `downloading`, `validating`, `applying`, and `running`, and shows the updater message. Database sizes use `wc -c`, so BusyBox `stat` no longer leaves country and ASN byte counts at 0.
  - **IoT Wi-Fi** networks show **Smart home** (or the saved label) instead of Guest. New guest and IoT DHCP pools are created with DHCP on. First boot creates a missing pool and turns DHCP back on if it was left ignored.

- **USB sharing**
  - Disks show empty, ready, or unreadable, with filesystem and label when the router can read them.
  - A USB disk can be formatted as ext4 or exFAT after the disk name is typed. Format runs in the background so a large disk is not cut off by the 30 second UI timeout. A failed format restarts sharing if it was on.
  - Shares can pick a mounted disk and folder. The `/mnt/` path can still be typed.
  - Share accounts can be created. Passwords stay on the router and are never shown again.
  - DLNA can publish one chosen folder for TVs.
  - A share can be marked **Time Machine**. That needs an ext4 disk and at least one share account.
  - Sharing and DLNA stay off until they are turned on. Existing Samba shares keep working.

- **IPv6 and mesh11sd**
  - mesh11sd no longer stops odhcpd at boot when mesh is idle (`auto_config` off and no mesh interface). That stop left LAN IPv6 down until odhcpd was restarted by hand.
  - The mesh11sd init script stays stopped while the Mesh page daemon switch is off.
  - Saving Native or Pass-through on **IPv6** enables and starts odhcpd. Boot does the same when LAN IPv6 is serving.

- **UPnP after a keep-settings upgrade**
  - If Automatic port opening is on in the saved config, boot enables and starts miniupnpd. The new image no longer leaves it stopped until the switch is toggled off and on.

## Held packages & driver firmware

- Held core packages (`mt76`, `hostapd`, `netifd`, `uci`, `ubus`) stay unchanged. No board sysctl, WED, or IRQ map changes.

## Upgrade notes

- **Keep settings: ON** when upgrading from **2.0.0** through **3.2.2**.
- **Keep settings: OFF** (`sysupgrade -n`) when coming from GL.iNet stock, official OpenWrt, or MilkFlint4 `1.x`.

## On-router checks

- A wired device and a phone both show online.
- The WAN link is up.
- Settings from the previous version are still there.
- Open **VPN → Burrow VPN** and confirm a signed-in provider can pick a country or server.
- Open **Logs → Firewall Log** and confirm events load.
- Open **System → USB sharing** and confirm a plugged-in disk shows its filesystem, and that Format asks for the disk name.
- After reboot, a phone on Wi-Fi gets an IPv6 address when Native IPv6 is on, without restarting odhcpd by hand.
- If Automatic port opening was on before a keep-settings upgrade, it is running after the upgrade without toggling it.
