#!/usr/bin/env python3
"""Check (or bump) MilkFlint4 version alignment across diffconfig, release notes, and README.

Usage:
  python3 scripts/release-prep.py --check
  python3 scripts/release-prep.py --self-test
  python3 scripts/release-prep.py --bump 3.0.1
"""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIFFCONFIG = ROOT / "milkflint" / "diffconfig"
README = ROOT / "README.md"
DOCS = ROOT / "docs"

REQUIRED_ROUTER_CHECKS = [
    "A wired device and a phone both show online.",
    "The WAN link is up.",
    "Settings from the previous version are still there.",
]


def read_version(text: str) -> str | None:
    m = re.search(r'^CONFIG_VERSION_NUMBER="([^"]+)"', text, re.M)
    return m.group(1) if m else None


def check_repo(root: Path = ROOT) -> list[str]:
    errors: list[str] = []
    diff = (root / "milkflint" / "diffconfig").read_text()
    ver = read_version(diff)
    if not ver:
        errors.append("milkflint/diffconfig has no CONFIG_VERSION_NUMBER")
        return errors
    if not re.match(r"^\d+\.\d+\.\d+$", ver):
        errors.append(f"CONFIG_VERSION_NUMBER={ver!r} is not semver X.Y.Z")

    notes = root / "docs" / f"RELEASE-{ver}.md"
    if not notes.is_file():
        errors.append(f"Missing release notes: docs/RELEASE-{ver}.md")
    else:
        body = notes.read_text()
        for line in REQUIRED_ROUTER_CHECKS:
            if line not in body:
                errors.append(f"docs/RELEASE-{ver}.md missing required check: {line}")

    readme = (root / "README.md").read_text()
    if f"MilkFlint4 {ver}" not in readme:
        errors.append(f"README.md does not mention 'MilkFlint4 {ver}'")
    if f"RELEASE-{ver}.md" not in readme:
        errors.append(f"README.md does not link to RELEASE-{ver}.md")
    return errors


def self_test() -> int:
    assert read_version('CONFIG_VERSION_NUMBER="3.0.0"\n') == "3.0.0"
    assert read_version("# empty\n") is None
    print("release-prep: self-test ok")
    return 0


def bump_version(new_ver: str) -> int:
    if not re.match(r"^\d+\.\d+\.\d+$", new_ver):
        print(f"error: invalid semver {new_ver!r}", file=sys.stderr)
        return 1
    diff_text = DIFFCONFIG.read_text()
    old_ver = read_version(diff_text)
    if not old_ver:
        print("error: no CONFIG_VERSION_NUMBER found", file=sys.stderr)
        return 1
    DIFFCONFIG.write_text(
        re.sub(
            r'^CONFIG_VERSION_NUMBER="[^"]+"',
            f'CONFIG_VERSION_NUMBER="{new_ver}"',
            diff_text,
            flags=re.M,
        )
    )
    notes = DOCS / f"RELEASE-{new_ver}.md"
    if not notes.exists():
        notes.write_text(
            f"# MilkFlint4 {new_ver}\n\n"
            "- TODO: summarize changes\n\n"
            f"Coming from 2.0.0 through {old_ver}, keep your settings.\n\n"
            "## On the router\n\n"
            "- A wired device and a phone both show online.\n"
            "- The WAN link is up.\n"
            "- Settings from the previous version are still there.\n"
        )
    print(f"Bumped {old_ver} -> {new_ver}. Update docs/RELEASE-{new_ver}.md and README.md, then run --check.")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser()
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--check", action="store_true")
    group.add_argument("--self-test", action="store_true")
    group.add_argument("--bump", metavar="X.Y.Z")
    args = parser.parse_args()

    if args.self_test:
        return self_test()
    if args.bump:
        return bump_version(args.bump)
    errs = check_repo()
    if errs:
        print(f"release-prep: {len(errs)} problem(s)")
        for e in errs:
            print(f"  {e}")
        return 1
    print("release-prep: ok")
    return 0


if __name__ == "__main__":
    sys.exit(main())
