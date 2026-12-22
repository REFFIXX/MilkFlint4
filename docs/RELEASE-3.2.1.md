# MilkFlint4 3.2.1

OpenWrt `main` · kernel **6.18** · GL.iNet GL-BE14000 (Flint 4) only · **Monokai milk** theme.

## Highlights

- **Live Traffic (`#/traffic-flow`, under Speed & latency)**
  - Adds a **3D spinning orthographic globe** (offline Natural Earth 110m coastlines, drag-to-spin, scroll-to-zoom, animated great-circle arcs, hover tooltips, click-to-filter, and pulsing crimson **Blocked probes** from **Firewall Log**).
  - Adds the live **Flint 4 (MT7988A) Device Pipeline** (`Internet` latency → animated ↓/↑ tubes → 4-core CPU & SQM/CAKE hub → `6 GHz` / `5 GHz` / `2.4 GHz` / `Ethernet` → active devices).
  - Adds **Top countries**, **Top networks & ASNs**, clickable **TCP & UDP Port Treemaps**, searchable **Live streams**, **Blocked probes**, and a **Live activity timeline**.
  - Reads live CSS theme variables (`palette.ts`) across **Monokai milk** and all themes (zero hard-coded colors; **33.3 KB gzipped** lazy chunk).
  - Bundles free offline **DB-IP Lite Country + ASN** (`.mmdb`, CC BY 4.0, no API key required) at CI build time under `/usr/share/milkflint/geoip/`; user MaxMind databases in `/usr/share/GeoIP/` automatically take priority.
- **Native Burrow AirVPN support (`burrow-airvpn`)**
  - Enables `burrow-airvpn` alongside Burrow `v0.4.0` (`9a76828`), with CI rootfs verification and `milkflint/feed-packages.mk` registration.
  - Extends `100-milkflint-native-settings.patch` so Burrow's native settings RPC validates and persists instance-scoped provider options (`airvpn_device`, `airvpn_entry`, `airvpn_port`) through `validate_options()`.
  - Adds `devices`, `provider_rpc`, `remove_device`, and `provider_rpc_write` to `burrow-vpn/acl.json`.
  - Adds native AirVPN API-key sign-in guidance, an **AirVPN devices** manager (create, rename, remove with confirmation, restore), exclusive per-tunnel device selection, **Entry 1 / 3** and **Port 1637 / 47107 / 51820** pickers (enforcing port `51820` on Entry `3` only), and Connect guardrails until a device is saved.
- **UI declutter & cleaner Home**
  - Collapses advisory **Home** banners (LuCI on, HW offload + SQM, SQM > 1.5 Gbit/s, empty VLAN, SQM + Multi-WAN) into a compact header **notices** pill that opens a dialog with direct links; real crash alerts (AdGuard Home / banIP) remain visible.
  - Trims redundant subtitles, footnotes, internal path/UCI jargon, and duplicate checkmarks across **Home** (**Responsiveness**, **SQM**, **Packet path**, **Temperatures**, **FirstBootWizard**), **All devices**, **Live traffic**, **Ports**, **Mesh**, **VLANs**, **Static routes**, **Multi-WAN**, **Interfaces & devices**, **Data usage**, **Tailscale**, **LuCI access**, **USB sharing**, **Burrow VPN**, **banIP**, and **Processes**.
- **Deep audit & stability fixes (before release)**
  - Fixes LAN IPv6 dropping every ~45–50 minutes across short ISP IA_PD prefix renewals: sets `dhcp.lan.ra_default='1'`, `ra_maxinterval='60'`, and `ra_mininterval='20'` by default in `uci-defaults.sh` (once-gated, preserving explicit user settings) and `mode-switch`, and exposes both controls under **Network → IPv6 → More settings**.
  - Renames Live traffic's ubus object from `milkflint.traffic` to `milkflint.trafficflow` to eliminate the object-name collision with **Data usage**, and adds a duplicate-object check to `scripts/check-milkflint.py`.
  - Raises `<ApplyStatus />` to `z-[60]` so saving/error toasts always appear above open dialogs and sheets instead of behind the scrim.
  - Fixes **Live traffic** backend telemetry: reads `/tmp/milkflint/netquality.json` latency, parses CAKE `av_delay` (`us`/`ms`/`s`) and `backlog` (`b`/`Kb`/`Mb`) across all tins, evicts GeoIP cache by oldest timestamp, queries `/usr/sbin/log-viewer-query` for blocked probes (cached 5 s), avoids same-second Mbps delta spikes, and skips inbound WAN destination flows.
  - Fixes **Live traffic** UI: protocol-aware TCP/UDP port filtering, filter chip clears port too, native non-passive wheel zoom, true pause via `usePoll` `enabled`, `"Reconnecting"` badge on background errors, dynamic globe tooltip clamping, and narrow-screen pipeline card clipping.
  - Adds `'lost'` block status handling to **Radar scan**'s Zod schema and UI badge so interrupted scans never break status polling.
  - Fixes **Burrow VPN** / **AirVPN**: disables duplicate connects while `'connecting'`, guards numeric inputs against `NaN`, scopes button spinners per action, uses `Promise.allSettled` for resilient status loads, and separates mutation success from refresh errors.
  - Adds modal close guards & control feedback in **Multi-WAN**, keyed per-button spinners & Delete confirmation dialog in **USB sharing**, per-agreement End spinner & error state in **TWT**, Restart/Stop spinners & Edit lock in **Interfaces & devices**, and Discard double-click guard in **Upgrade**.
