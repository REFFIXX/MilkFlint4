# A phone outside that comes home through WireGuard (remote-access/model.ts, wanted).
on() {
	umask 077
	server=$(wg genkey) phone=$(wg genkey)
	uci -q batch <<-X
		set milkflint.vmtest.phone_key='$phone'
		set milkflint.vmtest.home_public='$(echo "$server" | wg pubkey)'
		set milkflint.remote_access=remote_access
		set milkflint.remote_access.endpoint='203.0.113.1'
		commit milkflint
		set network.wg_in=interface
		set network.wg_in.proto='wireguard'
		set network.wg_in.private_key='$server'
		set network.wg_in.listen_port='51830'
		add_list network.wg_in.addresses='10.78.0.1/24'
		set network.wg_in_vm=wireguard_wg_in
		set network.wg_in_vm.description='Phone'
		set network.wg_in_vm.public_key='$(echo "$phone" | wg pubkey)'
		add_list network.wg_in_vm.allowed_ips='10.78.0.2/32'
		commit network
		set firewall.wg_in=zone
		set firewall.wg_in.name='wg_in'
		add_list firewall.wg_in.network='wg_in'
		set firewall.wg_in.input='REJECT'
		set firewall.wg_in.output='ACCEPT'
		set firewall.wg_in.forward='REJECT'
		set firewall.wg_in.mtu_fix='1'
		set firewall.wg_in_port=rule
		set firewall.wg_in_port.name='Allow-WireGuard-Remote-Access'
		set firewall.wg_in_port.src='wan'
		set firewall.wg_in_port.proto='udp'
		set firewall.wg_in_port.dest_port='51830'
		set firewall.wg_in_port.target='ACCEPT'
		set firewall.wg_in_dns=rule
		set firewall.wg_in_dns.name='Allow-DNS-Remote-Access'
		set firewall.wg_in_dns.src='wg_in'
		add_list firewall.wg_in_dns.proto='tcp'
		add_list firewall.wg_in_dns.proto='udp'
		set firewall.wg_in_dns.dest_port='53'
		set firewall.wg_in_dns.target='ACCEPT'
		set firewall.wg_in_lan=forwarding
		set firewall.wg_in_lan.src='wg_in'
		set firewall.wg_in_lan.dest='lan'
		commit firewall
	X
	/etc/init.d/network reload
	/etc/init.d/firewall reload
}
phone() { ip netns exec isp "$@"; }
check() {
	if ! ip -n isp link show wgphone >/dev/null 2>&1; then
		(umask 077; uci get milkflint.vmtest.phone_key >/tmp/isp/phone)
		ip -n isp link add wgphone type wireguard
		phone wg set wgphone private-key /tmp/isp/phone peer "$(uci get milkflint.vmtest.home_public)" \
			endpoint 203.0.113.1:51830 allowed-ips 10.78.0.0/24,192.168.1.0/24
		ip -n isp addr add 10.78.0.2/24 dev wgphone
		ip -n isp link set wgphone up
		ip -n isp route add 192.168.1.0/24 dev wgphone
	fi
	want "a phone outside reaches a device at home" "phone ping -c 1 -W 2 $HOME_IP"
	want "and the DNS of the router" "phone nslookup phone.example 10.78.0.1 | grep -q $WEB"
	never "but not the router's page" 'phone curl -s -m 4 http://10.78.0.1/'
}
