on() {
	uci -q batch <<-X
		set dhcp.@dnsmasq[0].noresolv='1'
		add_list dhcp.@dnsmasq[0].server='198.51.100.1'
		commit dhcp
	X
	/etc/init.d/dnsmasq restart
}
check() {
	is dhcp.@dnsmasq[0].server 198.51.100.1
	want "the router finds a name" "nslookup vm-test.example 127.0.0.1 | grep -q $WEB"
	want "a device at home finds a name" "at_home nslookup vm-test.example 192.168.1.1 | grep -q $WEB"
}
