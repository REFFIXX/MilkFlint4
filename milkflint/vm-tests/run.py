#!/usr/bin/env python3
"""Tests a firmware in virtual machines. Needs QEMU with KVM, ssh, and Node.

    run.py IMAGES [--out FOLDER] [--only upgrade|fresh] [--no-pages]

IMAGES has old.img.gz (the last release) and new.img.gz, from build-images.sh.
Two routers run at the same time:

  upgrade  the last release with every feature on, then an upgrade to the new
           firmware with Keep settings: is everything still on, and does every
           page open without an error?
  fresh    a clean flash: are only the basics on? Then every feature on, a
           power cut, and a settings snapshot that is put back.

vm/ has the part that runs on the router: vm/features/ is one file for each
feature, with what turns it on and what has to work afterwards.
"""

from __future__ import annotations

import argparse
import gzip
import os
import shutil
import subprocess
import sys
import tarfile
import threading
import time
import traceback
from io import BytesIO
from pathlib import Path

HERE = Path(__file__).resolve().parent
TOP = HERE.parents[1]
QEMU = os.environ.get("QEMU", "qemu-system-x86_64")
PASSWORD = "vm-test-password"
say_lock = threading.Lock()


class Broken(Exception):
    """The router itself does not answer, so the rest cannot be tested."""


