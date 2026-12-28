"""Run the release suites locally on disposable copies of cached lab disks."""
from __future__ import annotations

import argparse
import os
from pathlib import Path
import re
import signal
import subprocess
import sys
import threading
import tempfile

import images
from lab import acceleration, ports
from run import Broken, Router, fresh, upgrade


def disks(suite: str, old: str | None) -> tuple[Path, Path]:
    new = images.selected()
    if suite == "fresh":
        return new, new
    pair = new.with_suffix("").with_suffix(".previous")
    if old is None:
        if not pair.exists():
            raise ValueError("No paired release image. Use image pull --run ID or supply --old SHA")
        old = pair.read_text().strip()
    previous = images.resolve(old)
    if previous == new:
        raise ValueError("The old and new disks must be different")
    return previous, new


class LocalRouter(Router):
    def start(self) -> None:
        super().start(accel=acceleration())

    def wait(self, not_boot: str = "", seconds: int = 240) -> str:
        return super().wait(not_boot, max(seconds, 360))

    def say(self, text: str) -> None:
        # Retain phase counters and the failing feature. Arbitrary guest
        # command output can contain credentials, UCI values or session IDs.
        for line in text.splitlines():
            if line.startswith("not ok - "):
                match = re.match(r"not ok - ((?:page )?[\w-]+):", line)
                line = "not ok - " + (match[1] if match else "check failed")
            elif not line.startswith("--- ") and not re.fullmatch(r"\d+ ok, \d+ not ok \(\d+ s\)", line):
                continue
            super().say(line)
            with (self.out / "phases.log").open("a") as log:
                print(line, file=log)


def execute(suite: str, old: str | None, out: Path) -> int:
    initial, new = disks(suite, old)
    out.mkdir(mode=0o700, parents=True, exist_ok=True)
    # Only the test summary leaves the scratch directory. In particular,
    # never retain the SSH key, guest disks, screenshots or raw system logs.
    with tempfile.TemporaryDirectory(prefix="milkflint-") as temp:
        scratch = Path(temp)
        router = LocalRouter(suite, initial, scratch, ports())
        router.say(f"--- {suite} ({acceleration()})")
        router.say(f"--- boot {initial.name}")
        if suite == "upgrade":
            router.say(f"--- upgrade to {new.name}")
        try:
            (fresh if suite == "fresh" else upgrade)(router, new, pages=True)
            router.say(f"--- finished with {len(router.failures)} failures")
            return int(bool(router.failures))
        finally:
            router.cut_power()
            (out / f"{suite}.log").write_text((scratch / "phases.log").read_text())


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("suite", choices=("fresh", "upgrade"))
    parser.add_argument("--old", help="override the paired previous disk with this cached digest or prefix")
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    if args.old and args.suite != "upgrade":
        parser.error("--old is only for upgrade")
    os.umask(0o077)
    signal.signal(signal.SIGTERM, signal.default_int_handler)
    try:
        return execute(args.suite, args.old, args.out)
    except KeyboardInterrupt:
        # Router.run installs a 15-minute SSH timeout. An interrupt at
        # stdout iteration would otherwise leave its timer thread alive.
        for thread in threading.enumerate():
            if isinstance(thread, threading.Timer):
                thread.cancel()
        return 130
    except subprocess.SubprocessError as error:
        print(f"{args.suite}: {type(error).__name__}", file=sys.stderr)
        return 1
    except (OSError, ValueError, Broken) as error:
        print(f"{args.suite}: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
