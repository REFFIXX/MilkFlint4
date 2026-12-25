# The world around the router, inside the VM: two devices at home (network
# namespaces "home" and "laptop", on the LAN bridge) and an internet provider ("isp", behind
# the second internet line wanb) with a web server, a DNS server, and a
# WireGuard server. Nothing here needs the real internet. After each start.
. /tmp/vm/lib.sh

# again: all of it new, as after a restart
if [ "$1" = again ]; then
	for name in home laptop isp; do
		for pid in $(ip netns pids $name 2>/dev/null); do kill "$pid"; done
	done
	sleep 1
	ip link del home0 2>/dev/null
	ip link del laptop0 2>/dev/null
	ip link del isp0 2>/dev/null
	ip netns del home 2>/dev/null
	ip netns del laptop 2>/dev/null
	ip netns del isp 2>/dev/null
fi
ip netns list | grep -q '^isp' && exit 0
for name in home laptop isp; do ip netns add $name; ip -n $name link set lo up; done

# NAME MAC ADDRESS: a device at home
device() {
	ip link add ${1}0 type veth peer name eth0 netns $1
	ip -n $1 link set eth0 address $2
	ip link set ${1}0 up master br-lan
	ip -n $1 link set eth0 up
	ip -n $1 addr add $3/24 dev eth0
	ip -n $1 route add default via 192.168.1.1
}
device home $HOME_MAC $HOME_IP
device laptop $LAPTOP_MAC 192.168.1.51
mkdir -p /etc/netns/home /tmp/isp/cgi-bin
echo "nameserver 192.168.1.1" >/etc/netns/home/resolv.conf

ip link add isp0 type veth peer name eth0 netns isp
ip -n isp addr add 203.0.113.2/24 dev eth0
ip -n isp link set eth0 up
for address in $WEB 11.22.33.66; do ip -n isp addr add $address/32 dev lo; done
ip netns exec isp sysctl -qw net.ipv4.ip_forward=1
ip link set isp0 up
printf '#!/bin/sh\nprintf "Content-Type: text/plain\\r\\n\\r\\n$REMOTE_ADDR"\n' >/tmp/isp/cgi-bin/ip
dd if=/dev/zero of=/tmp/isp/big bs=1M count=4 2>/dev/null
ln -sf /tmp/isp/big /www/vm-big
# an ntfy server: it keeps each message
printf '#!/bin/sh\n{ echo "== $HTTP_TITLE"; cat; echo; } >>/tmp/isp/messages\nprintf "Content-Type: text/plain\\r\\n\\r\\nok"\n' >/tmp/isp/cgi-bin/ntfy
touch /tmp/isp/messages
# a speed test (sqm.sh)
printf '#!/bin/sh\nprintf "Content-Type: application/octet-stream\\r\\n\\r\\n"\ncat /tmp/isp/big\n' >/tmp/isp/cgi-bin/__down
printf '#!/bin/sh\ncat >/dev/null\nprintf "Content-Type: text/plain\\r\\n\\r\\nok"\n' >/tmp/isp/cgi-bin/__up
chmod 755 /tmp/isp/cgi-bin /tmp/isp/cgi-bin/*
chmod 644 /tmp/isp/big
ip netns exec isp uhttpd -p 0.0.0.0:80 -h /tmp/isp -x /cgi-bin
ip netns exec isp dnsmasq --conf-file=/dev/null --port=53 --no-resolv --no-hosts --user=root \
	--pid-file=/tmp/isp/dns.pid --listen-address=$WEB --bind-interfaces --address=/#/$WEB --address=/#/2600::1

# the key is in a setting, so that the server is the same one after an upgrade
if [ -n "$(uci -q get milkflint.vmtest.server_key)" ]; then
	uci -q get milkflint.vmtest.server_key >/tmp/isp/key
	ip -n isp link add wg0 type wireguard
	ip netns exec isp wg set wg0 listen-port 51820 private-key /tmp/isp/key \
		peer "$(uci get milkflint.vmtest.client_public)" allowed-ips 10.77.0.2/32
	ip -n isp addr add 10.77.0.1/24 dev wg0
	ip -n isp link set wg0 up
fi
