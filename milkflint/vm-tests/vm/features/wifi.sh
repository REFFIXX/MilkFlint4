# The radios exist only in the kernel, but netifd, hostapd, and the settings are real.
radios() { uci show wireless | sed -n 's/^wireless\.\([^.=]*\)=wifi-device$/\1/p'; }
on() {
	want "the router finds the radios" '[ -n "$(radios)" ]'
	for radio in $(radios); do
		uci -q batch <<-X
			set wireless.$radio.disabled='0'
			set wireless.default_$radio.disabled='0'
			set wireless.default_$radio.ssid='VM $radio'
			set wireless.default_$radio.encryption='sae-mixed'
			set wireless.default_$radio.key='vm-test-1234'
		X
	done
	# the band of a radio that can run on more than one
	uci -q batch <<-X
		set wireless.$(radios | head -n 1).band='2g'
		set wireless.$(radios | head -n 1).channel='auto'
		set wireless.$(radios | head -n 1).htmode='HE20'
	X
	uci commit wireless
	wifi reload
}
check() {
	is "wireless.$(radios | head -n 1).band" 2g
	for radio in $(radios); do
		is "wireless.default_$radio.ssid" "VM $radio"
		want "VM $radio is on the air" "iw dev | grep -q 'ssid VM $radio'" 90
	done
	never "no radio failed to start" 'ubus call network.wireless status | grep -q "\"retry_setup_failed\": true"'
}
