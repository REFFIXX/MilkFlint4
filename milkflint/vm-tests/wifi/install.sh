#!/bin/sh
# install.sh PACKAGE OUT: the files of milkflint-ui where its Makefile puts them, as a tar.
# For a test of changed pages and scripts in an image that is there already.
set -eu
from=$1/files out=$2
root=$(mktemp -d)
trap 'rm -rf "$root"' EXIT
cd "$root"
mkdir -p usr/share/milkflint/boards www/milkflint usr/share/rpcd/ucode usr/share/rpcd/acl.d usr/libexec/milkflint etc/init.d lib/upgrade
cp -r "$1"/htdocs/. www/milkflint/
cp "$from/milkflint.html" www/milkflint.html
cp "$from/rpcd.uc" usr/share/rpcd/ucode/milkflint
cp "$from"/boards/*.json usr/share/milkflint/boards/
cp "$from/acl.json" usr/share/rpcd/acl.d/milkflint-ui.json
for f in "$from"/features/*/; do
	id=$(basename "$f")
	[ ! -f "$f/rpcd.uc" ] || cp "$f/rpcd.uc" "usr/share/rpcd/ucode/milkflint-$id"
	[ ! -f "$f/acl.json" ] || cp "$f/acl.json" "usr/share/rpcd/acl.d/milkflint-$id.json"
	[ ! -f "$f/init" ] || { cp "$f/init" "etc/init.d/milkflint-$id"; chmod 755 "etc/init.d/milkflint-$id"; }
	[ ! -f "$f/upgrade.sh" ] || cp "$f/upgrade.sh" "lib/upgrade/milkflint-$id.sh"
	[ ! -d "$f/bin" ] || { cp "$f"/bin/* usr/libexec/milkflint/; }
done
chmod 755 usr/libexec/milkflint/*
tar --owner=0 --group=0 -czf "$out" *
