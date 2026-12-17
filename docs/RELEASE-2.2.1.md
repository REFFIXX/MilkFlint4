# MilkFlint4 2.2.1

MilkFlint4 2.2.1 keeps a Wi-Fi band joinable when a hardware address is set, lets Guest and IoT set that address per band, and shows Connected devices on the front panel. Keep settings from 2.0.0 through 2.2.0.

## Wi-Fi

- **A band stays joinable.** A new address at each start, or a custom BSSID, was beaconed even when the MT7996 radio cannot receive on it. Devices then could not join that band, Guest and IoT included. An address the radio cannot answer is skipped when Wi-Fi starts, and the radio keeps an address it can answer. A saved address that does not fit stays in the config and is skipped; the log names it. An address is used when it is the radio’s factory address, or that address with only the first byte changed for another network on the band.
- **Guest and IoT.** Each of those networks can set a hardware address per band, or ask for a new one at each start. The same rule applies, so an address the radio cannot answer leaves the band joinable.

## Front panel

- **Connected devices.** The page stayed off the panel’s list even with it enabled in LCD Setup. The panel loads that page while the DHCP snoop service is running, and the image did not include the service. `udhcpsnoop` now starts with the router. It publishes the service and reads DHCP names. Its device list stays empty, so it does not attach traffic filters and it leaves Smart Queue’s interface alone.

## On the router

- A wired device and a phone both show online.
- The WAN link is up.
- Settings from the previous version are still there.
