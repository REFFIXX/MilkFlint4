on() {
	line=$(uci get network.wan.device)
	uci -q batch <<-X
		set sqm.vmwan=queue
		set sqm.vmwan.enabled='1'
		set sqm.vmwan.interface='$line'
		set sqm.vmwan.download='500000'
		set sqm.vmwan.upload='100000'
		set sqm.vmwan.qdisc='cake'
		set sqm.vmwan.script='piece_of_cake.qos'
		set sqm.vmwan.linklayer='none'
		commit sqm
	X
	rpc milkflint.sqm sync @.enabled
}
check() {
	is sqm.vmwan.enabled 1
	line=$(uci get sqm.vmwan.interface)
	want "it starts with the router" 'enabled sqm'
	want "uploads are shaped" "tc qdisc show dev $line root | grep -q cake"
	want "downloads are shaped" "tc qdisc show dev ifb4$line root | grep -q cake"
	never "hardware offload does not go around it" '[ "$(uci -q get firewall.@defaults[0].flow_offloading_hw)" = 1 ]'
	# measuring the line turns it off, and on again after
	[ -x /usr/libexec/milkflint/line-speed ] || return
	LINE_SPEED_URL=http://198.51.100.1/cgi-bin LINE_SPEED_PING=198.51.100.1 /usr/libexec/milkflint/line-speed
	want "the line is measured" '[ "$(rpc milkflint.sqm measured @.result.phase)" = done ] && [ "$(rpc milkflint.sqm measured @.result.up)" -gt 1000 ]' 2
	want "it is shaped again after" "tc qdisc show dev $line root | grep -q cake"
}
