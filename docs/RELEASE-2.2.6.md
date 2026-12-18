# MilkFlint4 2.2.6

2.2.6 is the release for the things people asked for after 2.2.5.

You can give someone a daily traffic budget. Firewall Log shows a flag next to the country, and a link if you want to look the address up. If you already pay for a MaxMind license, banIP can use that account for its country lists. A country block now covers WireGuard, unless you open a switch and let it through. You can import a stack of DHCP reservations instead of typing them one by one. Any socket on the Flint 4 can be the internet port, and the Internet page uses the same numbers that are printed on the case. LuCI access has moved to Advanced.

Coming from 2.0.0 through 2.2.5, keep your settings. The Ethernet driver, the two switches, Wireless Ethernet Dispatch, and the Wi-Fi driver are the same ones as 2.2.5.

## A daily budget for each person

Device control already knows your people, their bedtimes, their school hours, and how to pause them. This release adds a daily minute budget beside that.

Each person has two boxes. One is Monday to Thursday. The other is Friday to Sunday. Leave a box empty and those days have no daily cap.

A minute counts when that person’s devices move at least 128 KiB in about a minute. The laptop and the phone share the minute. They do not each spend one. At the cap, their internet stays off until local midnight. Extra time you already handed out, and a pause that waits for you to resume, stay as you set them. If you resume someone who is still over the budget, the next check pauses them again.

Software flow offload can miss some of this traffic, so a busy minute can show up late, or not show up at all. The budget follows the connection through this router. It does not know YouTube from a backup. A phone on mobile data never passes the router, so that data is neither counted nor blocked. When a cap is set, the card shows how many minutes they have used today.

## Flags, and a place to look an address up

Recent connections already named the country when the router had a database. The flag now sits beside that name. A country outside the flag set shows its code as a small badge.

Beside Protocol there is an AbuseIPDB column. Look up opens that address in a new tab. The router sends nothing until you press it. Pressing it shares the address with AbuseIPDB. A public address gets the link. An address on your own network, a link-local address, a carrier-grade address, or a documentation address stays as plain text.

Country names come from a database on the router. Fetch a new copy from banIP, under Countries. Press Download there to get GeoLite2. The firmware image ships without that database.

## The MaxMind key lives on banIP

The license key goes on banIP, under Countries, next to Download. Use the key you already use for geoip-shell and NPMplus. The router stores it and does not show it back to you. Clear the field and save, and the key is gone.

With a key saved, Download talks to MaxMind. With the field empty, it uses the mirror it used before. Firewall Log reads the same download, which is why the key is here and the log page only tells you where to go.

ipdeny is still the default. It needs no account. MaxMind is the other choice. Once that download has built the zone files, block mode drops inbound traffic from the countries you picked. Until the download finishes, those rules stay off, so a missing file cannot lock the WAN. Allow mode is still inbound only, and it reads the same files when MaxMind is selected. Recommended and Strict stay on ipdeny, in block mode.

## A country block covers the VPN

On 2.2.5, block mode still let WireGuard through. The listen port sat on an allow list, so a phone in a blocked country could open the tunnel.

After this flash, the next banIP sync takes those ports off the allow list. If you want the VPN to answer from a blocked country, turn on **Let WireGuard through country blocks**. The switch is on the Countries card, and only while you are in block mode. It starts off.

Off means a phone in a blocked country cannot open the tunnel. On means WireGuard’s UDP port is accepted from every country. In allow-only mode the port stays closed.

## Bring your DHCP reservations with you

On All devices you can import a dhcp config from GL.iNet or OpenWrt, or a JSON list of mac, ip, and name. About eighty reservations is a normal reason to use this.

The preview tells you which rows are new, which already match, and which would change. Apply adds the new ones. A row that already matches is skipped. A row that differs is replaced only if you turn that on. If another device already has the address, that row is left alone.

If what you exported is a backup archive, open it on your computer and choose `etc/config/dhcp`. A row needs a real MAC and an IPv4 address, or it is skipped. Addresses outside the LAN you are on now are marked, so you can see them before you apply. GL.iNet often used 192.168.8.0/24. This router often uses 192.168.1.0/24. Import them anyway. They start answering when the LAN subnet matches.

## The ten sockets, numbered like the case

The case, the GL.iNet screen, and this Internet page all use the same numbers, 01 to 10. Look at the metal, then look at the page. The hole you mean is the number you see.

Port 02 is the 10G copper socket. The case prints WAN/LAN 1. Linux calls that same socket `wan`. It is the internet port on a fresh boot, and you can hand that job to any other socket.

Two switch chips sit behind the other sockets. Port 02 is on neither of them. The diagram is the one the Internet page is trying to get across:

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

LuCI’s switch page only draws the Motorcomm chip, the left column. The CPU row at 10 Gbit/s full duplex is that chip’s uplink into the router. You cannot plug a cable into it. On an OpenWrt image that labels those rows LAN 1, LAN 2, LAN 3, LAN 4, and SECONDWAN, those five rows are ports 03 through 06 and the SFP+. The four 1G sockets show up as their own devices, often named LAN 5 through LAN 8. Port 02 is the one missing from that page, because it has its own PHY.

To move the internet cable, open the socket and choose **Use as internet**. That socket leaves the LAN bridge. The socket that was the internet port joins the LAN bridge, so it is still there for a computer. A provider VLAN comes with the role. If port 04 takes over, `wan.100` becomes `lan3.100`.

If the browser you are using is plugged into the socket you are about to give to the provider, move that cable first. The confirm box says so. If Smart Queue is on, open Speed and save once, so the queue follows the new port. This page leaves the queue alone. If the 10G copper port wedges hard, power-cycle the router. That is still true whichever job that port has. The internet port you already have stays where it is until you pick a different socket.

## Wi-Fi roaming

Wi-Fi roaming uses usteer. This image has the 16 December 2026 version. It listens on UDP port 16720, and those messages arrive with no login. A message too short to parse could crash the daemon. This version drops that message. Roaming stays off until you turn it on from that page.

## LuCI access moved to Advanced

**LuCI access** now lives under Advanced, with the label written the same way as the rest of the UI. It is the switch you already know. It stays off until you turn it on, and it is still the only way out to LuCI. Adblock Lean Plus, QoS-Ex, and Darkmoon use that door. Everyday router and Wi-Fi settings stay in MilkFlint4.

## On the router

- A wired device and a phone both show online.
- The WAN link is up.
- Settings from the previous version are still there.
