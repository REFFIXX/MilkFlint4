#!/bin/sh
# Runs the router plugins in OpenWrt in Docker, on Linux or a Mac:
#   milkflint/router-tests/run.sh
set -eu
here=$(cd "$(dirname "$0")" && pwd)
features=$here/../../package/milkflint/milkflint-ui/files/features

docker build -t milkflint-router-tests --target fast - <"$here/Dockerfile"
docker run --rm --network none \
	-v "$here/sys-block:/sys/block:ro" \
	-v "$features/usb-share/bin/usb-disk.uc:/usr/libexec/milkflint/usb-disk.uc:ro" \
	-v "$features/usb-share/bin/usb-folders.uc:/usr/libexec/milkflint/usb-folders.uc:ro" \
	-v "$features/usb-share/bin/usb-samba.uc:/usr/libexec/milkflint/usb-samba.uc:ro" \
	-v "$features/usb-share/bin/usb-media.uc:/usr/libexec/milkflint/usb-media.uc:ro" \
	-v "$features/usb-share/rpcd.uc:/usr/share/rpcd/ucode/milkflint-usb-share:ro" \
	-v "$features/usb-share/hotplug.d/block/20-milkflint-usb-share:/etc/hotplug.d/block/20-milkflint-usb-share:ro" \
	-v "$here:/tests:ro" \
	milkflint-router-tests ash /tests/usb-share.sh
