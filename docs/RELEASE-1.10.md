# MilkFlint4 1.10 — Native Content Filtering, Burrow VPN, Network Diagnostics, Wi-Fi Health, UPnP IPv6 & Firewall Preview

MilkFlint4 1.10 builds directly on **MilkFlint4 1.8** (rolling in every improvement from the 1.9 development line plus the all-new **Native Content Filtering** suite) for the **GL.iNet GL-BE14000 (Flint 4)** on kernel **6.18**. It delivers full native parental/content filtering without sacrificing 10G or Wi-Fi hardware acceleration, removes user-facing LuCI exits across the router interface, and includes compatible OpenWrt 25.12 security backports while keeping MT76 wireless driver and firmware pins untouched.

**Upgrade path:** Keep settings directly when upgrading from **MilkFlint4 1.8** (or earlier 1.9/1.9.1 test builds). A one-time `uci-defaults` guard (`milkflint.defaults.upnp`) applies safe UPnP defaults only when unconfigured and preserves existing user settings. Existing Device control people/groups automatically integrate with the new Content filtering profiles. GL-BE14000 MT7988A, MT7996, YT9224, RTL8261C, and MT76 wireless driver and firmware pins remain unchanged.

---

## Highlights

### Native Content Filtering (`#/content-filtering`) — Phase 1 & Phase 2
- **Keeps 10G & Wi-Fi Hardware Offload Active:** Unlike Netify DPI on stock firmware (which disables hardware/network acceleration), MilkFlint enforces DNS filtering + targeted port-853/DoH firewall rules ahead of flow offload so MT7988A / WED multi-gig acceleration stays running at full wire speed.
- **Protection Presets & Network-Wide Policy:** Choose **Off**, **Safe**, **Family**, or **Strict** in one click, or customize Adult blocking, Malware & phishing protection, Ads & trackers, and per-engine **SafeSearch & YouTube Restricted Mode** (Google, YouTube, Bing, DuckDuckGo, Pixabay, Yandex).
- **7 Categories + 100+ Searchable Apps:** Toggle broad categories (Social media, Games, Streaming & video, Shopping, Gambling apps, Chat & messaging, Dating) or search AdGuard Home’s catalog to block/allow individual apps like TikTok, Roblox, YouTube, Instagram, Discord, Steam, or Netflix.
- **Per-Person Profiles & Timed App Breaks:** Shares people and devices directly with **Device control** (`#/device-control`) without duplicate device lists. Assign custom rules per person plus daily/weekday **Timed app break** allow windows separate from full-internet bedtimes.
- **Custom Domains, Live Tester & Blocked Activity Feed:** Add global or per-person block/allow rules, test any domain live against active policies before saving, inspect filtered DNS activity logs per person/device, and click **Allow for person** or **Allow everywhere** right from the log.
- **Phase 2 Anti-Bypass & Curated Category Blocklists:** Enable transparent port-53 DNS intercept, block encrypted DoT/DoQ bypass (port 853), disable Firefox Auto-DoH and Apple iCloud Private Relay, optionally block major public DoH resolver IPs on port 443 (scoped to all inside networks or filtered profiles only), and toggle lightweight `[MilkFlint]` HaGeZi category blocklists (Adult/NSFW, Gambling, Malware/Phishing, Ads/Trackers, Encrypted DNS/Proxy Bypass) with 1-click refresh.

### Native Burrow VPN & Provider Sign-In
- **Complete Native VPN Configuration:** Configure routed networks, exit and entry locations, hop mode, MTU, DNS, IPv6 policy, kill switch, automatic routing, rotation, watchdog, handshake timeout, and retry count without visiting Burrow’s LuCI pages.
- **Browser-Side Proton SRP Sign-In & 2FA:** Added Proton SRP sign-in with two-factor verification on the native Burrow page—password proof generation runs in the browser so the plaintext password is not sent to MilkFlint’s router API.
- **Validated Router Control:** Extended the pinned Burrow feed via a maintained patch so reads, validation, writes, account management, and tunnel apply/disconnect go cleanly through Burrow’s `ubus` API.

### Native Network Diagnostics (`#/network-diagnostics`)
- **Ping & Traceroute:** Ping tests with parsed packet-loss and min/avg/max latency cards, plus traceroute with a parsed hop latency table.
- **DNS & Route Lookup:** Query structured DNS records (`A`, `AAAA`, `CNAME`, `MX`, `TXT`, `NS`) and trace kernel route selection (`ip route get`) across IPv4 and IPv6.
- **Live Health, Neighbours & Routes:** Inspect WAN, gateway, internet, and DNS health probes alongside a searchable IPv4/IPv6 neighbour table (enriched with DHCP/host names and NUD badges) and kernel IPv4/IPv6 routing tables.
- **Bounded Execution:** Backed by `milkflint.diagnostics` with strict host/IPv4/IPv6 validation, POSIX execution timeouts, and 12 KB capped output under **Network** in both router and access-point modes.

