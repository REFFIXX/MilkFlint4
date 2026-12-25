on() {
	uci set infra-port-watch.main.enabled=1
	uci commit infra-port-watch
	rpc milkflint.firewalllog sync @.enabled
}
check() {
	is infra-port-watch.main.enabled 1
	want "the watch starts with the router" 'enabled infra-port-watch'
	want "the history starts with the router" 'enabled log-viewer-history'
}
