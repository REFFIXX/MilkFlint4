#!/usr/bin/env bash
# Builds the images for the VM test into OUT: new.img.gz of this checkout, and
# old.img.gz of the release before it, for the upgrade test. For the
# self-hosted runner (.github/workflows/vm-test.yml), which keeps the tree.
#   milkflint/vm-tests/build-images.sh OUT
set -euo pipefail

src=$(git rev-parse --show-toplevel)
out=$(mkdir -p "$1" && cd "$1" && pwd)
tree=$HOME/openwrt-vm-build
cache=$HOME/openwrt-cache
kept=$cache/vm
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$tree" "$cache/dl" "$cache/ccache-vm" "$kept"

# build COMMIT IMAGE
build() {
	cd "$tree"
	[ -d .git ] || git init -q
	git fetch -q --no-tags "$src" "$1"
	git checkout -q -f --detach FETCH_HEAD
	git clean -q -fd
	ln -sfn "$cache/dl" dl
	ln -sfn "$cache/ccache-vm" .ccache
	CCACHE_DIR=$cache/ccache-vm ccache -M 10G >/dev/null
	rm -rf files bin/targets
	# the feed step patches and moves these; put them back as they were
	for feed in feeds/*/; do
		[ -d "$feed/.git" ] || continue
		pin=$(sed -n "s|^src-git $(basename "$feed") .*^||p" feeds.conf.default)
		if [ "$pin" = "$(git -C "$feed" rev-parse HEAD)" ]; then
			git -C "$feed" reset -q --hard
			git -C "$feed" clean -q -fdx
		else
			rm -rf "$feed"
		fi
	done
	for step in "Feeds (packages / luci / …)" "Bundle offline GeoIP + ASN (DB-IP Lite, CC BY 4.0)"; do
		echo "::group::$step"
		python3 scripts/workflow-step.py build-firmware.yml "$step" >"$work/step.sh"
		GITHUB_WORKSPACE=$tree bash -eo pipefail "$work/step.sh"
		echo "::endgroup::"
	done
	python3 "$src/milkflint/vm-tests/vm-config.py" make milkflint/diffconfig >.config
	make defconfig >/dev/null
	python3 "$src/milkflint/vm-tests/vm-config.py" check milkflint/diffconfig .config
	echo "::group::make"
	CCACHE_COMPILERCHECK="%compiler% -v" make -j"$(nproc)" world V=s >"$work/build.log" 2>&1 || {
		echo "::endgroup::"
		grep -nE 'ERROR: |Error [0-9]+$' "$work/build.log" | head -n 20 || true
		tail -n 60 "$work/build.log"
		exit 1
	}
	echo "::endgroup::"
	cp bin/targets/x86/64/*-generic-squashfs-combined.img.gz "$2"
}

# The release before this commit. Its image is built once, and then kept.
here=$(git -C "$src" describe --tags --exact-match --match 'v*' HEAD 2>/dev/null || true)
old=$(git -C "$src" describe --tags --abbrev=0 --match 'v*' "${here:-HEAD}${here:+^}" 2>/dev/null || true)
[ -n "$old" ] || { echo "::error::No release tag before this commit"; exit 1; }
echo "Upgrade test: $old to ${here:-$(git -C "$src" rev-parse --short HEAD)}"
if [ ! -s "$kept/$old.img.gz" ]; then
	build "$(git -C "$src" rev-parse "$old^{commit}")" "$work/old.img.gz"
	mv "$work/old.img.gz" "$kept/$old.img.gz"
fi
build "$(git -C "$src" rev-parse HEAD)" "$work/new.img.gz"
[ -z "$here" ] || cp "$work/new.img.gz" "$kept/$here.img.gz"
cp "$kept/$old.img.gz" "$out/old.img.gz"
mv "$work/new.img.gz" "$out/new.img.gz"
echo "$old" >"$out/old.txt"
ls -l "$out"
