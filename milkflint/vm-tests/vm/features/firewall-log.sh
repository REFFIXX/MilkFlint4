on() {
	uci set infra-port-watch.main.enabled=1
	uci commit infra-port-watch
	# a port forward may leave fields out: the status of the watch stopped at this one
	uci -q batch <<-U
		set firewall.vmfields=redirect
		set firewall.vmfields.src='wan'
		set firewall.vmfields.src_dport='4157'
		set firewall.vmfields.dest_ip='192.168.1.157'
		commit firewall
	U
	rpc milkflint.firewalllog sync @.enabled
}
check() {
	is infra-port-watch.main.enabled 1
	want "the watch starts with the router" 'enabled infra-port-watch'
	want "the history starts with the router" 'enabled log-viewer-history'
	want "the rules are in the firewall" 'nft list chain inet fw4 input_wan | grep -q INFRA_PORT_BLOCK'
	want "the page finds the WAN zone and the rules" '[ "$(rpc milkflint.firewalllog status @.zone_found)$(rpc milkflint.firewalllog status @.rules)" = truetrue ]'
}
