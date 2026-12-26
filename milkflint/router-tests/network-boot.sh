# Puts MilkFlint4 in OpenWrt, and starts OpenWrt. milkflint/ui/tests/router/router.ts starts this in
# a container. home-network has the map of the network around the router.
set -e

# After a restart all of it is there, and first-start settings must not run again.
[ ! -e /etc/init.d/home-network ] || exec /sbin/init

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

# A new router has this on, but Docker's kernel on a Mac has no flow offloading, and the firewall then
# does not load. First start keeps a choice that is already there.
uci set firewall.@defaults[0].flow_offloading=0
uci commit firewall

cp /repo/milkflint/router-tests/home-network /etc/init.d/home-network
chmod +x /etc/init.d/home-network

# /mnt is the router's own disk, without what is mounted on it, such as this checkout: the image
# build also cleans up. It uses tools of the build system to unpack the postinst scripts of other
# packages. Those ran already, so "No such file" about staging_dir is not a fault.
mount --bind / /mnt
make -C /repo/package/milkflint/milkflint-ui install ROOT=/mnt \
	TOPDIR=/repo INCLUDE_DIR=/repo/milkflint/router-tests CONFIG_USE_APK=y
umount /mnt
exec /sbin/init
