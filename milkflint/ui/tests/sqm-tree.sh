#!/bin/sh
# sqm-tree.sh DIR: puts sqm-scripts there as the image has them: the version of
# the pinned packages feed, with MilkFlint's patches. For sqm-scripts.test.ts.
set -eu

# net/sqm-scripts/Makefile in the feed at this commit has this
# PKG_SOURCE_VERSION. When the feed pin moves, look it up again and change both.
feed=58bf5fea64eb187bb616ee52ac44763f4a480886
commit=77cf89e82ced9b215cc02f64fd471f5278b7d031
url=https://github.com/tohojo/sqm-scripts

here=$(cd "$(dirname "$0")" && pwd)
top=$here/../../..
grep -q "^src-git packages .*^$feed\$" "$top/feeds.conf.default" || {
	echo "The packages feed moved: update feed and commit in milkflint/ui/tests/sqm-tree.sh" >&2
	exit 1
}

# downloaded once; the commit's hash is the check of what came
cache=$here/../node_modules/.cache/sqm-scripts-$commit.git
if ! git --git-dir="$cache" cat-file -e "$commit^{tree}" 2>/dev/null; then
	rm -rf "$cache"
	git init -q --bare "$cache"
	n=1
	until git --git-dir="$cache" fetch -q --depth 1 "$url" "$commit"; do
		[ $n -lt 3 ] || exit 1
		sleep $((n * 5))
		n=$((n + 1))
	done
fi
mkdir -p "$1"
git --git-dir="$cache" archive "$commit" | tar -xf - -C "$1"
for p in "$top"/package/milkflint/patches/feeds-packages/sqm-scripts/*.patch; do
	patch -d "$1" -sp1 <"$p"
done
