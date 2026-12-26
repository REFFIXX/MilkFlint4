on() {
	for ap in $(uci show wireless | sed -n 's/^wireless\.\(default_[^.=]*\)=wifi-iface$/\1/p'); do
		uci -q batch <<-X
			set wireless.$ap.ieee80211r='1'
			set wireless.$ap.ieee80211k='1'
			set wireless.$ap.bss_transition='1'
			set wireless.$ap.ft_over_ds='0'
		X
	done
	uci -q batch <<-X
		commit wireless
		set milkflint.roaming=roaming
		set milkflint.roaming.apply_all='1'
		commit milkflint
		set usteer.@usteer[0].enabled='1'
		set usteer.@usteer[0].aggressiveness='1'
		set usteer.@usteer[0].roam_scan_snr='-75'
		set usteer.@usteer[0].signal_diff_threshold='10'
		set usteer.@usteer[0].roam_scan_timeout='60000'
		commit usteer
	X
	rpc milkflint.roaming reload @.reloaded
}
check() {
	is milkflint.roaming.apply_all 1
	want "the networks announce fast roaming" 'grep -hqE "^mobility_domain=[0-9a-f]{4}$" /var/run/hostapd-*.conf' 90
	want "the router helps devices to move" 'running usteerd'
	want "a weak device is asked to move, without a deadline" '[ "$(ubus call usteer get_config | jsonfilter -e @.aggressiveness -e @.roam_scan_snr | tr "\n" " ")" = "1 -75 " ]' 20
}
