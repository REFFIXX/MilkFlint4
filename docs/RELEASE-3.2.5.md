# MilkFlint4 3.2.5

OpenWrt `main` · kernel **6.18** · GL.iNet GL-BE14000 (Flint 4) only · **Monokai milk** theme.

## Highlights

- Carries forward the **3.2.4 VLAN DNS fixes**: per-VLAN DHCP DNS servers, including a DNS server on another subnet when routing and firewall rules permit it.
- Keeps the bundled **AdGuard Home v1.0.3** server and redesigned web interface.
- Builds that AdGuard Home web interface from `client_v2/`, which is the frontend tree the 1.0.3 source tarball actually ships.
- Updates `odhcpd` (neighbour discovery relay fixes) and `ubox` (`logread` no longer hangs when the log service or a remote log server does not answer).
- Keeps the Wi-Fi driver and core network packages of 3.2.3: `mt76`, `hostapd`, `netifd`, `uci`, and `firewall4`, with the three MilkFlint mt76 fixes.
- Updates Burrow VPN to upstream **v0.4.1** while retaining MilkFlint's native settings RPC, Proton error details, IVPN integration, and provider package wiring.
- **USB sharing**
  - A partitioned disk can be shared. Turning sharing on starts Samba, and a share can be added.
  - Format checks the size and serial number of the disk the page showed, and refuses if that disk is no longer the one connected.
  - A failed format says the disk is not formatted, instead of a save error.
  - A new share starts with no name and no folder. An old share of `/mnt/` stays in the list and can be changed or deleted.
  - DLNA publishes only shares that allow guests, or the folder chosen for TVs. A read-only share stays read-only for the accounts chosen on it. No share can cover all of `/mnt/`.
  - The USB sharing page does not start NFS. NFS stays in the image, and a setup made over SSH is left alone.
  - Turning sharing on no longer waits for the wsdd2 start script.
- **Pre-release audit and reliability fixes**
  - USB format refuses mount, share, account, sharing, and DLNA changes while a format is running. The page locks those controls, shows that a format is running, and unlocks them when it finishes.
  - The format script rechecks the disk size and serial number after unmount and again before `mkfs`, so a swapped disk is not erased.
  - If the format script stops before it finishes, the format status is marked as an error instead of staying `running`.
  - Creating a share account writes `/etc/passwd` and `/etc/group` through a temporary file, keeps those files readable (`0644`), and gives the new user a free id from 1000. The previous rewrite could leave the files unreadable to ubusd, and the next free id could be 65535.
  - The USB folder list ignores a late reply for a disk the page is no longer showing.
  - Content filtering clears the previous “applied” message when the policy is edited again.
  - `/etc/milkflint` is created with mode `0700` by notifications, device control, network quality, and data statistics.
  - A release tag must match `CONFIG_VERSION_NUMBER` in `milkflint/diffconfig` before the firmware publish step runs.
  - dnsproxy builds with the pinned Go 1.27 toolchain, the same host compiler AdGuard Home uses.
- **Firmware build**
  - Caches downloads and compiler output between firmware builds, and keeps `CONFIG_DEVEL`, `CONFIG_AUTOREMOVE`, and `CONFIG_CCACHE` through `make defconfig`.
  - Installs the feed host tools AdGuard Home and the Go toolchain need, including `node` and `golang-bootstrap`.
  - Leaves the unused video feed out, so its Qt Kconfig cycle does not break `defconfig`.
- Keeps the GL-BE14000 board configuration, kernel 6.18, firewall/UI integration, and config-preserving upgrade path.

## Upgrade notes

- **Keep settings: ON** when upgrading from **2.0.0** through **3.2.4**.
- **Keep settings: OFF** (`sysupgrade -n`) when coming from GL.iNet stock, official OpenWrt, or MilkFlint4 `1.x`.

## On-router checks

- A wired device and a phone both show online.
- The WAN link is up.
- Settings from the previous version are still there.
- Confirm all three Wi-Fi bands start and a client can associate on each band.
- Set a per-VLAN DNS server and confirm a client receives it in its DHCP lease; test a server on another subnet when routing and firewall rules allow it.
- Confirm AdGuard Home reports v1.0.3 and opens its redesigned interface.
- Confirm Burrow accounts and instances are present, and that a tunnel can connect and disconnect.
- Open **USB sharing** and confirm a plugged-in disk shows its filesystem, and that Format asks for the disk name and refuses a disk whose size or serial number changed.
- Turn USB sharing on, add a share on a mounted disk, and confirm a LAN client can open it.
