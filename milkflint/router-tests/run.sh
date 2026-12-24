#!/bin/sh
# Runs the router plugins in OpenWrt in Docker, on Linux or a Mac:
#   milkflint/router-tests/run.sh
set -eu
here=$(cd "$(dirname "$0")" && pwd)
features=$here/../../package/milkflint/milkflint-ui/files/features

docker build -t milkflint-router-tests - <"$here/Dockerfile"
docker run --rm --network none \
	-v "$here/sys-block:/sys/block:ro" \
	-v "$features/usb-share/rpcd.uc:/usr/share/rpcd/ucode/milkflint-usb-share:ro" \
	-v "$here/usb-share.sh:/usb-share.sh:ro" \
	milkflint-router-tests ash /usb-share.sh
