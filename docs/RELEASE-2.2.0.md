# MilkFlint4 2.2.0

MilkFlint4 2.2.0 names the LAN and the mesh node a device is on, adds a front-panel slideshow and On / Off / Idle controls, and shows the speed the WAN port negotiated. Keep settings from 2.0.0 through 2.1.5.

## Clients

- **Where a device is.** All devices says which LAN or VLAN an address sits on: LAN, Guest, Guest 2, or that interface’s own name. A phone on another mesh node also shows which node usteer attached it to. A device on this router’s own Wi-Fi does not gain a node name. An upgrade does not rename anyone.

## Front panel

- **Slideshow.** LCD Setup can advance the enabled device-status pages. It stays off until that switch is turned on, including on a router that already has a panel, so a screen that was sitting still keeps sitting still. It only moves while a page is already on screen. The idle clock, a dark panel, a PIN prompt, and an open detail stay where they are. Each page stays for 3 to 60 seconds. Eight seconds is the usual pause.
- **On, Off, and Idle.** The same three actions Schedules already runs are on the LCD Setup page. On starts the panel and wakes the screen. Off stops it until you turn it on, or a schedule does. Idle locks it now: the clock stays up, or the panel goes dark, following Idle display. A PIN, if one is set, is still required to leave that lock.

## Internet

- **WAN port speed.** The Internet page shows the speed and duplex the WAN port agreed with the modem. A PPPoE session and a provider VLAN use the Ethernet port underneath, which is the port that has a speed. A hard wedge of the 10G WAN chip still needs a power cycle. This is a status line. The WAN driver is unchanged.

## On the router

- A wired device and a phone both show online.
- The WAN link is up.
- Settings from the previous version are still there.
