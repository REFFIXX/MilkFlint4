# A site and a category of apps that a person blocks. It needs AdGuard Home, which adguardhome.sh turns on.
on() {
	rpc milkflint.contentfilter quick_block '{"domain":"blocked.example"}' @.ok
	uci set milkflint.contentfilter.enabled=1
	uci add_list milkflint.contentfilter.category=social
	uci commit milkflint
	rpc milkflint.contentfilter sync @.ok
}
check() {
	is milkflint.contentfilter.block_domain blocked.example
	never "a device at home cannot find the blocked site" "sleep 5; at_home nslookup blocked.example 192.168.1.1 | grep -q $WEB"
	# AdGuard Home refuses all the apps for one name that it does not know
	want "AdGuard Home took the settings" '[ "$(rpc milkflint.contentfilter status "@.ready.sync.refused[*]")" = "" ] && rpc milkflint.contentfilter status @.ready.sync.synced_at' 90
	never "Social media blocks TikTok" "at_home nslookup www.tiktok.com 192.168.1.1 | grep -q $WEB"
	want "but it finds others" "at_home nslookup allowed.example 192.168.1.1 | grep -q $WEB"
}
