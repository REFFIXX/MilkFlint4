# Two lines. The addresses it pings are inside the VM, and the internet of
# network.sh is behind wanb, so that one goes first.
on() {
	uci -q batch <<-X
		set mwan3.wan.enabled='1'
		delete mwan3.wan.track_ip
		add_list mwan3.wan.track_ip='10.0.2.2'
		set mwan3.wan.reliability='1'
		set mwan3.wanb=interface
		set mwan3.wanb.enabled='1'
		set mwan3.wanb.family='ipv4'
		add_list mwan3.wanb.track_ip='203.0.113.2'
		set mwan3.wanb.reliability='1'
		set mwan3.wanb.initial_state='online'
		set mwan3.https.use_policy='wanb_wan'
		set mwan3.default_rule_v4.use_policy='wanb_wan'
		commit mwan3
	X
	rpc milkflint.mwan3 control '{"action":"enable"}' @.ok
}
check() {
	want "it starts with the router" 'enabled mwan3'
	want "both lines are up" '[ "$(rpc mwan3 status @.interfaces.wan.status)" = online ] && [ "$(rpc mwan3 status @.interfaces.wanb.status)" = online ]' 120
	never "a line that comes up leaves the VPN its rules" 'ifup wanb; sleep 12; ! ip rule | grep -q "^901:"'
}