### Native Wi-Fi Health (`#/wifi-health`)
- **Client Link Quality:** Ranks connected clients weakest-first with plain-language link ratings, SNR, PHY TX/RX rates, and troubleshooting guidance.
- **Roaming, Steering & Mesh Status:** Surfaces 802.11r/k/v configuration, `wpad-mbedtls` readiness, `usteer` steering/neighbour status, `mesh11sd` peers, and radio health natively.
- **Plain-Language Event Feed:** Translates recent roaming attempts, BSS transition steering events, disconnects, and DFS/radar logs into readable explanations with category filters.

### Firewall & Port Forward Change Preview
- **Understand Impact Before Saving:** Live **Change preview** cards inside both `RuleSheet` and `ForwardSheet` explain what a rule allows, blocks, or exposes before changes hit `/etc/config/firewall`.
- **Exposure & Risk Highlights:** Flags internet exposure level (`High internet exposure`, `Scoped internet exposure`, or internal/block), affected ports, protocols, and source networks, and warns on risky setups (open-all rules, SSH/HTTP/HTTPS/SMB/RDP, wide port ranges, wildcard `*` zones), including a before/after edit diff.

### UPnP IPv6 Pinholes & Safe Defaults (`#/upnp`)
- Parses IPv6 PCP pinholes from `miniupnpd.leases6` alongside IPv4 mappings, formats `[addr]:port` with IPv6 host hints and family badges, and clears IPv4 + IPv6 together while keeping UPnP off and `secure_mode=1` on by default.

### Dynamic DNS, Navigation & LuCI Removal
- Includes native Dynamic DNS management, improved backup restore handling, and resolved LuCI CGI file ownership conflicts.
- Verified **zero** `/cgi-bin/luci` links remain in `milkflint/ui/src/` while keeping `/www/cgi-bin/luci` redirected to `/milkflint/` and preserving internal OpenWrt RPC libraries (`luci-base`, `luci-rpc`, `luci-ssl`, `luci-theme-footstrap`).
- Exposed **Wi-Fi roaming**, **Mesh**, **Wi-Fi health**, and **Network diagnostics** in access-point mode, resolved System menu order collisions, grouped **Network** cleanly, and updated page search keywords.

### Security & Hardware Maintenance (OpenWrt 25.12)
- Verified OpenWrt **v25.12.6** remains the latest tagged 25.12 service release (`feeds.conf.default` aligned with `v25.12.6` + pinned `burrow`).
- Backported upstream `openwrt-25.12` security fixes for **`uhttpd`** (`2026-11-05` / `93b05e0b`, `max_requests_per_source` and DoS hardening) and **`dnsmasq` 2.93** (`PKG_RELEASE:=4`, CVE/vulnerability patches `001`–`015`).
- Preserves 1.8 fixes (radar scan race, monotonic clock display, persistent AdGuard Home query logs, sidebar reboot, ntfy, WireGuard, SQM) and retains in-tree MilkFlint packages (`miniupnpd` `2.3.11`, `dnsproxy` `0.86.0`, `adguardhome` `0.107.80`, `banip` `1.9.1-5`) and `ca-certificates` (`20260816-3`), with MT76 driver and firmware pins untouched.

---

## Validation

- TypeScript (`tsc -b`), ESLint (`--max-warnings 0`), and Prettier (`format:check`): passed.
- Unit tests (`node ./tests/run-unit-tests.mjs` in WSL): **998/998 passed**.
- Browser tests (`vitest run` with Playwright Chromium): **15 files, 105/105 passed**.
- Live full-route Chromium crawl (`scripts/verify-all-pages.mjs`): **44/44 routes passed** with zero console/HTTP errors and zero horizontal overflow at both **1440×900** and **4K (3840×2160)** in **Monokai milk dark** (with responsive QHD/4K `rem` and `--mf-content-max` scaling in `styles.css`).
- Cross-checked all UI `ubus` and UCI calls against `rpcd.uc` and `acl.json` manifests (zero missing methods or permissions) and rebuilt `package/milkflint/milkflint-ui/htdocs/`.

## Upgrade

- **Sysupgrade:** `milkflint4-1.10-*-glinet_gl-be14000-squashfs-sysupgrade.bin`
- **Factory (fresh install):** `milkflint4-1.10-*-glinet_gl-be14000-squashfs-factory.bin`

Verify the published SHA-256 checksum for the selected image before upgrading.
