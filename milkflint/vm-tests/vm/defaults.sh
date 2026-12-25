# After a clean flash: only the basics are on. boot-policy.txt says which
# services a new router starts.
feature=defaults
while read -r name mode; do
	# the firewall log is on in a new router and starts the first two; mesh only runs with a mesh
	case "$name" in '#'* | '' | infra-port-watch | log-viewer-history | mesh11sd) continue ;; esac
	# hardware of the Flint 4
	[ -x "/etc/init.d/$name" ] || continue
	case "$mode" in
	off) never "$name is off" "enabled $name" ;;
	on) want "$name starts" "enabled $name" 2 ;;
	esac
done </tmp/vm/boot-policy.txt
for name in AdGuardHome miniupnpd smbd minidlnad tailscaled nfsd; do never "$name does not run" "running $name"; done
never "no Smart Queue" 'tc qdisc show | grep -q cake'
never "banIP blocks nothing" 'nft list table inet banIP'
never "no radio sends before somebody sets up Wi-Fi" "uci show wireless | grep -q \"disabled='0'\""
never "LuCI is closed" '[ "$(uci -q get milkflint.luci.access)" = 1 ]'
want "the page opens" 'curl -s -m 5 http://192.168.1.1/ | grep -qi milkflint'
want "every plugin of a page is there" '[ "$(ubus list | grep -c "^milkflint")" -ge 35 ]'
