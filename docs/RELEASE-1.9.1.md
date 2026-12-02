# MilkFlint4 1.9.1 — diagnostics, Wi-Fi health, UPnP IPv6, and firewall preview

MilkFlint4 1.9.1 builds on 1.9 for the **GL.iNet GL-BE14000 (Flint 4)** on kernel **6.18**, completing the native MilkFlint Monokai management workflow without exposing users to LuCI, improving menu and access-point visibility, and applying compatible OpenWrt 25.12 security fixes while leaving MT76 wireless driver and firmware pins unchanged.

## Highlights

### Native Network Diagnostics (`#/network-diagnostics`)
- Added a bounded `milkflint.diagnostics` rpcd backend (`run`, `overview`) with strict host/IPv4/IPv6 input validation, POSIX execution timeouts, and 12 KB capped output.
- Added **Ping** with parsed packet-loss and min/avg/max latency cards, **Traceroute** with parsed hop latency table, **DNS lookup** with structured A/AAAA/CNAME/MX/TXT/NS records, and **Route lookup** (`ip route get`).
- Added live **WAN / gateway / internet / DNS health** checks, **IPv4 + IPv6 neighbour table** (with DHCP/host-hint names and NUD state badges), and kernel **IPv4/IPv6 routing tables** under Network in both router and access-point modes.

### UPnP IPv6 Pinholes & Safe Defaults (`#/upnp`)
- Extended `milkflint.upnp` (`mappings` and `clear`) to parse IPv6 PCP pinholes from `miniupnpd.leases6` alongside IPv4 UPnP/NAT-PMP mappings and clear both together.
- Added IPv6 hostname enrichment via `getHostHints()`, `[addr]:port` formatting, family badges, and unique keys across UPnP and Port forwards tables.
- Added a one-time `uci-defaults` guard (`milkflint.defaults.upnp`) keeping UPnP disabled by default, `secure_mode` enabled by default, and `upnp_lease_file6` configured without overwriting user choices on upgrade.

### Native Wi-Fi Health View (`#/wifi-health`)
- Added a read-only `milkflint.wifi_health` rpcd module surfacing 802.11r/k/v interface configuration, `wpad-mbedtls` readiness, `usteer` running/neighbors, `mesh11sd` peers, and recent wireless/roaming/steering/disconnect/DFS events.
- Built plain-language client link quality scoring (sorted weakest-first with SNR, PHY rates, and troubleshooting guidance) and filterable plain-language explanations for roaming attempts, BSS transition steering, disconnects, and radar events.

### Firewall & Port Forward Change Preview
- Added live plain-language **Change preview** panels inside the Firewall rule editor (`RuleSheet`) and Port forward editor (`ForwardSheet`) above the `/etc/config/firewall` UCI preview.
- Highlights internet exposure (`High internet exposure`, `Scoped internet exposure`, or internal/block), affected ports, protocols, source networks, and unsafe configurations (open-all rules, sensitive management ports like SSH/HTTP/HTTPS/SMB/RDP, wide port ranges, and wildcard `*` zones), plus a before/after summary when editing existing rules.

### Menu Structure, LuCI Audit & Monokai Polish
- Verified zero `/cgi-bin/luci` links remain in `milkflint/ui/src/`, while keeping `/www/cgi-bin/luci` redirected to `/milkflint/` and preserving required backend packages (`luci-base`, `luci-rpc`, `luci-ssl`, `luci-theme-footstrap`).
- Made **Wi-Fi roaming** and **Mesh** available in access-point mode alongside **Wi-Fi health** and **Network diagnostics**, resolved the duplicate `order: 35` collision in System (`Notifications` moved to `45`), grouped Network pages cleanly (`DNS` → `IPv6` → `LAN` → `Dynamic DNS` → `Operating mode` → `Network diagnostics`), and updated search keywords (`keywords.ts`).

### Security & Maintenance (OpenWrt 25.12)
- Verified OpenWrt **v25.12.6** remains the latest tagged 25.12 stable service release (`v25.12.7` not yet released) and `feeds.conf.default` remains aligned with `v25.12.6` + pinned `burrow`.
- Backported upstream `openwrt-25.12` security updates for **`uhttpd`** (`2026-11-05` / `93b05e0b`, adding `max_requests_per_source` and DoS hardening) and **`dnsmasq` 2.93** (`PKG_RELEASE:=4`, CVE/vulnerability cherry-picks `001`–`015` from `openwrt-25.12`).
- Retained in-tree MilkFlint packages (`miniupnpd` `2.3.11`, `dnsproxy` `0.86.0`, `adguardhome` `0.107.80`, `banip` `1.9.1-5`), `ca-certificates` (`20260816-3` with emSign root blacklist), and untouched MT76 wireless driver and firmware pins.

## Validation

- TypeScript (`tsc -b`), ESLint (`--max-warnings 0`), and Prettier (`format:check`): passed.
- Unit tests (`node ./tests/run-unit-tests.mjs` in WSL): 991/991 passed (including `network-diagnostics-model.test.ts`, `wifi-health-model.test.ts`, `firewall-preview.test.ts`, `page-search.test.ts`, `design-tokens.test.ts`, and `ubus-connections.test.ts`).
- Browser tests (`vitest run` with Playwright Chromium): 14 files, 104/104 passed.
- Production UI build and OpenWrt package sync (`pnpm build && node scripts/package.ts`): updated `package/milkflint/milkflint-ui/htdocs/`.

## Upgrade

- Sysupgrade: `milkflint4-1.9.1-*-glinet_gl-be14000-squashfs-sysupgrade.bin`
- Factory image: `milkflint4-1.9.1-*-glinet_gl-be14000-squashfs-factory.bin`

Verify the published SHA-256 checksum for the selected image before upgrading.
