#!/bin/sh
# Loads every MilkFlint plugin in OpenWrt in Docker, and calls every method the
# pages read. Then it tests the Cloudflare Tunnel plugin, the packages that come back after an upgrade, the fan, and the reading of the mesh. On Linux or a Mac:
#   milkflint/router-tests/run-plugins.sh
set -eu
here=$(cd "$(dirname "$0")" && pwd)
files=$here/../../package/milkflint/milkflint-ui/files
root=$(mktemp -d)
trap 'rm -rf "$root"' EXIT

# The same places as in package/milkflint/milkflint-ui/Makefile
mkdir -p "$root/plugins" "$root/acl" "$root/libexec"
cp "$files/rpcd.uc" "$root/plugins/milkflint"
cp "$files/acl.json" "$root/acl/milkflint-ui.json"
for feature in "$files"/features/*/; do
	id=$(basename "$feature")
	[ ! -f "$feature/rpcd.uc" ] || cp "$feature/rpcd.uc" "$root/plugins/milkflint-$id"
	[ ! -f "$feature/acl.json" ] || cp "$feature/acl.json" "$root/acl/milkflint-$id.json"
	[ ! -d "$feature/bin" ] || cp "$feature"/bin/* "$root/libexec/"
done
chmod -R a+rX "$root"
chmod a+x "$root"/libexec/*

docker build -t milkflint-router-tests-plugins --target plugins - <"$here/Dockerfile"
docker run --rm --network none \
	-v "$root/plugins:/usr/share/rpcd/ucode:ro" \
	-v "$root/acl:/usr/share/rpcd/acl.d:ro" \
	-v "$root/libexec:/usr/libexec/milkflint:ro" \
	-v "$here:/tests:ro" \
	milkflint-router-tests-plugins ash -c 'ash /tests/plugins.sh && ash /tests/cloudflared.sh && ash /tests/packages.sh && ucode /tests/fan.uc /tmp/fan && PATH=/tmp/mesh-bin:$PATH ucode /tests/mesh-status.uc /tmp/mesh-bin'
