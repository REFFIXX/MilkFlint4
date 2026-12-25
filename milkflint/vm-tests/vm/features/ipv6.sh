# Private IPv6 addresses at home, with the router's own adverts.
on() {
	uci -q batch <<-X
		set network.globals.ula_prefix='fd77:77:77::/48'
		commit network
		set dhcp.lan.ra='server'
		set dhcp.lan.dhcpv6='server'
		commit dhcp
	X
	/etc/init.d/network reload
	/etc/init.d/odhcpd restart
}
check() {
	is network.globals.ula_prefix fd77:77:77::/48
	want "the router has its address" 'ip -6 addr show br-lan | grep -q "fd77:77:77:"'
	want "a device at home gets one" 'at_home ip -6 addr show eth0 | grep -q "fd77:77:77:"' 90
}
