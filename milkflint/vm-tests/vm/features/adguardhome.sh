on() { rpc milkflint.adguardhome setup '{"router_login":true}' @.ok; }
check() {
	is adguardhome.config.enabled 1
	want "it runs" 'running AdGuardHome'
	want "it starts with the router" 'enabled adguardhome'
	want "a device at home gets its answers" "nft list table inet milkflint_adguardhome && at_home nslookup test.example 192.168.1.1 | grep -q $WEB" 90
}
