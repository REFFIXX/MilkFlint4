on() {
	uci -q batch <<-X
		set firewall.vmweb=redirect
		set firewall.vmweb.name='web'
		set firewall.vmweb.src='wan'
		set firewall.vmweb.src_dport='8443'
		set firewall.vmweb.dest='lan'
		set firewall.vmweb.dest_ip='192.168.1.50'
		set firewall.vmweb.dest_port='8443'
		add_list firewall.vmweb.proto='tcp'
		set firewall.vmweb.target='DNAT'
		commit firewall
	X
	/etc/init.d/firewall reload
}
check() {
	is firewall.vmweb.src_dport 8443
	at_home sh -c 'pidof -s uhttpd-home || uhttpd -p 192.168.1.50:8443 -h /tmp/isp -x /cgi-bin' >/dev/null 2>&1
	want "the internet reaches the server at home" 'ip netns exec isp curl -s -m 5 http://203.0.113.1:8443/cgi-bin/ip | grep -q 203.0.113.2'
	never "and no other port of the router" 'ip netns exec isp curl -s -m 4 http://203.0.113.1/'
}
