# One person whose device is always off the internet, as the page saves it.
on() {
	uci -q batch <<-X
		set milkflint.devctl_vm1=person
		set milkflint.devctl_vm1.name='Kid'
		add_list milkflint.devctl_vm1.device='02:11:22:33:44:99'
		commit milkflint
		set firewall.devctl_vm1_always=rule
		set firewall.devctl_vm1_always.name='Kid: always off'
		set firewall.devctl_vm1_always.src='*'
		set firewall.devctl_vm1_always.dest='wan'
		add_list firewall.devctl_vm1_always.src_mac='02:11:22:33:44:99'
		set firewall.devctl_vm1_always.proto='all'
		set firewall.devctl_vm1_always.target='REJECT'
		commit firewall
	X
	sh /etc/uci-defaults/91-milkflint-device-control 2>/dev/null || sh /rom/etc/uci-defaults/91-milkflint-device-control
	/etc/init.d/firewall reload
}
check() {
	is milkflint.devctl_vm1.name Kid
	want "its rule is in the firewall" 'nft list chain inet fw4 forward | grep -qi "02:11:22:33:44:99" || nft list table inet fw4 | grep -qi "02:11:22:33:44:99"'
	want "the page can pause a device" '[ "$(rpc milkflint.devicecontrol status @.ready)" = true ]'
	want "its service runs" 'pgrep -f /usr/libexec/milkflint/device-control'
}
