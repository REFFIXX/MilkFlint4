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

- **AdGuard Home** remains **0.107.80**, off until you enable it, with its work directory on the internal eMMC at `/srv/adguardhome` (kept across sysupgrade). AdGuard Home 1.0.2 is out, but this package builds the web UI from the 0.107 `client/` tree; jumping versions would change that build. `dnsmasq-full` with nftset is the DNS server on port 53 while AdGuard is off, and the existing handover moves dnsmasq to 5353 when AdGuard is on.
- **UPnP** stays off. On a fresh config it is secure mode, IGDv1 off, NAT-PMP and UPnP enabled in the config for when you turn the service on, LAN inside, WAN outside, and a permission rule for ports 1024–65535.
- **banIP** and **content filtering** stay off until you turn them on. banIP and `ca-bundle` are in the image.
- **Burrow** stays on the tested pin `9b8b1bc` (v0.3.0 plus MilkFlint’s native settings patch). A later 0.3.1 commit was not swapped in, because the feed patch is against this pin.
- **Monokai milk** is still the first-boot theme.

## First boot

These stay **off** until you enable them: AdGuard Home, UPnP, content filtering, Smart Queue, banIP, USB sharing, ACCESS Luci. The web UI is served by uhttpd on the LAN. `dnsmasq-full` owns port 53 and DHCP.

This release was not verified on a physical Flint 4 in the environment that tagged it. The UI test gate is `cd milkflint/ui && pnpm check`. The firmware image is built by GitHub Actions when this tag is pushed.
