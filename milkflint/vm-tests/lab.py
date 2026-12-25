"""Local VM lifecycle. Keep the release runner independent of local state."""
from __future__ import annotations

import argparse
import fcntl
import json
import os
import platform
import re
import secrets
import shutil
import signal
import socket
import subprocess
import sys
import time
from pathlib import Path

import images
from run import Broken, Router

ROOT = images.CACHE.parent / "instances"


def acceleration() -> str:
    return "kvm" if platform.machine() == "x86_64" and os.access("/dev/kvm", os.R_OK | os.W_OK) else "tcg"


def ports() -> int:
    for _ in range(100):
        with socket.socket() as a, socket.socket() as b:
            port = 20000 + secrets.randbelow(20000)
            try:
                a.bind(("127.0.0.1", port))
                b.bind(("127.0.0.1", port + 1))
                return port
            except OSError:
                continue
    raise Broken("No available pair of local ports")


def running(router: Router, pid: int) -> bool:
    if pid <= 1:
        return False
    # Never signal a process just because it reused an old PID.
    result = subprocess.run(["ps", "-ww", "-p", str(pid), "-o", "command="], capture_output=True, text=True)
    return f"file={router.disk},format=raw,if=virtio" in result.stdout


def stop(router: Router, pid: int) -> None:
    if running(router, pid):
        router.text("sync")
        if running(router, pid):
            os.kill(pid, signal.SIGTERM)
        for _ in range(100):
            if not running(router, pid):
                return
            time.sleep(.1)
        raise Broken("QEMU did not stop. Disk retained.")


def checked(router: Router, command: str, data: bytes | None = None) -> str:
    result = router.ssh(command, data)
    if result.returncode:
        raise Broken(result.stdout.decode(errors="replace")[-500:] or "Guest command failed")
    return result.stdout.decode().strip()


def boot(router: Router, fresh: bool, state: dict, save) -> None:
    start = time.monotonic()
    router.start(accel=state["accel"], detached=True)
    assert router.process
    try:
        state["pid"] = router.process.pid
        save()
        state["boot"] = router.wait(seconds=360)
        state["firmware"] = checked(router, '. /etc/openwrt_release; echo "$DISTRIB_DESCRIPTION"')
        if not state["firmware"].startswith("MilkFlint4 "):
            raise Broken("Expected a MilkFlint4 VM")
        if fresh:
            checked(router, "mkdir -p /etc/dropbear && cat >>/etc/dropbear/authorized_keys && chmod 600 /etc/dropbear/authorized_keys",
                    router.key.with_suffix(".pub").read_bytes())
            password = state["password"]
            checked(router, "passwd root", f"{password}\n{password}\n".encode())
            if state["fixture"] != "clean":
                checked(router, "sh /tmp/vm/run.sh setup")
            if state["fixture"] == "configured":
                checked(router, "cd /tmp/vm && . ./lib.sh && . ./features/port-forwards.sh && on")
        elif state["fixture"] != "clean":
            checked(router, "sh /tmp/vm/network.sh")
        state["seconds"] = round(time.monotonic() - start, 1)
        state["ready"] = True
        save()
    except BaseException:
        router.cut_power()
        raise


def instance(name: str, action: str, fixture: str | None, command: str | None) -> None:
    out = ROOT / name
    meta = out / "instance.json"
    state = json.loads(meta.read_text()) if meta.exists() else {}
    router = Router("router", None, out, state.get("port", 0))
    pid = state.get("pid", 0)
    active = running(router, pid)

    def save():
        temp = meta.with_suffix(".tmp")
        temp.write_text(json.dumps(state))
        temp.replace(meta)

    if action in ("down", "reset", "restart", "destroy"):
        if action == "restart" and not active:
            raise Broken("Start the VM first")
        if action == "reset":
            images.selected()
        stop(router, pid)
        active = False
        if action in ("reset", "destroy") and meta.exists():
            fixture = fixture or state["fixture"]
            shutil.rmtree(out)
            state = {}
        if action in ("down", "destroy"):
            return
    if action in ("up", "restart", "reset"):
        if state and fixture and fixture != state["fixture"]:
            raise Broken("Use reset to change fixtures")
        if not active:
            if state and not state.get("ready"):
                raise Broken("Incomplete initial boot. Use reset to recreate this lab.")
            fresh = not state
            if fresh:
                image = images.selected()
                out.mkdir(mode=0o700)
                state = dict(port=ports(), image=image.stem.split(".")[0], fixture=fixture or "family",
                             password=secrets.token_hex(10), accel=acceleration())
                save()
                router = Router("router", image, out, state["port"])
            boot(router, fresh, state, save)
            active = True
    if action in ("status", "up", "restart", "reset"):
        print(json.dumps(dict(state, name=name, running=active, directory=str(out),
                              url=f"http://127.0.0.1:{router.web_port}" if active else "")))
        return
    if not active:
        raise Broken("Start the VM first")
    if action == "exec":
        if not command:
            raise Broken("Missing guest command")
        result = subprocess.run(router.ssh_command(command), capture_output=True, text=True, timeout=420)
        if result.returncode == 255:
            raise Broken(f"SSH connection failed: {result.stderr}")
        print(json.dumps(dict(code=result.returncode, stdout=result.stdout, stderr=result.stderr)))
    else:
        args = router.ssh_command("logread -f" if action == "logs" else "")
        os.execvp("ssh", args if action == "logs" else args[:-1])


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices="up down reset restart status exec ssh logs destroy".split())
    parser.add_argument("name")
    parser.add_argument("--fixture", choices=["clean", "family", "configured"])
    parser.add_argument("--command")
    args = parser.parse_args()
    if not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}", args.name):
        parser.error("Invalid instance name")
    os.umask(0o077)
    ROOT.mkdir(parents=True, exist_ok=True)
    with (ROOT / f".{args.name}.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        instance(args.name, args.action, args.fixture, args.command)


if __name__ == "__main__":
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(143))
    try:
        main()
    except (Broken, OSError, ValueError, subprocess.SubprocessError) as error:
        sys.exit(str(error))
