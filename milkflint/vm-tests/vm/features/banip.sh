on() {
	uci set banip.global.ban_enabled=1
	uci commit banip
	echo '198.51.100.66 # vm-test' >>/etc/banip/banip.blocklist
	/etc/init.d/banip enable
	/etc/init.d/banip start
	/etc/init.d/milkflint-banip restart
}
check() {
	is banip.global.ban_enabled 1
	want "it starts with the router" 'enabled banip'
	want "its rules are loaded" 'nft list table inet banIP' 120
	want "an address on your blocklist is blocked" 'nft list set inet banIP blocklist.v4 | grep -q 198.51.100.66' 90
	want "the monitor runs" 'pgrep -f banip-monitor'
	want "and the page says that it is on" '[ -n "$(rpc milkflint.banip status @)" ]'
	never "a device at home cannot open the blocked address" 'at_home curl -s -m 4 http://198.51.100.66/cgi-bin/ip | grep -q .'
	want "but it can open others" 'seen_as | grep -q .'
}