class Router:
    def __init__(self, name: str, image: Path | None, out: Path, port: int) -> None:
        self.name, self.out, self.ssh_port, self.web_port = name, out, port, port + 1
        self.failures: list[str] = []
        self.process: subprocess.Popen[bytes] | None = None
        self.disk = out / f"{name}.img"
        self.usb = out / f"{name}-usb.img"
        self.key = out / f"{name}-key"
        if image is None:  # reconnect to a lab disk
            return
        # the image has padding after the compressed part, which gzip reports
        with gzip.open(image) as source, self.disk.open("wb") as target:
            try:
                shutil.copyfileobj(source, target, 1 << 20)
            except gzip.BadGzipFile:
                pass
        with self.usb.open("wb") as file:
            file.truncate(300 << 20)
        subprocess.run(["ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-C", "vm-test-runner", "-f", str(self.key)], check=True)

    def say(self, text: str) -> None:
        with say_lock:
            for line in text.splitlines():
                print(f"[{self.name}] {line}", flush=True)

    def start(self, *, accel: str = "kvm", detached: bool = False) -> None:
        # restrict: the VM reaches nothing outside, so a list or a server on the internet cannot fail the test
        lan = f"user,id=lan,net=192.168.1.0/24,host=192.168.1.2,restrict=on,hostfwd=tcp:127.0.0.1:{self.ssh_port}-192.168.1.1:22,hostfwd=tcp:127.0.0.1:{self.web_port}-192.168.1.1:80"
        serial = self.out / f"{self.name}-serial.log"
        command = [
            QEMU, "-accel", accel, "-cpu", "host" if accel == "kvm" else "max", "-smp", "2", "-m", "1536", "-display", "none", "-monitor", "none",
            "-serial", f"file:{serial}",
            "-drive", f"file={self.disk},format=raw,if=virtio",
            "-device", "qemu-xhci,id=xhci",
            "-drive", f"if=none,id=usb,file={self.usb},format=raw",
            "-device", "usb-storage,bus=xhci.0,drive=usb,serial=VM0001",
            "-netdev", lan, "-device", "virtio-net-pci,netdev=lan,romfile=",
            "-netdev", "user,id=wan,restrict=on", "-device", "virtio-net-pci,netdev=wan,romfile=",
        ]  # fmt: skip
        if serial.exists():
            with (self.out / f"{self.name}-serial-all.log").open("ab") as old:
                old.write(serial.read_bytes())
        self.process = subprocess.Popen(command, start_new_session=detached, stdin=subprocess.DEVNULL, stdout=(self.out / f"{self.name}-qemu.log").open("ab"), stderr=subprocess.STDOUT)

    def cut_power(self) -> None:
        if self.process:
            self.process.kill()
            self.process.wait()

    def ssh_command(self, command: str) -> list[str]:
        return [
            "ssh", "-q", "-p", str(self.ssh_port), "-i", str(self.key), "-o", "StrictHostKeyChecking=no",
            "-o", "UserKnownHostsFile=/dev/null", "-o", "ConnectTimeout=5", "-o", "ServerAliveInterval=10",
            "-o", "BatchMode=yes", "root@127.0.0.1", command,
        ]  # fmt: skip

    def ssh(self, command: str, data: bytes | None = None, timeout: int = 60) -> subprocess.CompletedProcess[bytes]:
        return subprocess.run(
            self.ssh_command(command),
            input=data, stdin=subprocess.DEVNULL if data is None else None, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=timeout,
        )  # fmt: skip

    def text(self, command: str) -> str:
        try:
            return self.ssh(command, timeout=15).stdout.decode(errors="replace").strip()
        except subprocess.TimeoutExpired:
            return ""

    def wait(self, not_boot: str = "", seconds: int = 240) -> str:
        """Until this start of the router is complete. Returns the id of the start."""
        until = time.monotonic() + seconds
        ready = "cat /proc/sys/kernel/random/boot_id; [ $(ubus list | grep -cxE 'milkflint.(dns|usb)') = 2 ] && [ -z \"$(ls /etc/uci-defaults)\" ] && [ -e /etc/rc.d/S95done ] && ! pgrep -f '^/bin/sh /etc/rc.common /etc/rc.d/S' >/dev/null && echo READY"
        while time.monotonic() < until:
            if self.process and self.process.poll() is not None:
                raise Broken(f"QEMU stopped: {(self.out / f'{self.name}-qemu.log').read_text()[-500:]}")
            answer = self.text(ready).splitlines()
            if answer and answer[-1] == "READY" and answer[0] != not_boot:
                self.push()
                return answer[0]
            time.sleep(2)
        raise Broken(f"the router did not start within {seconds} seconds: {answer}")

    def push(self) -> None:
        """The tests are in /tmp, which is empty after each start."""
        packed = BytesIO()
        with tarfile.open(fileobj=packed, mode="w:gz") as tar:
            tar.add(HERE / "vm", "vm")
            tar.add(TOP / "milkflint" / "boot-policy.txt", "vm/boot-policy.txt")
        if self.ssh("tar -xzf - -C /tmp", packed.getvalue()).returncode:
            raise Broken("the tests could not be copied")

    def run(self, what: str, counts: bool = True, alone: bool = False) -> None:
        """One part of vm/run.sh. counts: a failure fails the test. alone: it cuts this connection for a while."""
        self.say(f"--- {what}")
        began = time.monotonic()
        good = 0
        bad: list[str] = []
        command = f"sh /tmp/vm/run.sh {what} 2>&1"
        if alone:
            self.text(f"rm -f /tmp/alone*; ({command.removesuffix(' 2>&1')} >/tmp/alone.txt 2>&1; touch /tmp/alone.done) >/dev/null 2>&1 </dev/null &")
            until = time.monotonic() + 300
            while self.text("ls /tmp/alone.done") != "/tmp/alone.done" and time.monotonic() < until:
                time.sleep(3)
            command = "[ -e /tmp/alone.done ] || echo 'not ok - it did not finish'; cat /tmp/alone.txt"
        process = subprocess.Popen(
            self.ssh_command(command), stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT
        )
        stop = threading.Timer(900, process.kill)
        stop.start()
        assert process.stdout
        for raw in process.stdout:
            line = raw.decode(errors="replace").rstrip()
            if line.startswith("ok - "):
                good += 1
            # fw4 lists the files it includes
            elif not line.startswith("[!] "):
                self.say(line)
                if line.startswith("not ok - "):
                    bad.append(line)
        if stop.finished.is_set():
            bad.append(f"not ok - {what} did not finish")
        stop.cancel()
        process.wait()
        self.say(f"{good} ok, {len(bad)} not ok ({time.monotonic() - began:.0f} s)")
        if not good:
            bad.append(f"not ok - {what} tested nothing")
        if counts:
            self.failures += bad
        elif bad:
            self.say("These fail in the last release, so they do not count here.")

    def first_start(self) -> str:
        self.start()
        boot = self.wait()
        public = self.key.with_suffix(".pub").read_text().strip()
        self.ssh(f"mkdir -p /etc/dropbear; echo '{public}' >>/etc/dropbear/authorized_keys; chmod 600 /etc/dropbear/authorized_keys")
        return boot

    def pages(self) -> None:
        self.ssh(f"printf '{PASSWORD}\\n{PASSWORD}\\n' | passwd root")
        self.say("--- pages")
        result = subprocess.run(
            ["node", str(HERE / "pages.mjs"), f"http://127.0.0.1:{self.web_port}", str(self.out / f"{self.name}-pages")],
            env={**os.environ, "VM_PASSWORD": PASSWORD}, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=600,
        )  # fmt: skip
        lines = result.stdout.decode(errors="replace").splitlines()
        self.say("\n".join(lines))
        bad = [line for line in lines if line.startswith("not ok - ")]
        if result.returncode and not bad:
            bad = ["pages.mjs failed"]
        self.failures += bad

    def logs(self) -> None:
        for name, command in {"syslog": "logread", "dmesg": "dmesg", "services": "ls /etc/rc.d; ps w"}.items():
            (self.out / f"{self.name}-{name}.txt").write_text(self.text(command))


