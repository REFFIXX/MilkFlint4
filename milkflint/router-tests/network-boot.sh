# Puts MilkFlint4 in OpenWrt, and starts OpenWrt. milkflint/ui/tests/router/router.ts starts this in
# a container. home-network has the map of the network around the router.
set -e
files=/milkflint

# After a restart all of it is there, and first-start settings must not run again.
[ ! -e /etc/init.d/home-network ] || exec /sbin/init

# The same places as in package/milkflint/milkflint-ui/Makefile. Every plugin is there, as on the
# router. Services and first-start settings are only those of the tested features, in $FEATURES.
mkdir -p /usr/libexec/milkflint /usr/share/nftables.d /var/lock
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
	[ ! -f $f/uci-defaults ] || cp $f/uci-defaults /etc/uci-defaults/91-milkflint-$id
	[ ! -d $f/nftables.d ] || cp -r $f/nftables.d/* /usr/share/nftables.d/
	[ ! -d $f/hotplug.d ] || cp -r $f/hotplug.d/* /etc/hotplug.d/
	[ -f $f/init ] || continue
	cp $f/init /etc/init.d/milkflint-$id
	chmod +x /etc/init.d/milkflint-$id
	# The image build does this too.
	/etc/init.d/milkflint-$id enable
done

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

cp /tests/home-network /etc/init.d/home-network
chmod +x /etc/init.d/home-network
/etc/init.d/home-network enable
exec /sbin/init
