on() {
	uci set upnpd.config.enabled=1
	uci commit upnpd
	rpc milkflint.upnp sync @.ok
}
check() {
	is upnpd.config.enabled 1
	want "it runs" 'running miniupnpd'
	want "it starts with the router" 'enabled miniupnpd'
}
