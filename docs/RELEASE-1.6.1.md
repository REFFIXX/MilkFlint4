# MilkFlint4 1.6.1 — Nearby networks scan fix

Bugfix for **1.6**: **Scan every band** on Nearby networks failed on
GL-BE14000 with `Object busy` (often only on 6 GHz), leaving 2.4 / 5 GHz
**Not scanned**.

Flash this if you are on **1.6**. Keep settings is fine.

---

## Fix

On MT7996 multi-radio, the three bands share one phy and use separate AP
interfaces (`wlan0`, `wlan0.1`, `wlan0.2`). The scanner was keyed by **phy
name**, so “Scan every band” triggered the same phy three times in parallel.
mac80211 rejected the extras with **Object busy**, and the first AP on that
wiphy (often 6 GHz) was the only band that listened.

**1.6.1** scans by **access-point ifname**, one band after another, with busy
retries. All three bands complete a full listen.

---

## Upgrade

- Sysupgrade: `milkflint4-1.6.1-*-glinet_gl-be14000-squashfs-sysupgrade.bin`
- Factory (fresh): `…-squashfs-factory.bin`

Compare the UI SHA-256 with this release page before confirming.
