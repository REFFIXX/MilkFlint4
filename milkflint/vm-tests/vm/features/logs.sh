on() {
	uci -q batch <<-X
		set milkflint.logs=logs
		set milkflint.logs.persist='1'
		set milkflint.logs.dns='1'
		commit milkflint
		set dhcp.@dnsmasq[0].logqueries='1'
		commit dhcp
	X
	/etc/init.d/milkflint-logs restart
	/etc/init.d/dnsmasq restart
}
check() {
	is milkflint.logs.persist 1
	want "the keeper runs" 'pgrep -f /usr/libexec/milkflint/logs-keeper'
	want "the page shows the system log" "logger vm-test-line; sleep 1; ubus call milkflint.logs read '{\"kind\":\"system\",\"lines\":500}' | grep -q vm-test-line"
	want "the page shows a DNS lookup" "at_home nslookup logged.example 192.168.1.1; nslookup logged.example 127.0.0.1; sleep 1; ubus call milkflint.logs read '{\"kind\":\"dns\",\"lines\":500}' | grep -q logged.example"
}
