# A site that a person blocks. It needs AdGuard Home, which adguardhome.sh turns on.
on() { rpc milkflint.contentfilter quick_block '{"domain":"blocked.example"}' @.ok; }
check() {
	is milkflint.contentfilter.block_domain blocked.example
	never "a device at home cannot find the blocked site" "sleep 5; at_home nslookup blocked.example 192.168.1.1 | grep -q $WEB"
	want "but it finds others" "at_home nslookup allowed.example 192.168.1.1 | grep -q $WEB"
}
