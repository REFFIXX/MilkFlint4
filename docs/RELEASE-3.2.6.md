# MilkFlint4 3.2.6

OpenWrt `main` · kernel **6.18.68** · GL.iNet GL-BE14000 (Flint 4) only · **Monokai milk** theme.

## Highlights

### Newer OpenWrt and Wi-Fi driver

- Based on OpenWrt `main` of 24 December 2026.
- The Wi-Fi driver (`mt76`, 17 December 2026), `mac80211`, `hostapd`, `wifi-scripts`, `netifd`, `uci`, and `firewall4` move together, from the same OpenWrt commit.
- The driver frees the beamforming state of a device that leaves. Before, a router that was up for long could stop beamforming to new devices.
- The driver recovers better when the Wi-Fi chip stops answering, and has fixes for roaming, power saving, and radar channels.
- The three MilkFlint fixes for `mt76` are part of the driver now.

### banIP 2.0.1

- Your lists, countries, allowlist, and blocklist carry over.
- Open connections of an address end at once when banIP blocks it.
- The log monitor starts again by itself, so sign-in attackers stay blocked after the log service restarts.
- Automatic range blocks are at most a `/24` (IPv4) or a `/48` (IPv6), so one attacker cannot block a whole provider.
- A list that cannot be reached is skipped. A country without a file no longer stops the others.
- New lists: **AbuseIPDB** (about 130,000 addresses) and **ThreatFox** (needs a free abuse.ch key). The list **urlvir** no longer exists and is removed.
- New burst settings for the ICMP, SYN, and UDP limits.
- **Every internet line is protected now.** With Multi-WAN or a USB modem, banIP filtered only the first line.

### Live Traffic

- Click a country, a network, a device, or a port to see only that.
- **Pause** and **Replay** show the last 10 minutes again.
- Speeds for each country, network, device, and connection.
- IPv6 devices, a second internet line, and connections that start from the internet show correctly.
- Reads up to 16,000 connections, and stops drawing while it is off the screen.

### AmneziaWG in Send Through a VPN

- AmneziaWG is WireGuard with its packets disguised, for networks and countries that block VPNs.
- Import your provider's AmneziaWG `.conf` file, as you do for WireGuard. The page shows **Disguise (AmneziaWG)** when the file has it.
- Profiles, the kill switch, VPN DNS, and the Smart Queue in the tunnel work the same. Plain WireGuard does not change.

### Send Through a VPN fixes

- **With Kill switch off, devices went around a VPN that was working.** The check for a dead tunnel read the wrong value and always said that the tunnel was dead. Now they go out directly only while the VPN does not answer.
- **With Multi-WAN on, the VPN keeps working when an internet line comes back.** Multi-WAN deleted the rules that send your devices into the VPN. Your existing VPN is moved to other rule numbers at the first start.
- Deleting the last saved profile removes it, with its private key. Before, it stayed on the router.

### Internet port and VLANs

- **Use as internet** says which cable to move, and refuses a port that carries a second internet line.
- VLANs & Ports locks the port of a second internet line, as it does the first.
- The advice to restart the router for the 10G port shows only when that port has a problem.

### Settings survive a full disk and a power cut

- When the storage was full, a save could empty a settings file, such as the one with your DHCP and DNS settings, and the page still said it was saved. Now the old settings stay, and the page says that the storage is full.
- A backup file that is damaged or cut off is refused before anything changes. Before, half of it could be restored.
- Back in router mode after access point mode, UPnP is on again if it was on, and banIP protects the internet line again within seconds.
- The first settings snapshot no longer shows twice in the list.
- Files such as the AdGuard Home settings, the banIP lists, and your SSH keys are on the flash before they replace the old ones.

### Faster and safer pages

- With the log service off, pages could stand still for 11 seconds. Now they do not wait for it.
- USB Sharing answers about twice as fast.
- **Startup** no longer switches off `boot`, `done`, `network`, or `rpcd`: without them, the router starts without DNS or network. An upgrade turns them on again. More services ask before they stop.
- **Mesh** asks first before Auto-config gives the router another address and other Wi-Fi names.
- **Smart Queue** no longer says that uploads run differently from what you saved on a gigabit line. The **Upload multi-queue** switch is gone, because the current scripts do not read it.
- **Content Filtering** says that nothing is filtered while AdGuard Home is off.
- **Notifications** says what is missing when it cannot be saved.
- Page and tab names are written alike everywhere: **Live Traffic**, **Backup & Reset**, **VLANs & Ports**.

## Upgrade notes

- **Keep settings: ON** when upgrading from **2.0.0** through **3.2.5**.
- **Keep settings: OFF** (`sysupgrade -n`) when coming from GL.iNet stock, official OpenWrt, or MilkFlint4 `1.x`.

## On-router checks

- A wired device and a phone both show online.
- The WAN link is up.
- Settings from the previous version are still there.
- **Security → banIP** shows it is on, with your lists.
- Confirm all three Wi-Fi bands start and a client can associate on each band.
