"""Local image cache for the x86-64 squashfs disks produced by build-images.sh."""

from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import struct
import subprocess
import tempfile
from zipfile import ZipFile, BadZipFile
import zlib

REPO = "REFFIXX/MilkFlint4"
CACHE = Path(os.environ.get("MILKFLINT_LAB_HOME", Path.home() / ".cache/milkflint-lab")).resolve() / "images"
CURRENT = "selected"
MAX_DISK = 2 << 30


def checksum(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as src:
        for chunk in iter(lambda: src.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def has_x86_64_kernel(image: gzip.GzipFile, size: int) -> bool:
    tail = b""
    while size > 0:
        chunk = image.read(min(size, 1 << 20))
        if not chunk:
            return False
        data = tail + chunk
        for match in re.finditer(rb"\x55\xaa..HdrS", data, re.DOTALL):
            flags = match.start() + 4 + 0x34
            if flags < len(data) and data[flags] & 1:
                return True
        tail = data[-0x38:]
        size -= len(chunk)
    return False


def validate(path: Path) -> None:
    """Check the VM disk layout and read through gzip's CRC and optional zero padding."""
    with gzip.open(path) as image:
        mbr = image.read(512)
        if mbr[510:] != b"\x55\xaa" or b"GRUB " not in mbr:
            raise ValueError("Expected an x86 GRUB VM disk (.img.gz), not a router flash image")
        start, sectors = struct.unpack_from("<II", mbr, 470)
        end = (start + sectors) * 512
        if not start or not sectors or end > MAX_DISK:
            raise ValueError("Invalid VM root partition")
        # Linux x86 boot protocol: HdrS is at 0x202 and xloadflags at
        # 0x236. Bit zero distinguishes a 64-bit kernel from x86_32.
        if not has_x86_64_kernel(image, start * 512 - 512):
            raise ValueError("Expected an x86-64 Linux kernel on the boot partition")
        image.seek(start * 512)
        if image.read(4) != b"hsqs":
            raise ValueError("Expected a squashfs root partition")
        while image.read(1 << 20):
            if image.tell() > MAX_DISK:
                raise ValueError("VM disk too large")
        if image.tell() < end:
            raise ValueError("Truncated VM disk")


def write(name: str, value: str) -> None:
    with tempfile.NamedTemporaryFile("w", dir=CACHE, delete=False) as temp:
        temp.write(value + "\n")
    Path(temp.name).replace(CACHE / name)


def store(source: Path, *, commit: str = "", version: str = "", run: str = "", role: str = "import") -> str:
    CACHE.mkdir(mode=0o700, parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=CACHE) as temp:
        staged = Path(temp) / "disk.img.gz"
        shutil.copyfile(source, staged)
        validate(staged)
        sha = checksum(staged)
        target = CACHE / f"{sha}.img.gz"
        if not target.exists() or checksum(target) != sha:
            staged.chmod(0o444)
            staged.replace(target)
        if run or not (CACHE / f"{sha}.json").exists():
            metadata = dict(version=version, commit=commit, run=run, role=role, architecture="x86_64", sha256=sha)
            write(f"{sha}.json", json.dumps(metadata))
        return sha


def current() -> str:
    try:
        return (CACHE / CURRENT).read_text().strip()
    except FileNotFoundError:
        raise ValueError("No lab image selected. Use image pull --run ID or image import FILE") from None


def metadata(sha: str) -> dict[str, str]:
    if not re.fullmatch("[a-f0-9]{64}", sha):
        raise ValueError("Invalid cache digest")
    record = json.loads((CACHE / f"{sha}.json").read_text())
    if not isinstance(record, dict) or record.get("sha256") != sha:
        raise ValueError("Invalid image metadata")
    return {**record, "path": str(CACHE / f"{sha}.img.gz")}


def info() -> dict[str, str]:
    return metadata(current())


def selected() -> Path:
    record = info()
    path = Path(record["path"])
    if checksum(path) != record["sha256"]:
        raise ValueError("Cached VM image damaged. Import or pull it again")
    return path


def resolve(prefix: str) -> Path:
    if not re.fullmatch("[a-f0-9]{1,64}", prefix):
        raise ValueError("Use a SHA-256 digest or a unique prefix")
    matches = list(CACHE.glob(f"{prefix}*.json"))
    if len(matches) != 1:
        raise ValueError("Unknown or ambiguous digest. See image list")
    sha = matches[0].stem
    path = Path(metadata(sha)["path"])
    if checksum(path) != sha:
        raise ValueError("Cached image checksum mismatch")
    return path


def select(prefix: str) -> None:
    write(CURRENT, resolve(prefix).name.removesuffix(".img.gz"))


def git(*args: str) -> str:
    result = subprocess.run(["git", *args], cwd=Path(__file__).parent, capture_output=True, text=True)
    return result.stdout.strip() if result.returncode == 0 else ""


def pull(run: str) -> None:
    if not re.fullmatch("[0-9]+", run):
        raise ValueError("Expected numeric GitHub Actions run ID")
    api = ["gh", "api"]
    response = subprocess.check_output([*api, f"repos/{REPO}/actions/runs/{run}/artifacts?name=vm-images"])
    artifacts = [a for a in json.loads(response)["artifacts"] if a["name"] == "vm-images" and not a["expired"]]
    if len(artifacts) != 1:
        raise ValueError("Missing or expired vm-images artifact. Choose another run or import a local image")
    artifact = artifacts[0]
    commit = artifact["workflow_run"]["head_sha"]
    if not re.fullmatch("[a-f0-9]{40}", commit):
        raise ValueError("Invalid source commit")
    config = git("show", f"{commit}:milkflint/diffconfig")
    version = re.search(r'^CONFIG_VERSION_NUMBER="([^"]+)"', config, re.MULTILINE)
    CACHE.mkdir(mode=0o700, parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=CACHE) as temp:
        archive = Path(temp) / "images.zip"
        with archive.open("wb") as out:
            subprocess.run([*api, f"repos/{REPO}/actions/artifacts/{artifact['id']}/zip"], stdout=out, check=True)
        if "sha256:" + checksum(archive) != artifact.get("digest"):
            raise ValueError("GitHub artifact checksum mismatch")
        with ZipFile(archive) as bundle:
            tag = bundle.read("old.txt").decode().strip()
            if not re.fullmatch(r"v[0-9][.0-9A-Za-z-]*", tag):
                raise ValueError("Invalid previous release tag")

            def unpack(role: str) -> Path:
                filename = f"{role}.img.gz"
                if bundle.getinfo(filename).file_size > MAX_DISK:
                    raise ValueError(f"{filename} too large")
                return Path(bundle.extract(filename, temp))

            old = store(unpack("old"), run=run, role="old", version=tag[1:], commit=git("rev-parse", "--verify", tag + "^{commit}"))
            new = store(unpack("new"), run=run, role="new", commit=commit, version=version[1] if version else "")
            # Different runs often have the same previous release disk.
            write(new + ".previous", old)
            select(new)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="action", required=True)
    commands.add_parser("pull").add_argument("--run", required=True)
    commands.add_parser("import").add_argument("file", type=Path)
    commands.add_parser("select").add_argument("digest")
    commands.add_parser("list")
    commands.add_parser("info")
    args = parser.parse_args()
    try:
        if args.action == "list":
            active = current() if (CACHE / CURRENT).exists() else ""
            print(json.dumps([dict(metadata(p.stem), selected=p.stem == active) for p in sorted(CACHE.glob("*.json"))], indent=2))
            return
        if args.action == "import":
            select(store(args.file))
        elif args.action == "pull":
            pull(args.run)
        elif args.action == "select":
            select(args.digest)
        print(json.dumps(info(), indent=2))
    except (ValueError, KeyError, OSError, EOFError, BadZipFile, zlib.error, subprocess.CalledProcessError) as error:
        parser.exit(1, f"image: {error}\n")


if __name__ == "__main__":
    main()
