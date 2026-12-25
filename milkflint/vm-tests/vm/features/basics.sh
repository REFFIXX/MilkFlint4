# Pages: time lan ssh schedules
# Name, time zone, fixed address, SSH key, cron: what everybody has.
KEY='ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIB0000000000000000000000000000000000000000000 vm-test'
on() {
	uci -q batch <<-X
		set system.@system[0].hostname='VmFlint'
		set system.@system[0].zonename='Europe/Copenhagen'
		set system.@system[0].timezone='CET-1CEST,M3.5.0,M10.5.0/3'
		commit system
		set dhcp.vmnas=host
		set dhcp.vmnas.name='nas'
		set dhcp.vmnas.mac='02:11:22:33:44:55'
		set dhcp.vmnas.ip='192.168.1.55'
		set dhcp.vmnas.dns='1'
		commit dhcp
	X
	echo "$KEY" >>/etc/dropbear/authorized_keys
	echo '10 4 * * * /bin/true # vm-test' >>/etc/crontabs/root
	/etc/init.d/system reload
	/etc/init.d/dnsmasq reload
	/etc/init.d/cron restart
}
check() {
	want "the name of the router" '[ "$(cat /proc/sys/kernel/hostname)" = VmFlint ]'
	is system.@system[0].zonename Europe/Copenhagen
	want "a fixed address has its name" 'nslookup nas.lan 127.0.0.1 | grep -q 192.168.1.55'
	want "your SSH key" "grep -qF '$KEY' /etc/dropbear/authorized_keys"
	want "your cron job" 'grep -q "# vm-test" /etc/crontabs/root'
	never "a change that nobody confirmed before a power cut is gone" 'uci -q get network.vmundo'
	never "no settings file is empty" 'for f in $(find /etc/config -type f -size 0 ! -name "*apk-new"); do [ -s "/rom$f" ] || [ ! -e "/rom$f" ] && exit 0; done; exit 1'
	want "every settings file reads" 'for f in /etc/config/*; do uci -q show "${f##*/}" >/dev/null || exit 1; done'
}
