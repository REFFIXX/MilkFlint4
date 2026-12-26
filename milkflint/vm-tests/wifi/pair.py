#!/usr/bin/env python3
"""Two routers in virtual machines, with a cable and radio waves between them.

    pair.py WORK MAIN_IMAGE MAIN_TAR AP_IMAGE AP_TAR

MAIN is the router (192.168.1.1), AP the second one, which becomes the access
point (192.168.1.2). WORK has the compiled air.c, and gets the disks and logs.
Each TAR is from install.sh: the pages and scripts to test, put over the image.
It runs until it is stopped. WORK/signals.json says how strong each radio hears
another one: {"main1>main2": 45} is -45 dBm. Without a line it is DEFAULT, and
from 95 on nothing arrives. A line "ap wan0 off" in WORK/cables pulls a cable.
"""

from __future__ import annotations

import contextlib
import json
import os
import re
import socket
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import run  # noqa: E402

DEFAULT = 50
CABLE = 24710
SERVICE = """\
uci set network.service=interface
uci set network.service.device=eth3
uci set network.service.proto=static
uci set network.service.ipaddr=10.9.0.9/24
uci commit network
uci set firewall.service=zone
uci set firewall.service.name=service
uci set firewall.service.network=service
uci set firewall.service.input=ACCEPT
uci set firewall.service.output=ACCEPT
uci commit firewall
/etc/init.d/network reload
/etc/init.d/firewall reload
sleep 3
"""
AP_CABLE = """\
uci add_list network.@device[0].ports=eth2
uci set network.lan.ipaddr=192.168.1.2/24
uci set network.lan.gateway=192.168.1.1
uci -q delete network.lan.dns
uci add_list network.lan.dns=192.168.1.1
uci commit network
uci set dhcp.lan.ignore=1
uci commit dhcp
(sleep 2; /etc/init.d/network restart; /etc/init.d/dnsmasq restart) </dev/null >/dev/null 2>&1 &
"""


class Router(run.Router):
    """A router of run.py with one more port, the cable to the other one."""

    def start(self) -> None:
        # a socket has a short path
        self.monitor = Path(tempfile.mkdtemp(prefix="pair-")) / "monitor"
        end = "listen" if self.name == "main" else "connect"
        mac = "52:54:00:00:0" + ("1" if self.name == "main" else "2")
        lan = f"user,id=lan,net=192.168.1.0/24,host=192.168.1.250,restrict=on,hostfwd=tcp:127.0.0.1:{self.ssh_port}-192.168.1.1:22,hostfwd=tcp:127.0.0.1:{self.web_port}-192.168.1.1:80"
        # a port of its own to reach the router, whatever a test does to its network
        service = "user,id=service,net=10.9.0.0/24,restrict=on" + "".join(f",hostfwd=tcp:127.0.0.1:{self.ssh_port + 2 + i}-10.9.0.9:{p}" for i, p in enumerate((22, 80)))
        self.process = subprocess.Popen(
            [
                run.QEMU, "-accel", "kvm", "-cpu", "host", "-smp", "2", "-m", "1024", "-display", "none",
                "-monitor", f"unix:{self.monitor},server,nowait", "-serial", f"file:{self.out / (self.name + '-serial.log')}",
                "-drive", f"file={self.disk},format=raw,if=virtio",
                "-netdev", lan, "-device", f"virtio-net-pci,netdev=lan,id=lan0,mac={mac}:01,romfile=",
                "-netdev", "user,id=wan,restrict=on", "-device", f"virtio-net-pci,netdev=wan,id=wan0,mac={mac}:02,romfile=",
                "-netdev", f"socket,id=cable,{end}=127.0.0.1:{CABLE}", "-device", f"virtio-net-pci,netdev=cable,id=cable0,mac={mac}:03,romfile=",
                "-netdev", service, "-device", f"virtio-net-pci,netdev=service,mac={mac}:04,romfile=",
            ],
            stdout=(self.out / f"{self.name}-qemu.log").open("ab"), stderr=subprocess.STDOUT,
        )  # fmt: skip

    def push(self) -> None:
        pass

    def cable(self, port: str, state: str) -> None:
        """lan0 (to this PC), wan0, or cable0 (to the other router): on or off."""
        with socket.socket(socket.AF_UNIX) as s:
            s.connect(str(self.monitor))
            s.recv(500)
            s.sendall(f"set_link {port} {state}\n".encode())
            time.sleep(0.3)


