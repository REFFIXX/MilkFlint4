# A speed limit and an icon for one device, as its page saves them.
on() {
	uci -q batch <<-X
		set milkflint.limit_021122334450=device_limit
		set milkflint.limit_021122334450.mac='$HOME_MAC'
		set milkflint.limit_021122334450.down='8000'
		set milkflint.limit_021122334450.up='8000'
		set milkflint.icon_021122334450=device_icon
		set milkflint.icon_021122334450.mac='$HOME_MAC'
		set milkflint.icon_021122334450.icon='tv'
		commit milkflint
	X
	[ -x /etc/init.d/milkflint-device-limits ] && /etc/init.d/milkflint-device-limits restart
	rpc milkflint.sqm sync @.enabled
}
# bytes a second, and 0 if it failed
down() { at_home curl -s -m 20 -o /dev/null -w '%{speed_download}' "http://$WEB/big" | cut -d . -f 1; }
up() { at_home curl -s -m 20 -o /dev/null -w '%{speed_upload}' --data-binary @/tmp/isp/big "http://$WEB/cgi-bin/__up" | cut -d . -f 1; }
check() {
	# the cable to the home client is new after each start (network.sh)
	/etc/init.d/milkflint-device-limits restart
	is milkflint.limit_021122334450.down 8000
	is milkflint.icon_021122334450.icon tv
	want "the ports have the limit" 'tc filter show dev home0 egress | grep -q "rate 8Mbit" && tc filter show dev home0 ingress | grep -q "rate 8Mbit"' 10
	want "its downloads keep to 8 Mbit/s" 'n=$(down); echo "$n bytes/s"; [ "$n" -gt 600000 ] && [ "$n" -lt 1250000 ]'
	want "its uploads keep to 8 Mbit/s" 'n=$(up); echo "$n bytes/s"; [ "$n" -gt 600000 ] && [ "$n" -lt 1250000 ]'
	want "the router's own page is not limited" 'n=$(at_home curl -s -o /dev/null -w "%{speed_download}" http://192.168.1.1/vm-big | cut -d . -f 1); echo "$n bytes/s"; [ "$n" -gt 6000000 ]'
}