def upgrade(router: Router, new: Path, pages: bool) -> None:
    boot = router.first_start()
    router.run("setup")
    router.run("on", counts=False)
    router.run("check old", counts=False)
    router.say("--- upgrade with Keep settings")
    router.ssh("cat >/tmp/firmware.bin", new.read_bytes(), timeout=300)
    # as the Firmware page does it
    if router.text("ubus -t 60 call milkflint.upgrade check | jsonfilter -e @.test_ok") != "true":
        raise Broken("the last release does not accept the new image")
    router.text("ubus call milkflint.upgrade start '{\"keep\":true}'")
    router.wait(not_boot=boot, seconds=300)
    router.run("check")
    if pages:
        router.pages()


def fresh(router: Router, new: Path, pages: bool) -> None:
    boot = router.first_start()
    router.run("defaults")
    router.run("setup")
    router.run("on")
    router.run("check")
    router.run("mode")
    router.run("check")
    router.run("undo", alone=True)
    router.say("--- power cut")
    router.text("sync")
    router.cut_power()
    router.start()
    boot = router.wait(not_boot=boot)
    router.run("check")
    router.say("--- snapshot")
    call = "ubus -t 60 call milkflint.maintenance"
    saved = router.text(f"""{call} snapshot_save '{{"label":"vm"}}' | jsonfilter -e @.id""")
    router.text("uci set system.@system[0].hostname=Other; uci set banip.global.ban_enabled=0; uci -q delete network.guest; uci set sqm.vmwan.enabled=0; uci commit")
    if "true" not in router.text(f"""{call} snapshot_restore '{{"id":"{saved}"}}'"""):
        router.failures.append(f"not ok - the snapshot '{saved}' was not put back")
        return
    router.wait(not_boot=boot)
    router.run("check")


def one(what: str, images: Path, out: Path, port: int, pages: bool, results: dict[str, list[str]]) -> None:
    router = None
    try:
        image = images / ("old.img.gz" if what == "upgrade" else "new.img.gz")
        router = Router(what, image, out, port)
        (upgrade if what == "upgrade" else fresh)(router, images / "new.img.gz", pages)
        results[what] = router.failures
    except Exception as error:  # noqa: BLE001 - every error has to fail the test
        if not isinstance(error, Broken):
            traceback.print_exc()
        results[what] = [*(router.failures if router else []), f"not ok - {what}: {error}"]
    finally:
        if router:
            router.logs()
            router.cut_power()


def main() -> int:
    parser = argparse.ArgumentParser(description="Tests a firmware in virtual machines.")
    parser.add_argument("images", type=Path)
    parser.add_argument("--out", type=Path, default=Path("vm-test-results"))
    parser.add_argument("--only", choices=("upgrade", "fresh"))
    parser.add_argument("--no-pages", action="store_true")
    options = parser.parse_args()
    options.out.mkdir(parents=True, exist_ok=True)
    out = options.out.resolve()
    if any(out.iterdir()):
        parser.error(f"{out} is not empty")
    results: dict[str, list[str]] = {}
    what = [options.only] if options.only else ["upgrade", "fresh"]
    threads = [
        threading.Thread(target=one, args=(name, options.images, out, 2300 + 10 * n, not options.no_pages, results))
        for n, name in enumerate(what)
    ]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    failed = False
    print()
    for name in what:
        problems = results.get(name, ["not ok - it did not finish"])
        failed = failed or bool(problems)
        print(f"{name}: {'FAILED' if problems else 'passed'}")
        for problem in problems:
            print(f"::error::[{name}] {problem}" if os.environ.get("GITHUB_ACTIONS") else f"  {problem}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
