# MilkFlint4 1.7.1 — theme scheme migration

Bugfix for **1.7**: browsers that had chosen **Follow system** before 1.7
(stored as a missing localStorage key) were forced to **dark** after upgrade.

Flash this if you are on **1.7**. Keep settings is fine.

---

## Fix

Pre-1.7 removed `milkflint.theme` to mean “follow the OS.” 1.7 treats a
missing key as the new **dark** default for first-time browsers. **1.7.1**
migrates once: if any other `milkflint.*` preference is already present,
null is restored as **system**; a truly empty browser still defaults to
**dark**.

---

## Upgrade

- Sysupgrade: `milkflint4-1.7.1-*-glinet_gl-be14000-squashfs-sysupgrade.bin`
- Factory (fresh): `…-squashfs-factory.bin`

Compare the UI SHA-256 with this release page before confirming.
