on() {
	for ap in $(uci show wireless | sed -n 's/^wireless\.\(default_[^.=]*\)=wifi-iface$/\1/p'); do
		uci -q batch <<-X
			set wireless.$ap.ieee80211r='1'
			set wireless.$ap.ieee80211k='1'
			set wireless.$ap.bss_transition='1'
			set wireless.$ap.mobility_domain='4f57'
			set wireless.$ap.ft_over_ds='0'
		X
	done
	uci -q batch <<-X
		commit wireless
		set milkflint.roaming=roaming
		set milkflint.roaming.apply_all='1'
		commit milkflint
		set usteer.@usteer[0].enabled='1'
		commit usteer
	X
	rpc milkflint.roaming reload @.reloaded
}
check() {
	is milkflint.roaming.apply_all 1
	want "the networks announce fast roaming" 'grep -hq "^mobility_domain=4f57" /var/run/hostapd-*.conf' 90
	want "the router helps devices to move" 'running usteerd'
}
