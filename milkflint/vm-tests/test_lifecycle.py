"""Exercise the local release runner without launching QEMU."""

from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import images
import lifecycle
from test_images import disk


class Lifecycle(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.out = Path(directory.name)
        cache = patch.object(images, "CACHE", self.out / "images")
        cache.start()
        self.addCleanup(cache.stop)
        source = self.out / "image"
        source.write_bytes(disk())
        self.old = images.store(source)
        source.write_bytes(disk() + b"\0")
        self.new = images.store(source)
        images.select(self.new)

    def test_pair(self):
        with self.assertRaisesRegex(ValueError, "No paired"):
            lifecycle.disks("upgrade", None)
        with self.assertRaisesRegex(ValueError, "different"):
            lifecycle.disks("upgrade", self.new)
        images.write(self.new + ".previous", self.old)
        expected = images.resolve(self.old), images.selected()
        self.assertEqual(lifecycle.disks("upgrade", None), expected)
        self.assertEqual(lifecycle.disks("upgrade", self.old[:16]), expected)
        self.assertEqual(lifecycle.disks("fresh", None), (expected[1], expected[1]))

    @patch("lifecycle.ports", return_value=20000)
    @patch("lifecycle.LocalRouter.cut_power")
    @patch("lifecycle.upgrade")
    @patch("run.subprocess.run")
    def test_failed_check(self, _ssh_keygen, upgrade, stop, _ports):
        def fail(router, new, pages):
            self.assertEqual(new, images.selected())
            self.assertTrue(pages)
            router.say("not ok - vpn-client: secret")
            router.failures.append("secret")

        upgrade.side_effect = fail
        self.assertEqual(lifecycle.execute("upgrade", self.old, self.out), 1)
        stop.assert_called_once()
        self.assertFalse(upgrade.call_args.args[0].out.exists())
        log = (self.out / "upgrade.log").read_text()
        self.assertIn("vpn-client", log)
        self.assertNotIn("secret", log)
