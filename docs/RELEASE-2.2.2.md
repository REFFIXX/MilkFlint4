# MilkFlint4 2.2.2

MilkFlint4 2.2.2 makes the Wi-Fi address check actually run, keeps each band on its own address, and ships the kernel modules `apk` cannot fetch later. Keep settings from 2.0.0 through 2.2.1.

## Wi-Fi

- **A bad address is skipped.** 2.2.1 saved the right rule and then never applied it. Wi-Fi start looked at the network before it knew which radio it was, so a custom address, or a new address at each start, was still beaconed. Devices could not join that band, Guest and IoT included. Start now knows the radio first. An address that radio cannot answer is skipped, the radio keeps an address it can answer, and the log names the address that was skipped. A saved address that does not fit stays in the config.
- **Each band uses its own address.** The Flint 4 radios share one phy and each band has its own factory address. An address from another band was treated as valid. It is skipped now, the same way a random address is.

## Settings

- **Guest and IoT keep edits made while they are off.** The name, password, isolation, address, speed limit, and hardware address are saved, and the access points stay off.
- **A new address at each start is no longer offered.** This radio cannot answer one, so that switch did not change the address devices join. A saved one is cleared the next time that network is saved.
- **Beamforming and MU-MIMO cover Wi-Fi 7.** Those switches now set the Wi-Fi 7 flags as well as the older ones.
- **The panel list can be a solid card.** Clear List background opacity and save. A number from 0 to 100 is how much the background shows through; 100 is half opaque.

## Packages

- **sing-box can be installed.** `apk add sing-box` failed because `kmod-inet-diag` was not in the image. A kernel module has to come from this firmware. The image now includes `kmod-inet-diag` and `kmod-netlink-diag` (the module `ss` needs). sing-box itself is still installed with `apk`, not built into the image.
- **Bridge accelerator modules.** The GL-BE14000 profile already starts `bridger`. Its scheduler modules (`kmod-sched-flower`, `kmod-sched-bpf`, `kmod-sched-act-vlan`) and GRE over IPv6 (`kmod-gre6`) are now selected in this image’s own config.

## On the router

- A wired device and a phone both show online.
- The WAN link is up.
- Settings from the previous version are still there.
