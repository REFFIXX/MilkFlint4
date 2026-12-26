# MilkFlint4 3.2.10

OpenWrt `main` · kernel **6.18.68** · GL.iNet GL-BE14000 (Flint 4) only · **Monokai milk** theme.

The bug round: what you told us, and what a lot of random testing found.

**In short**

- **Your own theme stays** after a reload.
- **VLANs** never leave a port or a Wi-Fi without a network.
- **Access point mode** works with a provider that uses a VLAN.
- **Safer**: a name with a hidden second line is refused everywhere.

## Fixed

### Themes and devices

- A theme that you made yourself fell back to Monokai milk after a reload or a new login.
- A device whose own name has a `_` in it can be saved.
- A device with an address set on itself is listed while its cable is in, also when it only talks to other devices at home.
- **Packages**: long descriptions wrap, so the table does not scroll sideways.
- **Edit Home**: a widget that is on Home already has a clear mark.

### VLANs

- A port that carried only tagged VLANs was in no network after they were deleted. Now it goes back to your home network.
- A deleted VLAN leaves a Wi-Fi in its other networks.
- A guest network keeps its Wi-Fi, and your own firewall rules stay, when you edit a VLAN.
- The page does not let you take the last way in from your home network.

### Access point mode

- It works when your provider uses a VLAN, and two ports no longer get the same MAC address.

### Safer

- When the firewall refuses a pause in **Device Control**, the page says so. Before, it looked saved.
- A name with a second line in it could run a command, for someone who was logged in. All checks of names now look at the whole text.
- **LuCI Access** can no longer change the settings of the web server, and the log of Cloudflare Tunnel is private.
- The GeoIP files are checked before they go into the firmware.

## New tests

- Thousands of random VLAN edits and moves of the internet port, with a check after each step.
- About 4000 calls with bad input, to every part of the router side.

## Thank you

- **ralexander87**, for the theme, the device list, and the packages.
- **Format88**, for the device names.

## Upgrade

- Keep settings from 2.0.0 up to 3.2.9. From stock, official OpenWrt, or 1.x, leave Keep settings off.

## On-router checks

- A wired device and a phone both show online.
- The WAN link is up.
- Settings from the previous version are still there.
