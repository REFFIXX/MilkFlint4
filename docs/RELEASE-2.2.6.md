# MilkFlint4 2.2.6

MilkFlint4 2.2.6 is the settings release after 2.2.5. Device control can count a shared daily traffic budget. Firewall Log shows country flags and a lookup link. banIP can build its country lists from a MaxMind account you already use. A country block includes WireGuard unless you open it. DHCP reservations can be imported. Any Flint 4 socket can be the internet port. LuCI access moves under Advanced. Nothing here changes the Ethernet driver, the switch, Wireless Ethernet Dispatch, or the Wi-Fi driver. Keep settings from 2.0.0 through 2.2.5.

## A daily traffic budget on Device control

Device control already had people, bedtimes, school hours, and a pause. 2.2.6 adds a shared daily minute budget beside those times. It is not a copy of another screen-time package, and it does not turn software flow offload off.

Each person has two fields: Monday to Thursday, and Friday to Sunday. Blank is no daily limit. One minute counts when that person’s devices move at least 128 KiB in about a minute. The minute is shared across their devices, not counted once per device. At the limit, their internet stays off until local midnight. Extra time and a pause until you resume are left alone. If you resume them and they are still over the budget, the next sample pauses them again.

Software flow offload can miss some of that traffic, so a busy minute can be counted late or not at all. There is no per-app limit. Mobile data never passes this router, so it is not counted and it is not blocked. The card shows minutes used today when a cap is set.

## Firewall Log: flags, a lookup, and your MaxMind key

Recent connections already named a country when a local database was present. 2.2.6 draws the flag beside that name. The flags are the same set the original log page shipped. A country outside that set shows its code as a small badge.

Beside Protocol is an AbuseIPDB column. Look up opens that address on AbuseIPDB in a new tab. Nothing is sent until you press it, and pressing it shares that address with AbuseIPDB. Private, link-local, and unique-local addresses have no link.

Country names come from a database on the router. A new copy is downloaded from banIP, under Countries. The GeoLite2 database is not built into the image.

## banIP country lists from MaxMind

The MaxMind license key sits on banIP, under Countries, with the download. It is the key you already use for geoip-shell and NPMplus. The key is stored on the router and is not shown back. Empty removes it. Download uses MaxMind when a key is saved, and the previous mirror when it is not. The same download fills Firewall Log’s country names.

Countries can stay on ipdeny, which needs no account and remains the default. MaxMind is the other choice. After that download has built the zone files, block mode installs an inbound drop for the countries you picked. Nothing is installed until that download finishes, so a missing file does not lock the WAN. Allow mode stays inbound-only and uses the same files when MaxMind is selected. Recommended and Strict stay on ipdeny and block mode.

## A blocked country includes WireGuard

On 2.2.5, block mode added WireGuard’s UDP listen port to the allow list. A phone in a blocked country could still open the tunnel. That was the opposite of what a country block should do.

2.2.6 closes that port the next time banIP syncs, unless **Let WireGuard through country blocks** is on. The switch sits on the Countries card in block mode, and it starts off. Off means a phone in a blocked country cannot open the tunnel. On accepts WireGuard’s UDP port from every country. Allow-only mode never opens that port.

## Import DHCP reservations

All devices can import a dhcp config exported from GL.iNet or OpenWrt, or a JSON list of mac, ip, and name. The preview says which reservations are new, which already match, and which differ. Apply adds the new ones. Identical rows are skipped. A row that differs is replaced only if you turn that on. An address another device already has is left alone.

A backup archive is not unpacked. Open it and choose `etc/config/dhcp`. Rows without a valid MAC and an IPv4 address are skipped. Addresses outside the current LAN are marked. GL.iNet often uses 192.168.8.0/24, and this router often uses 192.168.1.0/24. Those reservations can still be imported. They will not answer until the LAN matches.

## The sockets, in the order printed on the case

The Internet page lists the ten sockets the way the case and the GL.iNet UI number them. Port 02 is the 10G copper socket. The case calls it WAN/LAN 1. Linux calls that same socket `wan`, so you will never see a device named `lan1`. It starts as the internet port, and any other socket can take that role.

Two switch chips sit behind the other sockets. The 10G copper port is on neither of them. Read the case number, then the column it belongs to:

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

LuCI’s switch page draws only the Motorcomm chip. The CPU row at 10 Gbit/s full duplex is that chip’s uplink, not a socket on the case. On an OpenWrt image that labels that page LAN 1, LAN 2, LAN 3, LAN 4, and SECONDWAN, those five rows are ports 03–06 and the SFP+. The four 1G sockets show up as their own devices, often named LAN 5 through LAN 8. Port 02 is the one missing from that switch page.

Pick **Use as internet** on the socket that should face the provider. That port leaves the LAN bridge. The port that was the internet port joins the LAN bridge, so it does not disappear. A provider VLAN moves with the role: `wan.100` becomes `lan3.100`.

The confirm step says to move the cable first if this browser is using the port you are about to make the internet port. If Smart Queue is on, open Speed and save so the queue follows the new port. This page does not rewrite the queue itself. A hard wedge of the 10G copper port still needs a power cycle, whichever role that port has. An existing internet port is unchanged until you pick a different one.

## Wi-Fi roaming daemon

usteer, the daemon behind Wi-Fi roaming, is the 16 December 2026 feed version. Remote messages on UDP port 16720 arrive without a login. This version rejects a message that is too short to parse, which could crash the daemon. Roaming stays off until that page turns it on.

## LuCI access

**LuCI access** is under Advanced. It is the same switch as before, still off until you turn it on, and still the only way out to LuCI. Third-party packages such as Adblock Lean Plus, QoS-Ex, and Darkmoon use it. Core router and Wi-Fi settings stay in MilkFlint4.

## On the router

- A wired device and a phone both show online.
- The WAN link is up.
- Settings from the previous version are still there.
