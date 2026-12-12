# MilkFlint4 2.1.0

MilkFlint4 2.1.0 is a stability and features update for the **GL.iNet GL-BE14000 (Flint 4)** on the same OpenWrt `main` / kernel **6.18** base as 2.0.0.

> [!IMPORTANT]
> Flashing **from 1.x or stock GL.iNet**: uncheck **Keep settings** (`sysupgrade -n`).
> Flashing **from 2.0.0**: you can keep settings. Optional features that were already off stay off.

## Critical stability and Wi-Fi

- **`ap-mld*` kernel panic.** The Wi-Fi log no longer runs `ethtool -S` on an MLD interface. `wifi_mu` is off on a fresh install, and a log-settings reload restarts `milkflint-logs` so `mu=0` / `mu=1` actually takes effect. mac80211 also skips ethtool station stats on `ap-mld*` and returns from `sta_set_sinfo()` when the station pointer is missing, so a manual `ethtool -S ap-mld0` over SSH should not oops.
- **US 6 GHz access points.** The US rule for 5925–7125 MHz no longer sets `NO-IR`, so a 6 GHz AP (including 320 MHz) can start at the existing 12 dBm LPI limit. `NO-OUTDOOR` stays. The Wi-Fi pages still read channels from the running radio; they do not hardcode a US block list.
- **5/6 GHz beamforming.** Saving downlink MU-MIMO writes `he_su_beamformer`, `he_mu_beamformer`, `eht_su_beamformer`, and `eht_mu_beamformer` into the radio config. hostapd then emits the EHT lines (upstream still omits them). OFDMA stays on the mt76 debugfs knobs. There is no `he_dl_ofdma` key: hostapd would refuse to start the AP.

## New in the menu

- **ACCESS Luci**, directly under Firewall. Off until you turn it on. On, it serves LuCI at `/cgi-bin/luci/` for third-party apps (Adblock Lean Plus, QoS-Ex, Darkmoon). Core router and Wi-Fi settings stay in MilkFlint4. Off restores the redirect.
- **Smart Queue (SQM / CAKE).** `sqm-scripts`, cake, and `kmod-ifb` are in the image. First boot creates a `wan` queue that is **disabled**, with cake, `piece_of_cake.qos`, ethernet, overhead 44. Turning it on starts `/etc/init.d/sqm` and turns **hardware** flow offload off, because the Ethernet chip would bypass CAKE. Turning the last queue off puts that offload back only if Smart Queue turned it off.
- **USB sharing.** Both USB ports can show a removable disk, mount it under `/mnt/`, and add a Samba share (read-only or read/write, guest or account). NFS exports the same folders. **Off** on first boot: Samba and NFS are not started.
- **Performance tuning.** Software and hardware flow offload, OpenWrt packet steering (`0` / `1` / `2`), and the CPU governor. The governor you pick is saved and put back on boot. Wireless Ethernet Dispatch is not on this page. Hardware offload cannot be turned on while Smart Queue is on.

## What stayed

- **AdGuard Home v1.0.2**, off until you enable it. This includes the [GHSA-8xv2-p3c9-j63f](https://github.com/AdguardTeam/golibs/security/advisories/GHSA-8xv2-p3c9-j63f) panic fix and the 1.0 web interface, built from `client/` (not the prebuilt frontend tarball). The YAML lives at `/srv/adguardhome/AdGuardHome.yaml` next to the work directory, which is kept across sysupgrade. A file still at `/etc/adguardhome/AdGuardHome.yaml` is copied once. The service is started with `-w /srv/adguardhome -c /srv/adguardhome/AdGuardHome.yaml`. It does not pass the flags 1.0 removed (`--host` / `-h`, `--port` / `-p`, `--no-mem-optimization`, `--no-etc-hosts`). The web UI binds the LAN address on port 3000 from that YAML. DNS stays on **3053** inside AdGuard Home; devices still use port 53, and the existing nft redirect sends those lookups to 3053 while AdGuard is answering. `dnsmasq-full` keeps port 53. Schema version of a new file is 35. Content filtering reads the 1.0 check-host `rules` array (`filter_list_id` and `text`) instead of the removed `filter_id` / `rule` fields. The removed `/control/querylog_info`, `stats_info`, `querylog_config`, `stats_config`, `blocked_services/list` and `blocked_services/set` calls are not used.
- **UPnP** stays off. On a fresh config it is secure mode, IGDv1 off, NAT-PMP and UPnP enabled in the config for when you turn the service on, LAN inside, WAN outside, and a permission rule for ports 1024–65535.
- **banIP** and **content filtering** stay off until you turn them on. banIP and `ca-bundle` are in the image.
- **Burrow VPN v0.3.1** (feed pin `47ad4a0`, tag `v0.3.1`). There is no upstream tag `v3.1`, `3.1` or `3.1.0`; `v0.3.1` is the latest release. MilkFlint’s native settings patch still applies. The Burrow page still talks to Burrow’s ubus API (`instances`, `instance_settings`, `login`, and the rest) and stays on the Monokai milk theme.
- **Monokai milk** is still the first-boot theme.

## First boot

These stay **off** until you enable them: AdGuard Home, UPnP, content filtering, Smart Queue, banIP, USB sharing, ACCESS Luci. The web UI is served by uhttpd on the LAN. `dnsmasq-full` owns port 53 and DHCP.

