# MilkFlint4 2.2.5

MilkFlint4 2.2.5 answers four things people ran into on 2.2.4. USB folders can be opened as DLNA, the VPN server is named WireGuard and shows its pre-shared key, banIP can allow only selected countries inbound, and the Internet page names every port and the link that is up. Nothing here changes the Ethernet driver, the switch, or Wireless Ethernet Dispatch. Keep settings from 2.0.0 through 2.2.4.

## TVs can see the USB disk

Computers already open a USB folder with Samba. A Tizen TV, and most other TVs, do not speak Samba. Their media apps look for DLNA.

System → USB sharing still has the Samba switch. Beside it is **DLNA for TVs**. That starts MiniDLNA, and only that switch starts it. A new install leaves both off.

MiniDLNA publishes the Samba folders under `/mnt/`. If there is no share yet, it uses a mounted USB path under `/mnt/` instead. If the switch is on and there is still no folder, the daemon stays stopped and the page says a folder is needed. It does not advertise an empty library. The name a TV sees is MilkFlint. The files are read as root, so a folder Samba can open is a folder the TV can open too. Turning Samba off does not turn DLNA off, and the other way around.

## The ports, and what each one is

The board is unchanged from 2.2.4. This release only says, on the Internet page, which socket is which and whether a cable is up.

- **WAN** is the 10G copper port. That is the internet port. The chip is the RTL8261 class PHY on USXGMII. If the link is up and the port still reports no speed, that is the known wedge: power-cycle the router. This image does not change that driver.
- **SFP+** is a 10G LAN port in the LAN bridge. It is not a second WAN, and this release does not add a way to move it there.
- **LAN 2–5** are the 2.5G ports.
- **LAN 6–9** are the 1G ports.
- There is no LAN 1.

Each row shows the role, the speed that port is built for, and the speed of the link that is up now. A speed the port advertises itself wins over the board table. These speeds are what the hardware is wired for. They are not a promise that a file copy will hit line rate.

## The VPN server is WireGuard

VPN → **WireGuard** is the server that used to be labelled Remote access. It is OpenWrt’s WireGuard interface `wg_in`. There is no OpenVPN server on this page, and there is no demo mode that hides settings.

Each device has a **Pre-shared key** field. A new device gets one when you add it. You can replace it, or clear it. Empty means that device has no pre-shared key. The QR code and the config file already included the key when it was set; they now show the value that is in the field, after you save. The QR and the file appear once WireGuard is on, the device is added, and the page is saved.

The firewall zone and the Home widget use the same name. The setting underneath is still the same server.

## Allow a country in, instead of blocking one

banIP is still the geo firewall. GeoIP-Shell is not added.

**Off** still turns banIP off completely. A clean flash is off. Protection → Off is off. While it is off, no country rule is installed.

The Countries card now has **Block these** and **Allow only these**.

Block these is the old behaviour: the countries you pick are blocked, and you can still choose inbound, outbound, or both.

Allow only these is inbound only. New connections from the internet are kept when the source address is in a country you pick, and dropped otherwise. That covers the router itself and port forwards. The LAN stays open. Traffic your devices start stays open. The country lists are ipdeny.com’s, the same source banIP already uses. Your old block list is kept, and it is not loaded while allow mode is on. Recommended and Strict put the card back to Block these.

An empty allow list installs nothing. The page will not lock you out by dropping every inbound packet because the list is blank. If the country files cannot be downloaded, the rule is removed as well.

A WireGuard phone in a country that is not on the list will not connect. Allow mode does not punch WireGuard’s UDP port through for the whole internet. In block mode, that port is still let through so a phone away from home can connect whatever the block lists say.

If the router’s Wi-Fi country is missing from a non-empty allow list, the page says so.

## On the router

- A wired device and a phone both show online.
- The WAN link is up.
- Settings from the previous version are still there.
