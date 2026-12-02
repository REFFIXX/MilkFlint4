# MilkFlint4 1.9.1 — Native Burrow VPN, Network Diagnostics, Wi-Fi Health, UPnP IPv6, and Firewall Preview

MilkFlint4 1.9.1 builds directly on **MilkFlint4 1.8** (rolling in all 1.9 enhancements and fixes) for the **GL.iNet GL-BE14000 (Flint 4)** on kernel **6.18**. It completes the native Monokai milk management experience without sending users to LuCI, adds native diagnostics, Wi-Fi health insights, firewall previews, and IPv6 UPnP pinhole visibility, and applies compatible OpenWrt 25.12 security fixes while leaving MT76 wireless driver and firmware pins unchanged.

**Upgrade path:** Keep settings directly from **MilkFlint4 1.8**. A one-time `uci-defaults` guard (`milkflint.defaults.upnp`) sets safe UPnP defaults only when unconfigured and preserves existing user settings. GL-BE14000 MT7988A, MT7996, YT9224, RTL8261C, and MT76 wireless driver and firmware pins remain unchanged.

---

## What's New

### Native Burrow VPN & Provider Sign-In
- **Complete Native VPN Configuration:** Configure routed networks, exit and entry locations, hop mode, MTU, DNS, IPv6 policy, kill switch, automatic routing, rotation, watchdog, handshake timeout, and retry count without visiting Burrow's LuCI pages.
- **Browser-Side Proton SRP Sign-In & 2FA:** Added Proton SRP sign-in with two-factor verification on the native Burrow page—password proof generation runs in the browser so the plaintext password is not sent to MilkFlint's router API.
- **Validated Router Control & Lifecycle:** Extended the pinned Burrow feed via a maintained patch so all reads, validation, writes, account management, and tunnel apply/disconnect actions go cleanly through Burrow's `ubus` API rather than direct UCI edits.

### Native Network Diagnostics (`#/network-diagnostics`)
- **Ping & Traceroute:** Run ping tests with parsed packet-loss and min/avg/max latency cards, plus traceroute with a parsed hop latency table.
- **DNS & Route Lookup:** Query structured DNS records (`A`, `AAAA`, `CNAME`, `MX`, `TXT`, `NS`) and trace kernel route selection (`ip route get`) across IPv4 and IPv6.
- **Live Health, Neighbours & Routes:** Inspect WAN, gateway, internet, and DNS health probes alongside a searchable IPv4/IPv6 neighbour table (enriched with DHCP/host names and NUD state badges) and kernel IPv4/IPv6 routing tables.
- **Safe Router Execution:** Backed by a bounded `milkflint.diagnostics` `rpcd` module (`run`, `overview`) with strict host/IPv4/IPv6 validation, POSIX execution timeouts, and 12 KB capped output, available under **Network** in both router and access-point modes.

### Native Wi-Fi Health (`#/wifi-health`)
- **Client Link Quality:** Ranks connected clients weakest-first with plain-language link ratings, SNR, PHY TX/RX rates, and troubleshooting guidance.
- **Roaming, Steering & Mesh Status:** Surfaces 802.11r/k/v configuration, `wpad-mbedtls` readiness, `usteer` steering/neighbour status, `mesh11sd` peers, and radio health in one native view—no LuCI pages required.
- **Plain-Language Event Feed:** Translates recent roaming attempts, BSS transition steering events, disconnects, and DFS/radar logs into readable explanations with category filters.

### Firewall & Port Forward Change Preview
- **Understand Impact Before Saving:** Live **Change preview** cards inside both the Firewall rule editor (`RuleSheet`) and Port forward editor (`ForwardSheet`) explain what a rule allows, blocks, or exposes before changes hit `/etc/config/firewall`.
- **Exposure & Risk Highlights:** Flags internet exposure level (`High internet exposure`, `Scoped internet exposure`, or internal/block), affected ports, protocols, and source networks, and warns on risky setups (open-all rules, sensitive management ports such as SSH, HTTP, HTTPS, SMB, or RDP, wide port ranges, and wildcard `*` zones), including a before/after summary when editing existing rules.

