# MilkFlint4 2.2.6

2.2.6 is the release for the things people asked for after 2.2.5.

- A daily traffic budget for each person
- Country flags in Firewall Log, and a link to look an address up
- banIP can use a MaxMind account you already pay for
- A country block covers WireGuard, unless you open a switch and let it through
- Import a stack of DHCP reservations instead of typing them
- Any socket on the Flint 4 can be the internet port, with the same numbers as the case
- LuCI access has moved to Advanced

Coming from 2.0.0 through 2.2.5, keep your settings.

The Ethernet driver, the two switches, Wireless Ethernet Dispatch, and the Wi-Fi driver are the same ones as 2.2.5.

## A daily budget for each person

Device control already knows your people, their bedtimes, their school hours, and how to pause them. This release adds a daily minute budget beside that.

- Monday to Thursday is one box. Friday to Sunday is the other
- Leave a box empty and those days have no daily cap
- A minute counts when their devices move at least 128 KiB in about a minute
- The laptop and the phone share that minute
- At the cap, internet stays off until local midnight
- Extra time you already handed out stays
- A pause that waits for you to resume stays
- Resume someone who is still over the budget, and the next check pauses them again

A few limits worth knowing:

- Software flow offload can miss some traffic, so a busy minute can show up late, or not at all
- The budget follows the connection through this router. It does not split YouTube from a backup
- A phone on mobile data never passes the router, so that data is neither counted nor blocked
- When a cap is set, the card shows minutes used today

## Flags, and a place to look an address up

Recent connections already named the country when the router had a database. The flag now sits beside that name.

- A country outside the flag set shows its code as a small badge
- Beside Protocol there is an AbuseIPDB column
- Look up opens that address in a new tab
- The router sends nothing until you press it
- Pressing it shares the address with AbuseIPDB
- A public address gets the link
- An address on your own network, a link-local address, a carrier-grade address, or a documentation address stays as plain text

Country names come from a database on the router.

- Fetch a new copy from banIP, under Countries
- Press Download there to get GeoLite2
- The firmware image ships without that database

## The MaxMind key lives on banIP

The license key goes on banIP, under Countries, next to Download.

- Use the key you already use for geoip-shell and NPMplus
- The router stores it and does not show it back
- Clear the field and save, and the key is gone
- With a key saved, Download talks to MaxMind
- With the field empty, it uses the mirror it used before
- Firewall Log reads the same download, which is why the key is here

ipdeny is still the default. It needs no account. MaxMind is the other choice.

- After the download has built the zone files, block mode drops inbound traffic from the countries you picked
- Until the download finishes, those rules stay off, so a missing file cannot lock the WAN
- Allow mode is still inbound only, and it reads the same files when MaxMind is selected
- Recommended and Strict stay on ipdeny, in block mode

## A country block covers the VPN

On 2.2.5, block mode still let WireGuard through. The listen port sat on an allow list, so a phone in a blocked country could open the tunnel.

After this flash, the next banIP sync takes those ports off the allow list.

- Turn on **Let WireGuard through country blocks** if the VPN should answer from a blocked country
- The switch is on the Countries card, and only in block mode
- It starts off
- Off: a phone in a blocked country cannot open the tunnel
- On: WireGuard’s UDP port is accepted from every country
- Allow-only mode leaves the port closed

## Bring your DHCP reservations with you

On All devices you can import a dhcp config from GL.iNet or OpenWrt, or a JSON list of mac, ip, and name. About eighty reservations is a normal reason to use this.

The preview tells you what will happen:

- New rows are added
- A row that already matches is skipped
- A row that differs is replaced only if you turn that on
- If another device already has the address, that row is left alone

If what you exported is a backup archive, open it on your computer and choose `etc/config/dhcp`.

- A row needs a real MAC and an IPv4 address, or it is skipped
- Addresses outside the LAN you are on now are marked, so you can see them before you apply
- GL.iNet often used 192.168.8.0/24. This router often uses 192.168.1.0/24
- Import them anyway. They start answering when the LAN subnet matches

## The ten sockets, numbered like the case

