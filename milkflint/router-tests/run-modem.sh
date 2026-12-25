#!/bin/sh
# Runs the USB modem plugin in OpenWrt in Docker, on Linux or a Mac:
#   milkflint/router-tests/run-modem.sh
set -eu
here=$(cd "$(dirname "$0")" && pwd)
features=$here/../../package/milkflint/milkflint-ui/files/features

docker build -t milkflint-router-tests --target fast - <"$here/Dockerfile"
docker run --rm --network none \
	-v "$here/sys-modem/net:/sys/class/net:ro" \
	-v "$here/sys-modem/usb:/sys/bus/usb/devices:ro" \
	-v "$features/modem/rpcd.uc:/usr/share/rpcd/ucode/milkflint-modem:ro" \
	-v "$here:/tests:ro" \
	milkflint-router-tests ash /tests/modem.sh
