# Runs in OpenWrt, from run-boards.sh. Every model's board.json, made by OpenWrt's own
# scripts, one per line in /tmp/boards.tsv: the target, the model, the file.
# Scripts that ask the hardware (a MAC address in flash) can fail here; those models are left out.
mkdir -p /tmp/sysinfo; . /lib/functions.sh
cp -r /lf/* /lib/functions/; sed -i "/^CFG=/d;/^\[.*CFG=/d" /lib/functions/uci-defaults.sh; export CFG=/tmp/b.json
find /linux -path '*board.d/0*_network' | sort | while read -r f; do
  t=$(echo "$f" | sed 's|/linux/||; s|/base-files.*||; s|/|-|g')
  # the names in the case patterns
  names=$(sed -n 's/^[[:space:]]*\(\\\)\{0,1\}//; /^[a-z0-9][A-Za-z0-9,_.+*?-]*\(|\\\{0,1\}\|)\)[[:space:]]*\\\{0,1\}$/p; /^[a-z0-9][^ ]*)$/p' "$f" | tr '|' '\n' | tr -d ')\\ \t"' | grep ',' | sort -u)
  for lib in "$(dirname "$f")/../../lib/functions"/*.sh; do [ -f "$lib" ] && cp "$lib" /lib/functions/ 2>/dev/null; done
  [ -n "$names" ] || names=generic,default
  for b in $names; do
    n=$(echo "$b" | tr -d '*?')
    echo "$n" > /tmp/sysinfo/board_name; echo "$n" > /tmp/sysinfo/model; rm -f /tmp/b.json
    ( cd /tmp; ash -c ". $f" ) >/dev/null 2>&1 </dev/null
    [ -s /tmp/b.json ] && { printf '%s\t%s\t' "$t" "$n"; tr -d '\n\t' < /tmp/b.json; echo; } >> /tmp/boards.tsv || echo "$t $n" >> /tmp/boards.failed
  done
done
