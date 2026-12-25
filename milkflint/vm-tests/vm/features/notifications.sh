# Pages: weekly-report
# Alerts to a server that is inside the VM (network.sh), and the week that the
# router adds up. The last release has fewer alerts: new ones get their defaults.
on() {
	ubus call milkflint.notifications set '{"enabled":true,"server":"http://11.22.33.1/cgi-bin","topic":"ntfy","token":"","token_set":false,"new_device":true,"interface_down":false,"internet_down":true,"firmware":false,"attack":true,"weekly":true}' >/dev/null 2>&1
	# the last release does not know the new ones
	[ "$(rpc milkflint.notifications get @.enabled)" = true ] || ubus call milkflint.notifications set '{"enabled":true,"server":"http://11.22.33.1/cgi-bin","topic":"ntfy","token":"","token_set":false,"new_device":true,"interface_down":false}' >/dev/null
}
message() { grep -qF "$1" /tmp/isp/messages; }
check() {
	want "alerts are still on" '[ "$(rpc milkflint.notifications get @.enabled)" = true ]' 10
	want "a test message arrives" 'rpc milkflint.notifications test "{}" @.sent && message "ntfy connection is working"'
	want "the watch service runs" 'pgrep -f /usr/libexec/milkflint/watch'
	want "the report has this week" '[ "$(rpc milkflint.watch report @.week.start)" -gt 0 ]' 90

	# the first day, in which the router only learns, is over
	/etc/init.d/milkflint-watch stop
	ucode -e 'import * as w from "/usr/libexec/milkflint/watch.uc"; let s = w.load(w.SAVED, time()); s.learn_until = 0; w.save(w.SAVED, s);'
	rm -f /tmp/milkflint/watch.json
	/etc/init.d/milkflint-watch start
	mac=$(printf '02:77:%02x:%02x:%02x:01' $((RANDOM % 256)) $((RANDOM % 256)) $((RANDOM % 256)))
	want "it has started again" '[ -d /tmp/milkflint/watch-events ] && pgrep -f /usr/libexec/milkflint/watch'
	ACTION=add MACADDR=$mac IPADDR=192.168.1.99 HOSTNAME=vm-phone sh /etc/hotplug.d/dhcp/95-milkflint-notifications
	want "a new device gives a message" "message $mac"
	want "and is in the report" "ubus call milkflint.watch report | grep -q $mac" 30
	before=$(grep -cF "$mac" /tmp/isp/messages)
	ACTION=add MACADDR=$mac IPADDR=192.168.1.99 HOSTNAME=vm-phone sh /etc/hotplug.d/dhcp/95-milkflint-notifications
	sleep 15
	now=$(grep -cF "$mac" /tmp/isp/messages)
	want "but only the first time" "[ $now = $before ]" 2
}
