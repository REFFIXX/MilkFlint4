# Plan: USB modem or phone as a backup connection

For a version after 3.2.5, on **GL-BE14000 (Flint 4)**. Nothing here has run on a router yet. The list at the end has to pass first.

## What a person does

1. Plug in a USB modem, or an Android phone with USB tethering on.
2. Open **Internet**, or **Multi-WAN → WAN interfaces**. The card **USB modem or phone** shows it.
3. Press **Use as backup…**. A phone needs nothing else. A modem with a SIM asks for the APN, and for the PIN if the SIM has one.

## Packages

| Device | Kernel modules | Tools |
| --- | --- | --- |
| Android phones, modems that are a router themselves | `kmod-usb-net-cdc-ether`, `kmod-usb-net-rndis`, `kmod-usb-net-cdc-ncm` | none, DHCP |
| QMI modems | `kmod-usb-net-qmi-wwan`, `kmod-usb-wdm` | `uqmi` |
| MBIM modems | `kmod-usb-net-cdc-mbim`, `kmod-usb-wdm` | `umbim` |
| Sticks that first show up as a CD-ROM | | `usb-modeswitch` |

`kmod-usb-net`, `kmod-mii`, `wwan`, and `libusb-1.0` come with them. All recipes are in this tree, so no feed pin and no held package moves.

**Size:** 209 KB of compressed packages: 66 KB of kernel modules and 144 KB of tools and libraries. The 3.2.3 sysupgrade image is 68.3 MB, so this adds about 0.3 %. The sizes are of the OpenWrt snapshot packages of December 2026 for `mediatek/filogic`. The real difference shows in the first firmware build.

**Left out**

- **iPhone**: needs `kmod-usb-net-ipheth`, `usbmuxd`, `libimobiledevice`, and their libraries: at least 235 KB more, a daemon, and a pairing step in the UI. The card says that an iPhone does not work.
- **Serial and AT-command modems** (`comgt`, `kmod-usb-serial-option`, Huawei NCM): old hardware, and each needs its own dial script.
- **USB network cards** (`r8152`, `ax88179`): not a mobile connection, and the router has enough ports.
- **ModemManager**: D-Bus and GLib for what `uqmi` and `umbim` already do.

## How it is stored

| Config | What is written |
| --- | --- |
| `network.modem` | `proto` `dhcp`, `qmi`, or `mbim`, the device, `metric 20` or higher, and the SIM's settings |
| `firewall` wan zone | `modem` is added to its networks |
| `mwan3` | the modem as a tracked interface, a member `modem_backup`, and that member in the policy of the IPv4 rule for all other traffic, after every member it has |

- QMI and MBIM put the address on a child interface, so Multi-WAN tracks `modem_4` for them, and `modem` for a phone.
- `network.wan` is never written. `mwan3.wan` changes only if it was off or had no address to test, because the modem would then be the first choice.
- Other policies stay as they are, so a rule for “main connection only” still means that.
- **Remove…** takes all of it out again. A policy that had only the modem goes too, with its rules, because an empty policy blocks its traffic.
- Multi-WAN is turned on if it was off. Removing the modem does not turn it off.

## Known limits

- One modem at a time, and IPv4 only.
- A phone or CDC modem is found by its network device name (`usb0`, `eth3`). If that changes, the card offers **Use this one instead…**.
- Connections that started on the modem can stay on it after the main connection is back, until they end.
- The tests of the modem use up to about 30 MB a month: two pings of 84 bytes each way every 30 seconds.

## To test on a router

Before a release, on a Flint 4 with an image from **Build GL-BE14000 firmware** with `publish` empty.

**Image and upgrade**

- [ ] The image builds, and its size is close to the estimate above.
- [ ] An upgrade with Keep settings leaves WAN, Wi-Fi, and Multi-WAN as they were. Multi-WAN is still off if it was off.
- [ ] A USB disk still mounts and is still shared, with `usbmode` running.

**Each kind of device** (Android with RNDIS, Android with NCM, a router modem, a QMI modem, an MBIM modem)

- [ ] It shows in the card within about 10 seconds, with its name and the right kind.
- [ ] After **Use as backup…** it gets an address, and the badge says **Ready**.
- [ ] A stick that first shows up as a CD-ROM switches by itself.
- [ ] QMI and MBIM: `ubus call network.interface.modem_4 status` has the address, and `nft list ruleset` has its device in the wan zone.
- [ ] A SIM with a PIN connects. A wrong PIN is tried once and the card says so. **Use a SIM whose PUK you have.**
- [ ] It connects again after it is unplugged and plugged in, in either USB port, and after a restart with it plugged in.

**Switching over**

- [ ] The WAN stays up when the modem is added: no lost ping on the main connection.
- [ ] With both connected, `mwan3 status` and the Multi-WAN page show 100 % on the WAN.
- [ ] Unplug the WAN cable: a LAN device is back online through the modem. Note the time.
- [ ] Block the internet behind the WAN but keep the link up: the same.
- [ ] Put the WAN back: new connections use it. Note how long an old download stays on the modem.
- [ ] DNS works on the modem, with and without AdGuard Home and encrypted DNS.
- [ ] Guest Wi-Fi and a VLAN with internet access also switch over.
- [ ] With the switch **Switch over by itself** off, the modem is used only when the WAN cable is out.
- [ ] A Burrow VPN tunnel comes back after the switch.

**Safety**

- [ ] From the modem's side, the router's pages and SSH do not answer.
- [ ] A port scan of LAN addresses from the modem's side finds nothing.
- [ ] Hardware flow offload still works on the 10G WAN port with a modem in the wan zone: compare CPU load before and after.
- [ ] A modem that uses the same addresses as the LAN shows the warning, and the LAN keeps working.
- [ ] **Remove…** leaves `network`, `firewall`, and `mwan3` as they were, with Multi-WAN still on.
- [ ] Mobile data used in 24 hours with nothing switched over.
