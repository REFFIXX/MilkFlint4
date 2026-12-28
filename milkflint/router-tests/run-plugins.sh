#!/bin/sh
# Loads every MilkFlint plugin in OpenWrt in Docker, and calls every method the
# pages read. Then it tests a pause that is set while the service writes, the history of changes, the shells of the Terminal, the Cloudflare Tunnel plugin, the packages that come back after an upgrade, the newest firmware, the port of Smart Queue, IPv6 with Multi-WAN, the fan, and the reading of the mesh. On Linux or a Mac:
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
cp "$files/features/sqm/uci-defaults" "$root/libexec/sqm-uci-defaults"
cp "$files/features/mwan3/uci-defaults" "$root/libexec/mwan3-uci-defaults"
chmod -R a+rX "$root"
chmod a+x "$root"/libexec/*

docker build -t milkflint-router-tests-plugins --target plugins - <"$here/Dockerfile"
# in_openwrt COMMAND: in an OpenWrt of its own, so that two of them can run at the same time
in_openwrt() {
	docker run --rm --network none \
		-v "$root/plugins:/usr/share/rpcd/ucode:ro" \
		-v "$root/acl:/usr/share/rpcd/acl.d:ro" \
		-v "$root/libexec:/usr/libexec/milkflint:ro" \
		-v "$here:/tests:ro" \
		milkflint-router-tests-plugins ash -c "$1"
}
# it runs with an internet that lies, so not next to the others in one OpenWrt
in_openwrt 'ash /tests/upgrade-newest.sh' >"$root/newest" 2>&1 &
newest=$!
# it writes the router's network and sqm, so it has an OpenWrt of its own too
in_openwrt 'ash /tests/sqm-port.sh /usr/libexec/milkflint/sqm-uci-defaults' >"$root/sqm" 2>&1 &
sqm=$!
in_openwrt 'ash /tests/mwan3-ipv6.sh /usr/libexec/milkflint/mwan3-uci-defaults' >"$root/mwan3" 2>&1 &
mwan3=$!
in_openwrt 'ash /tests/plugins.sh && ucode /tests/bad-input.uc && ucode /tests/pause-race.uc && ucode /tests/history.uc && ucode /tests/terminal.uc && ash /tests/cloudflared.sh && ash /tests/firewall-log.sh && ash /tests/packages.sh && ash /tests/adguardhome.sh && ucode /tests/adguard-lookups.uc && ucode /tests/address.uc && ucode /tests/own-files.uc && ucode /tests/dns-allowed.uc && ucode /tests/geo.uc && ucode /tests/banip-lists.uc && ucode /tests/fan.uc /tmp/fan && PATH=/tmp/mesh-bin:$PATH ucode /tests/mesh-status.uc /tmp/mesh-bin'
code=0
wait "$newest" || code=$?
wait "$sqm" || code=$?
wait "$mwan3" || code=$?
cat "$root/newest" "$root/sqm" "$root/mwan3"
exit "$code"
