# Puts MilkFlint4 in OpenWrt, makes a small network around it, and starts OpenWrt.
# milkflint/ui/tests/router/router.ts starts this in a container.
#
#   phone  02:00:00:00:00:01  192.168.1.101 --+
#   laptop 02:00:00:00:00:02  192.168.1.102 --+-- br-lan [router] wan0 -- internet
#
# Each device is a network namespace. The internet is one too: 203.0.113.1 is the
# provider, and 198.51.100.80 is a web server. None of it leaves the container.
set -e
files=/milkflint

# The same places as in package/milkflint/milkflint-ui/Makefile. Every plugin is there, as on the
# router. Services and first-start settings are only those of the tested features, in $FEATURES.
mkdir -p /usr/libexec/milkflint /usr/share/nftables.d
cp $files/rpcd.uc /usr/share/rpcd/ucode/milkflint
cp $files/acl.json /usr/share/rpcd/acl.d/milkflint-ui.json
for f in $files/features/*/; do
	id=$(basename $f)
	[ ! -f $f/rpcd.uc ] || cp $f/rpcd.uc /usr/share/rpcd/ucode/milkflint-$id
	[ ! -f $f/acl.json ] || cp $f/acl.json /usr/share/rpcd/acl.d/milkflint-$id.json
	[ ! -d $f/bin ] || cp $f/bin/* /usr/libexec/milkflint/
done
chmod +x /usr/libexec/milkflint/*
for id in $FEATURES; do
	f=$files/features/$id
	[ ! -f $f/init ] || install -m 755 $f/init /etc/init.d/milkflint-$id
	[ ! -f $f/uci-defaults ] || install -m 755 $f/uci-defaults /etc/uci-defaults/91-milkflint-$id
	[ ! -d $f/nftables.d ] || cp -r $f/nftables.d/* /usr/share/nftables.d/
	[ ! -d $f/hotplug.d ] || cp -r $f/hotplug.d/* /etc/hotplug.d/
done

mkdir -p /var/run/netns
for n in phone laptop internet; do
	ip netns add $n
	ip -n $n link set lo up
done
ip link add lan1 type veth peer name eth0 address 02:00:00:00:00:01 netns phone
ip link add lan2 type veth peer name eth0 address 02:00:00:00:00:02 netns laptop
ip link add wan0 type veth peer name eth0 netns internet
for n in phone laptop internet; do ip -n $n link set eth0 up; done
for d in 'phone 192.168.1.101' 'laptop 192.168.1.102'; do
	set -- $d
	ip -n $1 addr add $2/24 dev eth0
	ip -n $1 route add default via 192.168.1.1
done
ip -n internet addr add 203.0.113.1/24 dev eth0
ip -n internet addr add 198.51.100.80/32 dev lo

touch /etc/config/milkflint
cat >/etc/config/network <<-UCI
	config interface 'loopback'
		option device 'lo'
		option proto 'static'
		list ipaddr '127.0.0.1/8'

	config device
		option name 'br-lan'
		option type 'bridge'
		list ports 'lan1'
		list ports 'lan2'

	config interface 'lan'
		option device 'br-lan'
		option proto 'static'
		list ipaddr '192.168.1.1/24'

	config interface 'wan'
		option device 'wan0'
		option proto 'static'
		list ipaddr '203.0.113.2/24'
		option gateway '203.0.113.1'
UCI
exec /sbin/init
