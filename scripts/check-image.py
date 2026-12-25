#!/usr/bin/env python3
"""Every package that we ask for has to be in the firmware.

    check-image.py config DIFFCONFIG TREE           after make defconfig
    check-image.py image DIFFCONFIG TREE ROOTFS     after the build
    check-image.py --self-test

make defconfig drops a package that it does not know, or that misses something,
and says nothing. luci-app-burrow was missing that way from 3.2.3 to 3.2.6.
config finds that before the long build. image reads the package list of the
finished root file system, and it also wants what the device profile adds.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

ASKED = re.compile(r"^CONFIG_PACKAGE_([^=\s]+)=y$", re.M)


def dropped(diffconfig: str, config: str) -> list[str]:
    """Asked for in diffconfig (packages and their options), and not in .config."""
    return sorted(set(ASKED.findall(diffconfig)) - set(ASKED.findall(config)))


def missing(diffconfig: str, config: str, packageinfo: str, installed: str) -> list[str]:
    """Packages that .config or diffconfig has, and the image does not."""
    known: dict[str, set[str]] = {}
    for record in re.split(r"^(?=Package: )", packageinfo, flags=re.M):
        name = re.match(r"Package: (\S+)", record)
        # a boot loader has a file of its own, and is not in the root file system
        if name and "\nCategory: Boot Loaders\n" not in record:
            abi = re.search(r"^ABI-Version: (\S+)$", record, re.M)
            # libgmp is installed as libgmp10, and libbz2 as libbz2-1.0
            known.setdefault(name[1], set()).update({name[1]} | ({name[1] + abi[1], f"{name[1]}-{abi[1]}"} if abi else set()))
    # an option of a package (dnsmasq_full_nftset) has the same form, but no package has its name
    wanted = (set(ASKED.findall(config)) & set(known)) | (set(ASKED.findall(diffconfig)) - set(ASKED.findall(config)))
    have = set(re.findall(r"^P:(\S+)$", installed, re.M))
    return sorted(name for name in wanted if not have & known.get(name, {name}))


def self_test() -> int:
    info = "Package: a\nPackage: b\nPackage: kmod-x\n"
    ask = "CONFIG_PACKAGE_a=y\nCONFIG_PACKAGE_a_option=y\n# CONFIG_PACKAGE_b is not set\n"
    full = ask + "CONFIG_PACKAGE_kmod-x=y\n"
    cases = {
        "dropped": dropped(ask, "CONFIG_PACKAGE_a=m\nCONFIG_PACKAGE_a_option=y\n") == ["a"],
        "kept": not dropped(ask, full),
        "not in the image": missing(ask, full, info, "P:a\nV:1\n") == ["kmod-x"],
        "in the image": not missing(ask, full, info, "P:a\nV:1\n\nP:kmod-x\nV:1\n"),
        "unknown package": missing("CONFIG_PACKAGE_gone=y\n", full, info, "P:a\nP:kmod-x\n") == ["gone"],
        "library": not missing("", "CONFIG_PACKAGE_libz=y\nCONFIG_PACKAGE_uboot=y\n", "Package: libz\nABI-Version: 1\nCategory: Libraries\n\nPackage: uboot\nCategory: Boot Loaders\n", "P:libz1\n"),
        "empty image": len(missing(ask, full, info, "")) == 2,
    }
    bad = [name for name, ok in cases.items() if not ok]
    print(f"check-image: self-test {'missed ' + ', '.join(bad) if bad else 'ok'}")
    return 1 if bad else 0


def main() -> int:
    args = sys.argv[1:]
    if args == ["--self-test"]:
        return self_test()
    if not (args[:1] == ["config"] and len(args) == 3 or args[:1] == ["image"] and len(args) == 4):
        print(__doc__)
        return 2
    diffconfig, tree = Path(args[1]).read_text(), Path(args[2])
    config = (tree / ".config").read_text()
    if args[0] == "config":
        names, where = dropped(diffconfig, config), "in .config after make defconfig"
    else:
        installed = (Path(args[3]) / "lib/apk/db/installed").read_text(errors="replace")
        packageinfo = (tree / "tmp/.packageinfo").read_text(errors="replace")
        names, where = missing(diffconfig, config, packageinfo, installed), "in the image"
    for name in names:
        print(f"::error::{name} is in milkflint/diffconfig or the device profile, but not {where}")
    if not names:
        print(f"check-image: every package is {where}")
    return 1 if names else 0


if __name__ == "__main__":
    sys.exit(main())
