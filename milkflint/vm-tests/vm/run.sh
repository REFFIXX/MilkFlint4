#!/bin/sh
# run.sh setup|on|check|defaults|mode|undo: on the router in the VM, from ../run.py.
cd /tmp/vm || exit 1
. ./lib.sh

each() {
	for file in features/*.sh; do
		(
			feature=$(basename "$file" .sh)
			on() { :; }
			check() { :; }
			. "./$file"
			if [ "$1" = on ]; then on 2>&1 | sed "/^\[!\]/d; /^\(not \)*ok - /!s/^/$feature: /"; else "$1"; fi
			exit "$failed"
		) || failed=1
	done
}

case "$1" in
setup)
	# the second internet line, whose cable network.sh makes, and the keys of the VPN
	umask 077
	server=$(wg genkey) client=$(wg genkey)
	uci -q batch <<-X
		set milkflint.vmtest=vmtest
		set milkflint.vmtest.server_key='$server'
		set milkflint.vmtest.server_public='$(echo "$server" | wg pubkey)'
		set milkflint.vmtest.client_key='$client'
		set milkflint.vmtest.client_public='$(echo "$client" | wg pubkey)'
		commit milkflint
		set network.wan.metric='10'
		set network.wanb=interface
		set network.wanb.device='isp0'
		set network.wanb.proto='static'
		set network.wanb.ipaddr='203.0.113.1/24'
		set network.wanb.gateway='203.0.113.2'
		set network.wanb.metric='20'
		set network.web=route
		set network.web.interface='wanb'
		set network.web.target='11.22.33.0/24'
		set network.web.gateway='203.0.113.2'
		commit network
	X
	zone=$(uci show firewall | sed -n "s/^\(firewall\.[^=]*\)\.name='wan'$/\1/p" | head -n 1)
	uci add_list "$zone.network=wanb"
	uci commit firewall
	sh ./network.sh
	/etc/init.d/network reload
	/etc/init.d/firewall reload >/dev/null 2>&1
	want "the client at home reaches the internet" '[ "$(seen_as)" = 203.0.113.1 ]'
	;;
on) each on ;;
check) sh ./network.sh; each check ;;
defaults) . ./defaults.sh ;;
mode) . ./mode.sh ;;
undo) . ./undo.sh ;;
*) exit 2 ;;
esac
exit "$failed"