- **High-severity runtime & VLAN fixes**
  - `uci-defaults.sh`: no longer latches `milkflint.defaults.wifi_be` before `/etc/config/wireless` exists, and preserves existing `tx_burst` / `hostapd_options`.
  - `radar-scan`: stops prematurely rewriting a clean 5 GHz DFS home channel to `36` while waiting for CAC after 20 s; only falls back when the home channel is actually in DFS non-occupancy (`unavailable`).
  - **Firewall → Zones**: switches from `managedBy[...]` to `managerOf(...)` so custom `zone_vlan*` sections display as managed by **VLANs & ports**.
- **Correctness & UX polish across 20+ pages**
  - **Static routes**: renders failed apply errors inline inside Add/Edit and Delete dialogs and guards closing while busy.
  - **Time**: refreshes the live clock after syncing from the browser and eliminates render-phase `setState`.
  - **Wi-Fi**: skips empty `getRegulatory('')` calls and fixes the mixed-country **Use GB** confirmation no-op.
  - **UsePoll**: scopes errors by `key` so stale errors never leak across filter/tab switches.
  - **Firewall**: guards `JSON.parse` and exit status when reading nftables counters.
  - **Wi-Fi roaming & Mesh**: avoids empty `" dBm"` on `null` signal, adds `interfaces`/`mesh_interfaces` fallback to `wifi-health/rpcd.uc`, places `<ApplyStatus />` above `<SaveBar />`, and clears clipboard timers on unmount.
  - **Multi-radio `phy0` safety**: `wifi-muru`, `wifi-twt`, and `wifi-spr` skip shared multi-band phys instead of writing `6g` flags across all bands.
  - **Radar scan**: catches `stopScan()` failures, surfaces `reports.error`, distinguishes `lost` status, and writes watchdog state atomically.
  - **Error & state polish**: `firewall-log`, `test-bench`, `device-control` (clears 20 s settling timer), `burrow-vpn` (spinners, modal error retention, `accountLabels` cleanup), `mwan3` (empty-state rows, spinners, delete guard), `packages` (locks respected on Install tab), `usb-share` (Edit/Delete, `section` returned, `ok: false` checks), `luci-access` (auto-disable error surfacing + feedback), `lcd-setup` (panel power feedback), `tailscale` (live badge variant + logout confirmation), `dynamic-dns` (defers blank-form validation until edited), `clients` (empty-filter reset actions), `content-filtering` (clears stale `saveMsg`), `data-statistics` (accurate persistence copy + mounts `HistoryCard` only when saved), `wifi-health`, `startup`, `network-quality` (strict IPv4/port regex), `apk-pins` comments, and unified `errorMessage(err)` handling.

## Held packages & driver firmware

No held OpenWrt core packages or drivers were bumped in `3.2.1`:
- **`mt76`** stays held pending Flint 4 WED/MU hardware validation.
- **`hostapd`**, **`netifd`**, and **`uci`** stay held for `3.2.1` (candidates for an isolated `3.3.0` test branch).
- `burrow-adguard` remains disabled (requires the external `TrustTunnelOpenWrt` feed).

## Upgrade compatibility

- **Keep settings from `2.0.0` through `3.2.0`.**
- From stock GL.iNet, official OpenWrt, or `1.x`, leave **Keep settings** off.

## On the router

- A wired device and a phone both show online.
- The WAN link is up.
- **Burrow VPN** lists **AirVPN** in Provider accounts, manages **AirVPN devices**, and blocks first Connect until a device is selected and saved.
- **AirVPN** rejects port `51820` on Entry `1` and allows it on Entry `3`.
- **Firewall → Zones** labels custom `zone_vlan*` sections as managed by **VLANs & ports**.
- **Radar scan** does not move a clean 5 GHz DFS home channel to `36` while waiting for CAC.
- LAN clients retain external IPv6 past 60 minutes across ISP prefix renewal (`ra_default='1'`, `20–60 s` RA intervals).
- **USB sharing** edits and deletes Samba shares cleanly.
- Settings from the previous version are still there.
