# Send Through a VPN for one device at home (laptop), with the kill switch: the
# sections that the page writes (vpn-client/model.ts, wanted).
on() {
	uci -q batch <<-X
		set network.wg_out=interface
		set network.wg_out.proto='wireguard'
		set network.wg_out.private_key='$(uci get milkflint.vmtest.client_key)'
		add_list network.wg_out.addresses='10.77.0.2/32'
		set network.wg_out.ip4table='2100'
		set network.wg_out.ip6table='2100'
		set network.wg_out_server=wireguard_wg_out
		set network.wg_out_server.public_key='$(uci get milkflint.vmtest.server_public)'
		set network.wg_out_server.endpoint_host='203.0.113.2'
		set network.wg_out_server.endpoint_port='51820'
		add_list network.wg_out_server.allowed_ips='0.0.0.0/0'
		add_list network.wg_out_server.allowed_ips='::/0'
		set network.wg_out_server.route_allowed_ips='1'
		set network.wg_out_server.persistent_keepalive='5'
		set network.wg_out_main=rule
		set network.wg_out_main.mark='0x10000000/0xf0000000'
		set network.wg_out_main.lookup='main'
		set network.wg_out_main.suppress_prefixlength='0'
		set network.wg_out_main.priority='900'
		set network.wg_out_via=rule
		set network.wg_out_via.mark='0x10000000/0xf0000000'
		set network.wg_out_via.lookup='2100'
		set network.wg_out_via.priority='901'
		set network.wg_out_kill=rule
		set network.wg_out_kill.mark='0x10000000/0xf0000000'
		set network.wg_out_kill.action='unreachable'
		set network.wg_out_kill.priority='902'
		commit network
		set firewall.wg_out=zone
		set firewall.wg_out.name='wg_out'
		add_list firewall.wg_out.network='wg_out'
		set firewall.wg_out.input='REJECT'
		set firewall.wg_out.output='ACCEPT'
		set firewall.wg_out.forward='REJECT'
		set firewall.wg_out.masq='1'
		set firewall.wg_out.mtu_fix='1'
		set firewall.wg_out_lan=forwarding
		set firewall.wg_out_lan.src='lan'
		set firewall.wg_out_lan.dest='wg_out'
		set firewall.wg_out_mark_lan=rule
		set firewall.wg_out_mark_lan.name='Mark-VPN-Home'
		set firewall.wg_out_mark_lan.src='lan'
		add_list firewall.wg_out_mark_lan.src_mac='$LAPTOP_MAC'
		set firewall.wg_out_mark_lan.dest='*'
		set firewall.wg_out_mark_lan.proto='all'
		set firewall.wg_out_mark_lan.family='any'
		set firewall.wg_out_mark_lan.target='MARK'
		set firewall.wg_out_mark_lan.set_xmark='0x10000000/0xf0000000'
		commit firewall
	X
	# the web server is on a route of its own, which the first rule prefers to the tunnel
	uci -q delete network.web
	uci commit network
	sh /tmp/vm/network.sh again
	/etc/init.d/network reload
	/etc/init.d/firewall reload
}
# tunnel ENDPOINT: as after a start, nothing sent yet and no keepalive. Then what
# the router does every 30 seconds: is the server gone?
tunnel() {
	key=$(uci get network.wg_out_server.public_key)
	wg set wg_out peer "$key" remove
	wg set wg_out peer "$key" endpoint "$1" allowed-ips 0.0.0.0/0,::/0
	ucode -e 'import * as d from "/usr/libexec/milkflint/vpn-dead.uc"; d.check();'
}
check() {
	want "the server answers" '[ "$(($(date +%s) - $(wg show wg_out latest-handshakes | cut -f 2)))" -lt 180 ]' 90
	want "its rules are there" 'ip rule | grep -q "^901:.*2100"'
	want "the laptop goes out through it" '[ "$(seen_as laptop)" = 10.77.0.2 ]' 90
	want "and the other device does not" '[ "$(seen_as)" = 203.0.113.1 ]'
	# the tunnel goes away: nothing may leave another way
	ip link set wg_out down
	never "kill switch: without the tunnel nothing goes out" 'seen_as laptop | grep -q .'
	ifup wg_out
	want "and it works again" '[ "$(seen_as laptop)" = 10.77.0.2 ]' 90
	# without the kill switch, only a server that is gone lets the laptop go around the VPN
	uci set network.wg_out_kill.disabled=1
	tunnel 203.0.113.2:51820
	want "a VPN that nobody used for a while is not taken for dead" '[ "$(seen_as laptop)" = 10.77.0.2 ]'
	tunnel 203.0.113.9:51820
	want "a server that is gone is, without the kill switch" '[ "$(seen_as laptop)" = 203.0.113.1 ]'
	uci revert network.wg_out_kill
	ifup wg_out
	want "and back into the VPN" '[ "$(seen_as laptop)" = 10.77.0.2 ]' 90
}
