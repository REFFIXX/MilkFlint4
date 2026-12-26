#!/bin/sh
# Makes ../files/fonts: the faces of ucode-mod-lvgl with the letters of the
# languages in ../files/languages.json added. Only needed for new letters.
#   make.sh <ucode-mod-lvgl source> <Inter 4.1, unpacked> <folder with lv_font_conv 1.5.3 in node_modules>
set -eu
here=$(cd "$(dirname "$0")" && pwd)
theirs=$1/assets/fonts inter=$2/extras/ttf conv=$3/node_modules/lv_font_conv/lv_font_conv.js
# Latin with accents, Romanian, Cyrillic
letters=0xC0-0x17F,0x218-0x21B,0x401-0x40F,0x410-0x44F,0x451-0x45F,0x490,0x491
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$here/../files/fonts"
for face in regular_11 regular_13 regular_15 regular_20 regular_26 semibold_10 semibold_15 semibold_21; do
	case $face in regular*) ttf=Inter-Regular ;; *) ttf=Inter-SemiBold ;; esac
	node "$conv" --font "$inter/$ttf.ttf" --size "${face#*_}" --bpp 4 --format bin --no-compress -r "$letters" -o "$tmp/new.bin"
	python3 "$here/merge.py" "$theirs/inter_$face.bin" "$tmp/new.bin" "$here/../files/fonts/inter_$face.bin"
done
cp "$theirs/OFL.txt" "$here/../files/fonts/OFL.txt"
