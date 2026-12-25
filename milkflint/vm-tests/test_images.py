"""Run with python3 -B -m unittest discover -s milkflint/vm-tests."""

import gzip
from pathlib import Path
import struct
import tempfile
import unittest
from unittest.mock import patch

import images


def disk(root=b"hsqs", x64=True):
    mbr = bytearray(512)
    mbr[:5] = b"GRUB "
    mbr[510:] = b"\x55\xaa"
    struct.pack_into("<II", mbr, 470, 3, 1)
    boot = bytearray(1024)
    boot[510:512] = b"\x55\xaa"
    boot[0x202:0x206] = b"HdrS"
    boot[0x236] = int(x64)
    return gzip.compress(mbr + boot + root.ljust(512, b"\x00"))


class Cache(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.image = Path(directory.name) / "test.img.gz"
        cache = patch.object(images, "CACHE", Path(directory.name) / "images")
        cache.start()
        self.addCleanup(cache.stop)

    def test_select(self):
        with self.assertRaisesRegex(ValueError, "No lab image"):
            images.selected()
        original = disk()
        self.image.write_bytes(original)
        first = images.store(self.image, run="1", commit="a" * 40, version="1.0", role="new")
        self.image.write_bytes(original + bytes(8))
        second = images.store(self.image)
        images.select(second)
        self.assertEqual(images.selected().read_bytes(), self.image.read_bytes())
        images.select(first[:16])
        self.assertEqual(images.selected().read_bytes(), original)
        self.assertEqual(images.info()["version"], "1.0")
        self.assertEqual(images.selected().stat().st_mode & 0o222, 0)

    def test_corruption(self):
        data = disk()
        for invalid in (data[:-4], data + b"bad", disk(b"ext4"), disk(x64=False), gzip.compress(b"not a disk")):
            with self.subTest(invalid=invalid):
                self.image.write_bytes(invalid)
                with self.assertRaises((gzip.BadGzipFile, EOFError, ValueError)):
                    images.store(self.image)
        self.assertEqual(list(images.CACHE.iterdir()), [])

    def test_checksum_before_boot(self):
        self.image.write_bytes(disk())
        images.select(images.store(self.image))
        file = images.selected()
        file.chmod(0o600)
        file.write_bytes(b"corrupt")
        with self.assertRaisesRegex(ValueError, "damaged"):
            images.selected()
        images.store(self.image)
        self.assertEqual(images.selected().read_bytes(), self.image.read_bytes())

    def test_unknown_and_invalid_digests(self):
        for digest in ("../../file", "", "a" * 64):
            with self.assertRaises(ValueError):
                images.select(digest)

    @patch("images.subprocess.check_output", return_value=b'{"artifacts":[{"name":"vm-images","expired":true}]}')
    def test_expired(self, _request):
        with self.assertRaisesRegex(ValueError, "expired"):
            images.pull("1234")
