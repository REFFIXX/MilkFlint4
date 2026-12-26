#!/bin/sh
# Every app name that Content Filtering sends has to be one that AdGuard Home knows, in the version
# that we ship: it refuses all of a request for one name that it does not know. The names come from
# AdGuard Home's source, the same download as in its Makefile. On Linux or a Mac:
#   milkflint/router-tests/run-content-filtering-app-names.sh
set -eu
here=$(cd "$(dirname "$0")" && pwd)
package=$here/../../package/milkflint
version=$(sed -n 's/^PKG_VERSION:=//p' "$package/adguardhome/Makefile")
hash=$(sed -n 's/^PKG_HASH:=//p' "$package/adguardhome/Makefile")
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

curl -fsSL --retry 3 -o "$work/source.tar.gz" "https://codeload.github.com/AdguardTeam/AdGuardHome/tar.gz/v$version"
echo "$hash  $work/source.tar.gz" | shasum -a 256 -c - >/dev/null
tar -xzOf "$work/source.tar.gz" "AdGuardHome-$version/internal/filtering/servicelist.go" |
	sed -n 's/^	ID: *"\(.*\)",$/\1/p' >"$work/known"
cp "$package/milkflint-ui/files/features/content-filtering/bin/content-filter.uc" "$work/"
chmod -R a+rX "$work"

docker build -q -t milkflint-router-tests-plugins --target plugins - <"$here/Dockerfile" >/dev/null
docker run --rm --network none -v "$work:/work:ro" milkflint-router-tests-plugins ucode -e '
	import { readfile } from "fs";
	import * as cf from "/work/content-filter.uc";
	const known = split(trim(readfile("/work/known")), "\n");
	const sent = cf.expand_services(keys(cf.CATEGORY_SERVICES), map(cf.FALLBACK_CATALOG.services, (s) => s.id));
	const unknown = filter(sent, (id) => !(id in known));
	if (length(known) < 100 || length(sent) < 40)
		die(`AdGuard Home has ${length(known)} names and we send ${length(sent)}: this test reads one of them wrong`);
	for (let id in unknown)
		print(`not ok - AdGuard Home does not know "${id}"\n`);
	if (length(unknown))
		exit(1);
	print(`ok - AdGuard Home knows all ${length(sent)} app names that we send\n`);
'
