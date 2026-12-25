# Decisions

One row per decision, grouped by phase. Code and briefs point here instead of repeating the reasoning.

## Phase "MLO" (1.13): Multi-Link Operation in the UI

| No. | Question | Decision |
| --- | --- | --- |
| M1 | How does MLO appear in the UI? | As a separate MLO network (its own name and password) on **Networks & radios**, beside each band's own network. The per-band networks stay unchanged for devices without Wi-Fi 7. |
| M2 | Can the per-band networks still be turned off? | Yes. A band's own network can be off while the MLO network keeps that band's radio on: turning a band's network off then disables only its wifi-iface, not the radio. |
| M3 | Which bands does it link? | Selectable per band, at least two; a new MLO network starts with 5 + 6 GHz where present. |
| M4 | Security | WPA3 (SAE) only, with management frame protection. MLO requires it; no WPA2 or open option is offered. |
| M5 | Where is it stored? | One wifi-iface `milkflint_mlo` with `mlo '1'`, `device` as a list of radios, `mode 'ap'`, `network 'lan'`. An MLO wifi-iface set up by hand is shown and edited in place. Turning MLO off sets `disabled '1'` and keeps the section (name and password are kept). |
| M6 | Other pages | Every page that reads wifi-ifaces handles `device` as a list and an MLO iface without breaking it or rewriting it. Guest Wi-Fi, roaming (802.11r/k/v, usteer) and mesh leave the MLO network untouched. |
| M7 | Delivery | UI, tests, `docs/RELEASE-1.13.md` and `CONFIG_VERSION_NUMBER` 1.13 on `main`. No tag, so no firmware build. |
| M8 | Radios Multi-Link stops needing | When MLO is turned off or a band is unpicked and that band's own network is off, saving turns its radio off too (`disabled '1'`), so guest networks on it stop as the UI says. |
| M9 | Hand-made MLO setups | An untouched MLO network never blocks a save. Its security is kept; only WPA2-only (`psk*`) becomes `sae`, and only when a new password or turning it on needs it. `owe`, enterprise and `none` are never rewritten. The card states the security it really has. |
| M10 | Devices when every band's own network is off | The card warns that devices without WPA3 can't join, and that older devices join the Multi-Link network on one band only. |

## Phase "Cloudflare Tunnel" (after 3.2.5)

| No. | Question | Decision |
| --- | --- | --- |
| C1 | Is `cloudflared` in the image? | No. The page installs it. Version 2026.12.2 for `aarch64_cortex-a53` is a 26.0 MB binary, a 9.2 MB download, and 7.1 MB in a squashfs like the image's (xz, 256 KB blocks). The 3.2.3 sysupgrade image is 68.3 MB, so every router would get an image about 10% larger for a program that is off by default. It needs only `ca-bundle` and no kernel module, so the public package works on this kernel, unlike Tailscale's `kmod-tun`. |
| C2 | What does an upgrade do? | It removes the program, as it does every installed package. The token and the on/off choice are kept. The page then asks for the install again, and the tunnel starts when that is done. Until then a router that is reached only through the tunnel cannot be reached, and the page says so before the first install. |
| C3 | Which init script runs it? | MilkFlint's own, `milkflint-cloudflared`. The package's script puts the token on the command line and in `/etc/config/cloudflared`. Ours passes `--token-file`. The package's script stays at `enabled 0`. |
| C4 | Where is the token? | `/etc/milkflint/cloudflared.token`, 0600 in a 0700 folder, listed in `keep.d/milkflint`. A `conffiles` entry would not keep it: `sysupgrade` reads `*.conffiles_static`, which has only files that were in the package when it was built. |
| C5 | Which tunnels? | Those managed in the Cloudflare dashboard, by token. Tunnels described in a local `config.yml` are not supported, and that file is not read. |
