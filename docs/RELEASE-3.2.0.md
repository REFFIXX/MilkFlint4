# MilkFlint4 3.2.0

A polish and power-user release for the **GL.iNet GL-BE14000 (Flint 4)** on OpenWrt `main` / kernel **6.18** — finishing **VLAN integration** across the UI, adding **per-VLAN VPN policy routing**, bringing **honest `Live:` readbacks** and a consistent **`SaveBar`** flow to core pages, persisting **10G WAN / PHY link & error history**, and adding **on-router config snapshots** with one-click restore.

Coming from **2.0.0 through 3.1.0**, keep your settings.

The Wi-Fi driver (`mt76`), switches, and board firmware are the same stock OpenWrt `main` base as 3.1.0.

## Highlights

### Full VLAN Integration & Per-VLAN VPN Routing

- **Friendly VLAN labels & filter pills in All devices:** Shows your custom VLAN names (`Homelab Network`, `IoT`, etc.) instead of raw `vlan44` interface IDs, adds network filter buttons whenever more than one network is present, and adds a **Network / VLAN** row with a quick **Manage** link inside each device's side sheet.
- **Per-VLAN VPN policy routing (`Send through a VPN`):** Route any custom VLAN zone wholly through your WireGuard tunnel with one switch — emits the same `wg_out_<zone>` forwarding, `wg_out_mark_<zone>` MARK rule, and `wg_out_leak_<zone>` kill-switch DROP rule as Guest Wi-Fi, and plugs automatically into **AdGuard Home**'s VPN DNS leak protection and `vpn-dns`.
- **Empty VLAN warning & design note:** Custom VLAN cards with zero ports and zero Wi-Fi SSIDs now show a clear **No ports or Wi-Fi** badge, and the **Physical port map** explains why MilkFlint4 uses dedicated `br-vlan<ID>` bridges (with `<port>.<ID>` trunks) instead of silently forcing `vlan_filtering=1` on `br-lan`.

### Truly Professional UI Polish & Honest Live State

- **Live daemon & interface badges:**
  - **UPnP:** `Live: running` / `Live: stopped` / `Live: off` backed by `pidof miniupnpd` instead of saved UCI alone.
  - **Tailscale:** Real `Live:` status `Badge` (`connected`, `login`, `starting`, `stopped`, `off`) right beside the status heading.
  - **WireGuard (Remote access):** `Live: up` / `Live: checking` / `Live: down` / `Live: off` reflecting the actual tunnel interface state.
- **Consistent `SaveBar`:** Moved **Performance tuning** onto the sticky bottom `SaveBar` to match the rest of the app.
- **Contextual error recovery:** Failed applies in `ApplyStatus` now reassure users that their previous working config was kept and offer a one-click **Open Logs** link.

### 10G WAN / PHY History Trend

- Persists a rolling **72-sample** timeline of the active WAN port's link state, speed, carrier flaps, RX/TX errors, and CRC errors to `/etc/milkflint/wan-phy-history.json` (`0700`/`0600`, recorded when checking the **10G WAN & PHY** tab at most every 5 min, preserved in `keep.d/milkflint`).
- Displays a sleek Monokai milk status strip (**Link up clean / errors seen / Link down**) right inside **Network diagnostics → 10G WAN & PHY**.

### On-Router Config Snapshots

- Save up to **5** compact `/etc/config` checkpoints right on the router under `/etc/milkflint/snapshots` (`0700`/`0600`, preserved in `keep.d/milkflint`) with optional labels.
- Restore any snapshot in one click (with confirmation dialog and automatic reboot) or delete old checkpoints directly from **System → Backup & reset**.

## On the router

- A wired device and a phone both show online.
- The WAN link is up.
- **All devices** displays custom VLAN labels, filter pills, and a **Manage** link in the device side sheet.
- **Send through a VPN** lists custom VLANs and routes all traffic from an enabled VLAN through WireGuard.
- **UPnP**, **Tailscale**, and **WireGuard** show accurate `Live:` status badges matching running services.
- **Network diagnostics → 10G WAN & PHY** renders the **WAN link & error history** strip.
- **Backup & reset** creates, lists, restores, and deletes on-router snapshots cleanly.
- Settings from the previous version are still there.