class Air:
    def __init__(self, work: Path) -> None:
        self.table, self.ends, self.radios = work / "signals.json", {}, {}
        self.seen: dict[str, int] = {}
        self.locks: dict[str, threading.Lock] = {}
        self.again: dict[str, list[str]] = {}

    def signal(self, a: str, b: str) -> int:
        try:
            table = json.loads(self.table.read_text())
        except (OSError, ValueError):
            table = {}
        return table.get(f"{a}>{b}", table.get(f"{b}>{a}", DEFAULT))

    def join(self, router: str, command: list[str], radios: int) -> None:
        # its extra radios are there already the next time
        self.again[router] = [re.sub(r"/air \d+$", "/air", part) for part in command]
        end = subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE)
        self.ends[router], self.radios[router], self.locks[router] = end, radios, threading.Lock()
        threading.Thread(target=self.carry, args=(router,), daemon=True).start()

    def refresh(self) -> None:
        for router, end in list(self.ends.items()):
            # a feature that restarts the network or dropbear ends the connection
            if end.poll() is not None:
                with self.locks[router], contextlib.suppress(OSError):
                    end.stdin.close()  # type: ignore[union-attr]
                self.join(router, self.again[router], self.radios[router])
        names = [(r, i) for r, n in self.radios.items() for i in range(n)]
        self.levels = {(a, b): self.signal(f"{a[0]}{a[1]}", f"{b[0]}{b[1]}") for a in names for b in names if a != b}

    def carry(self, router: str) -> None:
        source = self.ends[router].stdout
        assert source
        while len(head := source.read(2)) == 2 and self.ends[router].stdout is source:
            body = source.read(int.from_bytes(head, "little"))
            sender = (router, body[0])
            self.seen[f"{router}{body[0]}"] = self.seen.get(f"{router}{body[0]}", 0) + 1
            for (a, b), level in list(self.levels.items()):
                if a != sender or level >= 95:
                    continue
                target = self.ends[b[0]].stdin
                assert target
                with self.locks[b[0]]:
                    try:
                        target.write(head + bytes([b[1], level]) + body[2:])
                        target.flush()
                    except OSError:
                        pass


def main() -> int:
    work, images, tars = Path(sys.argv[1]), [Path(sys.argv[2]), Path(sys.argv[4])], [Path(sys.argv[3]), Path(sys.argv[5])]
    out = work / "vms"
    subprocess.run(["rm", "-rf", str(out)], check=True)
    out.mkdir()
    routers = [Router(name, image, out, port) for name, image, port in zip(("main", "ap"), images, (2701, 2711), strict=True)]
    try:
        for router in routers:
            router.start()
            time.sleep(1)
        for router, tar in zip(routers, tars, strict=True):
            router.start = lambda: None  # type: ignore[method-assign]
            router.first_start()
            if router.ssh("tar -xzf - -C / && /etc/init.d/rpcd restart", tar.read_bytes()).returncode:
                raise run.Broken("the new files could not be copied")
            router.ssh("cat >/tmp/air; chmod 755 /tmp/air", (work / "air").read_bytes())
            router.ssh(f"printf '{run.PASSWORD}\\n{run.PASSWORD}\\n' | passwd root")
            router.ssh("cat >/tmp/service.sh; sh /tmp/service.sh", SERVICE.encode())
            router.ssh_port, router.web_port = router.ssh_port + 2, router.web_port + 2
            router.say("ready")
        main_, ap = routers
        # the port of the cable belongs to the LAN of both
        ap.ssh("cat >/tmp/cable.sh", AP_CABLE.encode())
        ap.ssh("sh /tmp/cable.sh")
        time.sleep(1)
        ap.cable("lan0", "off")
        main_.ssh("uci add_list network.@device[0].ports=eth2; uci commit network; /etc/init.d/network reload")
        for _ in range(40):
            if ap.text("echo yes") == "yes":
                break
            time.sleep(1)
        else:
            raise run.Broken("the access point does not answer")
        air = Air(work)
        # one more radio in the router: the phone
        air.join("main", main_.ssh_command("/tmp/air 1"), 3)
        # the first radios of both have the same addresses, so this one uses new ones: ap3 and ap4
        air.join("ap", ap.ssh_command("/tmp/air 3"), 5)
        air.refresh()
        (work / "ready").write_text("yes")
        print("UP", flush=True)
        while all(r.process and r.process.poll() is None for r in routers):
            time.sleep(0.5)
            air.refresh()
            if (cables := work / "cables").exists():
                for line in cables.read_text().splitlines():
                    name, port, state = line.split()
                    {"main": main_, "ap": ap}[name].cable(port, state)
                cables.unlink()
            (work / "seen.json").write_text(json.dumps(air.seen))
            if (work / "stop").exists():
                break
    finally:
        for router in routers:
            router.cut_power()
    return 0


if __name__ == "__main__":
    os.umask(0o022)
    sys.exit(main())