### UPnP IPv6 Pinholes & Safe Defaults (`#/upnp`)
- **IPv6 PCP Pinholes:** Extends `milkflint.upnp` (`mappings` and `clear`) to parse IPv6 pinholes from `miniupnpd.leases6` alongside IPv4 UPnP/NAT-PMP mappings.
- **Unified Visibility & Clearing:** Displays IPv6 hostnames via `getHostHints()`, `[addr]:port` formatting, and IPv4/IPv6 badges across UPnP and Port forwards, and clears IPv4 mappings and IPv6 pinholes together.
- **Secure Defaults:** Keeps UPnP disabled by default, `secure_mode` enabled by default, and `upnp_lease_file6` configured on fresh setups without overwriting existing configurations on upgrade.

### Dynamic DNS, Backup Restore, Navigation & LuCI Removal
- **Native Workflows Throughout:** Includes native Dynamic DNS management, improved backup restore handling, and resolved LuCI CGI file ownership packaging conflicts during image builds.
- **Zero User-Facing LuCI Links:** Confirmed zero `/cgi-bin/luci` links remain anywhere in `milkflint/ui/src/`, while keeping `/www/cgi-bin/luci` redirected to `/milkflint/` and retaining internal OpenWrt RPC libraries and backend packages (`luci-base`, `luci-rpc`, `luci-ssl`, `luci-theme-footstrap`).
- **Cleaner Menu & Access-Point Visibility:** Exposed **Wi-Fi roaming**, **Mesh**, **Wi-Fi health**, and **Network diagnostics** in access-point mode, resolved the duplicate System menu order collision (**Notifications** moved to `45`), grouped **Network** pages (`DNS` → `IPv6` → `LAN` → `Dynamic DNS` → `Operating mode` → `Network diagnostics`), and updated page search keywords.
- **Monokai Milk Polish:** Consistent Monokai milk layout, responsive cards, sidebar reboot action, and contextual "Why?" help tips across new and updated settings.

### Security & Hardware Maintenance
- **OpenWrt 25.12 Security Backports:** Verified **v25.12.6** remains the latest tagged OpenWrt 25.12 release (`feeds.conf.default` aligned with `v25.12.6` + pinned `burrow`), and backported upstream `openwrt-25.12` security fixes for **`uhttpd`** (`2026-11-05` / `93b05e0b`, adding `max_requests_per_source` and DoS hardening) and **`dnsmasq` 2.93** (`PKG_RELEASE:=4`, CVE/vulnerability patches `001`–`015`).
- **Reliability & Hardware Stability:** Retains the 1.8 fixes for radar scan startup/stop races, monotonic router time display, persistent AdGuard Home query history, ntfy notifications, WireGuard client profiles and routing, and SQM controls; retains in-tree MilkFlint packages (`miniupnpd` `2.3.11`, `dnsproxy` `0.86.0`, `adguardhome` `0.107.80`, `banip` `1.9.1-5`) and `ca-certificates` (`20260816-3` with emSign root blacklist); and preserves GL-BE14000 MT76 wireless driver and firmware pins untouched.

---

## Validation

- TypeScript (`tsc -b`), ESLint (`--max-warnings 0`), and Prettier (`format:check`): passed.
- Unit tests (`node ./tests/run-unit-tests.mjs` in WSL): **991/991 passed**.
- Browser tests (`vitest run` with Playwright Chromium): **14 files, 104/104 passed**.
- Production UI bundle packaged into `package/milkflint/milkflint-ui/htdocs/`.

## Upgrade

- **Sysupgrade:** `milkflint4-1.9.1-*-glinet_gl-be14000-squashfs-sysupgrade.bin`
- **Factory (fresh install):** `milkflint4-1.9.1-*-glinet_gl-be14000-squashfs-factory.bin`

Verify the published SHA-256 checksum for the selected image before upgrading.