The case, the GL.iNet screen, and this Internet page all use the same numbers, 01 to 10. Look at the metal, then look at the page. The hole you mean is the number you see.

- Port 02 is the 10G copper socket. The case prints WAN/LAN 1
- Linux calls that same socket `wan`
- It is the internet port on a fresh boot
- You can hand that job to any other socket

Two switch chips sit behind the other sockets. Port 02 is on neither of them.

```
Motorcomm YT9224                    Own PHY                         Built-in MT7988 switch
LuCI draws this chip only.          Not on a switch page.           The four 1G sockets.
The CPU row is its uplink,          This is the internet port       They show up as their
not a socket on the case.           until you move it.              own devices.

01  SFP+        10G   sfp           02  WAN/LAN 1   10G   wan       07  LAN 6   1G   lan6
03  WAN/LAN 2   2.5G  lan2                                          08  LAN 7   1G   lan7
04  LAN 3       2.5G  lan3                                          09  LAN 8   1G   lan8
05  LAN 4       2.5G  lan4                                          10  LAN 9   1G   lan9
06  LAN 5       2.5G  lan5
```

The same map, one row per socket:

| Port | On the case | Linux name | Speed | Where it sits |
| --- | --- | --- | --- | --- |
| 01 | SFP+ | `sfp` | 10G | Motorcomm YT9224 switch |
| 02 | WAN/LAN 1 | `wan` | 10G | Its own PHY. This is the internet port until you move it. |
| 03 | WAN/LAN 2 | `lan2` | 2.5G | Motorcomm YT9224 switch |
| 04 | LAN 3 | `lan3` | 2.5G | Motorcomm YT9224 switch |
| 05 | LAN 4 | `lan4` | 2.5G | Motorcomm YT9224 switch |
| 06 | LAN 5 | `lan5` | 2.5G | Motorcomm YT9224 switch |
| 07 | LAN 6 | `lan6` | 1G | The switch built into the MT7988 |
| 08 | LAN 7 | `lan7` | 1G | The switch built into the MT7988 |
| 09 | LAN 8 | `lan8` | 1G | The switch built into the MT7988 |
| 10 | LAN 9 | `lan9` | 1G | The switch built into the MT7988 |

LuCI’s switch page only draws the Motorcomm chip, the left column.

- The CPU row at 10 Gbit/s full duplex is that chip’s uplink into the router. You cannot plug a cable into it
- On an OpenWrt image that labels those rows LAN 1, LAN 2, LAN 3, LAN 4, and SECONDWAN, those five rows are ports 03 through 06 and the SFP+
- The four 1G sockets show up as their own devices, often named LAN 5 through LAN 8
- Port 02 is the one missing from that page, because it has its own PHY

To move the internet cable, open the socket and choose **Use as internet**.

- That socket leaves the LAN bridge
- The socket that was the internet port joins the LAN bridge, so it is still there for a computer
- A provider VLAN comes with the role. If port 04 takes over, `wan.100` becomes `lan3.100`
- If the browser you are using is plugged into that socket, move the cable first. The confirm box says so
- If Smart Queue is on, open Speed and save once, so the queue follows the new port. This page leaves the queue alone
- If the 10G copper port wedges hard, power-cycle the router. That is still true whichever job that port has
- The internet port you already have stays where it is until you pick a different socket

## Wi-Fi roaming

Wi-Fi roaming uses usteer. This image has the 16 December 2026 version.

- It listens on UDP port 16720, and those messages arrive with no login
- A message too short to parse could crash the daemon. This version drops that message
- Roaming stays off until you turn it on from that page

## LuCI access moved to Advanced

**LuCI access** now lives under Advanced, with the label written the same way as the rest of the UI.

- It is the switch you already know
- It stays off until you turn it on
- It is still the only way out to LuCI
- Adblock Lean Plus, QoS-Ex, and Darkmoon use that door
- Everyday router and Wi-Fi settings stay in MilkFlint4

## On the router

- A wired device and a phone both show online.
- The WAN link is up.
- Settings from the previous version are still there.
