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
