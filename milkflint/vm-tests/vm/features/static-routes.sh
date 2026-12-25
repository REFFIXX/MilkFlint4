on() {
	uci -q batch <<-X
		set network.vmroute=route
		set network.vmroute.interface='lan'
		set network.vmroute.target='10.99.0.0/24'
		set network.vmroute.gateway='192.168.1.50'
		commit network
	X
	/etc/init.d/network reload
}
check() { want "the route is there" 'ip route | grep -q "^10.99.0.0/24 via 192.168.1.50 dev br-lan"'; }
