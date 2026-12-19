# MilkFlint4 2.2.7

- Moving the internet port carries over MAC, MTU, and Smart Queue
- Home and mode switching follow the live internet port
- Fixed banIP MaxMind block mode, WireGuard allow-through, and region support
- Fixed MaxMind key preservation on sysupgrade and automatic zone reload after download
- Fixed Device Control daily budget counting, shared person threshold, and midnight reset
- Fixed Performance Tuning CPU governor persistence on boot
- Fixed Wi-Fi, VPN client, Tailscale, Content Filtering, USB sharing, DHCP import, and UI edge cases

Coming from 2.0.0 through 2.2.6, keep your settings.

The Ethernet driver, the two switches, Wireless Ethernet Dispatch, and the Wi-Fi driver are the same ones as 2.2.6.

## Moving the internet port and mode switching

- A custom MAC or MTU moves to the new internet device and is cleared from the old LAN port (including base-port MTU when a provider VLAN is active)
- On a port with no custom MAC saved, the old port's live hardware MAC is kept as an override so the provider keeps seeing the same address
- An implicit provider VLAN creates an 802.1q device override instead of writing legacy `network.wan.macaddr`
- Adding a VLAN clears the base device's custom MAC so Reset clears it completely, and legacy `network.wan.mtu` is unset when changed
- Smart Queue follows the new internet port automatically (and follows VLAN changes without a protocol change)
- The port-move dialog stays open and reports an error if applying fails
- Home's port list and AP/router mode switching read the live `wan.device` instead of the factory `board.json` role
- Mode switching stops/restarts `/etc/init.d/sqm`, handles `pppoe-wan` queues and hardware flow-offload state, prevents a brief concurrent-launch race, and stops polling once finished

## banIP, Firewall Log, and MaxMind

- **Let WireGuard through country blocks** now applies to `table inet milkflint_geo` in MaxMind block mode as well as ipdeny
- MaxMind block mode reads `ban_region` alongside `ban_country`, and toggling countries/regions no longer re-adds the ipdeny `country` feed
- After a MaxMind download builds zone files, `banip-sync` runs automatically to load them; old zone files are kept if conversion yields no output, and stale `.ready` markers are cleared before replacing
- `/etc/milkflint/maxmind.key` is now kept across sysupgrades (`conffiles`)
- MaxMind key save and download buttons handle errors cleanly instead of dropping unhandled rejections
- GeoIP update background launch no longer depends on `nohup`
- AbuseIPDB IPv6 filtering now expands compressed addresses, catching uncompressed loopback/unspecified (`0:0:0:0:0:0:0:1`, `0:0:0:0:0:0:0:0`) and `2001:0db8::1` while allowing `2001:db80::1`

## Device Control, Clients, and Tuning

- Device Control daily budgets now enforce a ≥55 s elapsed-time check so SIGHUPs and early wakeups cannot overcount minutes or clobber byte deltas
- The 128 KiB activity threshold is summed across all of a person's devices rather than checked per device
- Daily minutes reset cleanly at local midnight even when `nlbwmon` is unavailable, and usage state is only written when changed
- Client tracking only writes `/etc/milkflint/devices.json` when a device is added, pruned, or older than 60 s
- DHCP reservation import strips inline `# comments`, flags duplicate IPs inside the imported file, catches file read errors, and keeps the dialog open if applying fails
- Performance Tuning adds `/etc/init.d/milkflint-tuning` so a saved CPU governor is re-applied on every normal boot, and avoids creating a duplicate `network.globals` section

## Wi-Fi, VPN, Content Filtering, USB, and UI fixes

- Toggling Downlink MU-MIMO on **Networks & radios** now syncs `milkflint.wifi.muru_<band>_mimo_dl`
- Wi-Fi Health and Mesh stringify numeric peer IDs before schema validation; Wi-Fi Scan accepts omitted `width`/`center`
- Wi-Fi driver band headings no longer collide with switch IDs, so clicking a switch label toggles the switch
- VPN client surfaces `saveProfiles()` errors and keeps profile edits dirty instead of silently discarding them
- Tailscale keeps the login URL returned by `login()` if `AuthURL` is not yet populated in daemon status
- Content Filtering includes the curated ads list when the **Block ads & trackers** switch is on and handles transient activity-log errors
- USB sharing stops MiniDLNA before unmounting, quotes spaced NFS export paths, accepts USB enclosures whose `removable` flag is `0`, and returns a schema-matching error object on invalid device
- IPv6 page reads `wan_6` fallback and updates `network.wan.ipv6` under PPPoE
- Network Devices keeps configured UCI values separate from live kernel defaults when editing an existing device
- Static Routes rejects combining CIDR notation in Target with a separate Netmask
- `mwan3` degrades gracefully if `mwan3 status` fails schema parsing
- LAN conntrack `num()` trims whitespace before parsing `nf_conntrack_max`
- Firmware upgrade upload checks JSON `{ failure }` bodies on HTTP 2xx responses
- `homeReply` accepts an empty `{}` reply when no Home layout has been saved yet
- Internet Ports copy uses consistent **Port** / **Name** wording

## On the router

- A wired device and a phone both show online.
- The WAN link is up.
- Settings from the previous version are still there.
