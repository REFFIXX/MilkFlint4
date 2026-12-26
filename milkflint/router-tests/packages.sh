# Runs in OpenWrt, from run-plugins.sh: the packages someone added are on the
# list that goes along with an upgrade, and are installed again after it.
# apk is a stand-in here: the container has no internet.
tools=/usr/libexec/milkflint
failed=0
same() { # <what> <got> <want>
	if [ "$2" = "$3" ]; then echo "ok - $1"; else
		echo "not ok - $1"; echo "got:  $2"; echo "want: $3"; failed=1
	fi
}

root=/tmp/router
mkdir -p $root/rom/lib/apk/db $root/rom/etc/init.d $root/rom/etc/apk/keys $root/etc/apk/keys \
	$root/etc/apk/repositories.d $root/etc/init.d $root/etc/rc.d $root/etc/milkflint
printf 'P:base-files\nV:1\n\nP:luci\nV:1\n\nP:sqm-scripts\nV:1\n\n' >$root/rom/lib/apk/db/installed
printf '%s\n' base-files=1738~0d85fd02e30d luci sqm-scripts=1 htop luci-theme-vantage@vantage \
	'nano=8.1-r1' '!busybox-extras' 'tachyon><Q1qj0XxQ+qnzDR/0TdL/hqmTcCJss=' >$root/etc/apk/world
for file in etc/init.d/firewall rom/etc/init.d/firewall etc/init.d/tachyon etc/init.d/htopd etc/rc.d/S95htopd \
	rom/etc/apk/keys/openwrt.pem etc/apk/keys/openwrt.pem etc/apk/keys/vantage.pem \
	rom/etc/apk/repositories.d etc/apk/repositories.d/mine.list; do : >$root/$file; done
kept=$(ucode -e 'import { keep } from "/usr/libexec/milkflint/packages-keep.uc"; print(join(" ", keep("/tmp/router")));')
same "the list, the key and the source go along" "$kept" \
	"/etc/milkflint/packages-added /etc/apk/keys/vantage.pem /etc/apk/repositories.d/mine.list"
same "what was added is on the list" "$(tr '\n' ' ' <$root/etc/milkflint/packages-added)" \
	"package htop package luci-theme-vantage@vantage package nano file tachyon off tachyon "
printf 'package waiting\n' >$root/etc/milkflint/packages-pending
printf 'base-files\nluci\n' >$root/etc/apk/world
ucode -e 'import { keep } from "/usr/libexec/milkflint/packages-keep.uc"; keep("/tmp/router");'
same "one that still waits stays on the list" "$(grep package $root/etc/milkflint/packages-added)" "package waiting"
rm $root/etc/milkflint/packages-pending
ucode -e 'import { keep } from "/usr/libexec/milkflint/packages-keep.uc"; print(join(" ", keep("/tmp/router")));' >/tmp/kept
same "nothing added, no list" "$(cat /tmp/kept; ls $root/etc/milkflint)" ""

# after the upgrade
bin=/tmp/packages-bin
mkdir -p $bin /tmp/state /etc/init.d
cat >$bin/apk <<'A'
#!/bin/sh
# apk [--wait n] update | add -- <name> | info -e <name>
[ "$1" != --wait ] || shift 2
case "$1" in
update) echo >>/tmp/state/updates; [ "$(wc -l </tmp/state/updates)" -gt 1 ] ;;
info) [ -f "/tmp/state/has-$3" ] ;;
add) case "$3" in
	gone) echo "ERROR: gone (no such package)"; exit 1 ;;
	slow) [ "$(wc -l </tmp/state/updates)" -gt 1 ] || { echo "ERROR: no answer"; exit 1; } ;;
	esac
	echo "$3" >>/tmp/state/added; : >"/tmp/state/has-${3%%@*}" ;;
esac
A
printf '#!/bin/sh\necho "default via 192.0.2.1"\n' >$bin/ip
printf '#!/bin/sh\n' >$bin/logger
cat >/etc/init.d/quiet <<'Q'
#!/bin/sh
case "$1" in enabled) [ ! -f /tmp/state/quiet-off ] ;; disable) : >/tmp/state/quiet-off ;; esac
Q
chmod +x $bin/* /etc/init.d/quiet
cat >/tmp/state/pending <<'P'
package here
package theme@vantage
package slow
package gone
package kmod-extra
package bad;reboot
file fromfile
off quiet
P
: >/tmp/state/has-here
PATH=$bin:$PATH PENDING=/tmp/state/pending FAILED=/tmp/state/failed PAUSE=1 timeout=20 sh $tools/packages-restore
same "they are installed, one that is here is not" "$(tr '\n' ' ' </tmp/state/added)" "theme@vantage slow "
same "the reasons for the others" "$(tr '\t\n' '= ' </tmp/state/failed)" \
	"fromfile=file kmod-extra=kernel gone=ERROR: gone (no such package) "
same "the work is done" "$(ls /tmp/state/pending 2>/dev/null)" ""
same "a service that was off stays off" "$(ls /tmp/state/quiet-off)" /tmp/state/quiet-off
rm -f /etc/init.d/quiet

mkdir -p /etc/milkflint
printf 'gone\tERROR: gone\nfromfile\tfile\n' >/etc/milkflint/packages-failed
same "status says what is missing" "$(ubus call milkflint.packages restore_status | tr -d ' \n\t' | grep -o '"failed":.*')" \
	'"failed":[{"name":"gone","reason":"ERROR:gone"},{"name":"fromfile","reason":"file"}]}'
ubus call milkflint.packages restore '{"again":true}' >/dev/null
same "try again puts it back on the list" "$(cat /etc/milkflint/packages-pending; ls /etc/milkflint/packages-failed 2>/dev/null)" "package gone"
ubus call milkflint.packages restore '{"again":false}' >/dev/null
same "forget empties it" "$(ls /etc/milkflint/packages-* 2>/dev/null)" ""
exit $failed
