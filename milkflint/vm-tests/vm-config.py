#!/usr/bin/env python3
"""The build configuration of the test VM: milkflint/diffconfig for x86.

    vm-config.py make DIFFCONFIG            print the configuration
    vm-config.py check DIFFCONFIG .config   after make defconfig

The VM has every package of the router except those for its hardware. defconfig
drops a package without a word, so check fails for one that is missing and is
not in FLINT4_ONLY. Then the VM would no longer test what the router runs.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

# Hardware of the Flint 4 that a PC does not have.
FLINT4_ONLY = {
    "glinet-panel-ui",
    "kmod-backlight-pwm",
    "kmod-drm-panel-mipi-dbi",
    "kmod-hwmon-pwmfan",
    "kmod-i2c-gpio",
    "kmod-input-evdev",
    "kmod-input-touchscreen-hynitron-cst3530",
    "kmod-mt7996-233-firmware",
    "kmod-mt7996-firmware",
    "kmod-mt7996-firmware-common",
    "kmod-mt7996e",
    "kmod-phy-realtek",
    "kmod-sfp",
    "milkflint4-lcd-control",
    "mipi-dbi-glinet-gl-be14000",
    "mt7988-wo-firmware",
    "rtl8261c-firmware",
    "rtl826x-firmware",
    "udhcpsnoop",
}

# In the diffconfig of the releases up to 3.2.6, but it was never in their images:
# its Makefile looks for luci.mk in the wrong folder. The UI has a Burrow page of its own.
NOT_IN_ROUTER = {"luci-app-burrow"}

VM = """\
CONFIG_TARGET_x86=y
CONFIG_TARGET_x86_64=y
CONFIG_TARGET_x86_64_DEVICE_generic=y
# squashfs with an overlay, as on the router, and a disk image that sysupgrade can replace
CONFIG_TARGET_ROOTFS_SQUASHFS=y
# CONFIG_TARGET_ROOTFS_EXT4FS is not set
# CONFIG_TARGET_ROOTFS_TARGZ is not set
CONFIG_GRUB_IMAGES=y
# CONFIG_GRUB_EFI_IMAGES is not set
# CONFIG_ISO_IMAGES is not set
# CONFIG_QCOW2_IMAGES is not set
# CONFIG_VDI_IMAGES is not set
# CONFIG_VMDK_IMAGES is not set
# CONFIG_VHDX_IMAGES is not set
CONFIG_TARGET_IMAGES_GZIP=y
CONFIG_GRUB_TIMEOUT="0"
CONFIG_TARGET_KERNEL_PARTSIZE=32
CONFIG_TARGET_ROOTFS_PARTSIZE=768
# radios that exist only in the kernel, so that hostapd and the Wi-Fi pages have some
CONFIG_PACKAGE_kmod-mac80211-hwsim=y
# virtual cables to a client and to an internet provider that are inside the VM
CONFIG_PACKAGE_kmod-veth=y
"""

PACKAGE = re.compile(r"^CONFIG_PACKAGE_([^=\s]+)=y$", re.M)


def make(diffconfig: str) -> str:
    lines = []
    for line in diffconfig.splitlines():
        package = PACKAGE.match(line)
        if line.startswith("CONFIG_TARGET_") or line == "CONFIG_DISPLAY_SUPPORT=y":
            continue
        if package and package.group(1) in FLINT4_ONLY:
            continue
        lines.append(line)
    return VM + "\n".join(lines) + "\n"


def check(diffconfig: str, config: str) -> list[str]:
    have = set(PACKAGE.findall(config))
    problems = [
        f"{name} is in diffconfig but not in the VM. If it is hardware of the Flint 4, add it to FLINT4_ONLY."
        for name in PACKAGE.findall(diffconfig)
        if name not in have and name not in FLINT4_ONLY | NOT_IN_ROUTER
    ]
    if "CONFIG_TARGET_x86_64=y" not in config:
        problems.append("the VM configuration is not for x86_64")
    problems += [f"the VM needs {name}" for name in ("kmod-mac80211-hwsim", "kmod-veth") if name not in have]
    return problems


def main() -> int:
    if len(sys.argv) == 3 and sys.argv[1] == "make":
        print(make(Path(sys.argv[2]).read_text()), end="")
        return 0
    if len(sys.argv) == 4 and sys.argv[1] == "check":
        problems = check(Path(sys.argv[2]).read_text(), Path(sys.argv[3]).read_text())
        for problem in problems:
            print(f"::error::{problem}")
        return 1 if problems else 0
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main())
