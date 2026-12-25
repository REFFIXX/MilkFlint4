on() {
	uci -q batch <<-X
		delete uhttpd.main.listen_https
		add_list uhttpd.main.listen_https='0.0.0.0:443'
		add_list uhttpd.main.listen_https='[::]:443'
		commit uhttpd
	X
	/etc/init.d/uhttpd restart
}
check() {
	want "the page opens over HTTPS" 'curl -sk -m 8 https://192.168.1.1/ | grep -qi milkflint'
	# a new certificate would give each browser a new warning
	now=$(sha256sum /etc/uhttpd.crt | cut -d ' ' -f 1)
	[ -n "$(uci -q get milkflint.vmtest.cert)" ] || { uci set milkflint.vmtest.cert="$now"; uci commit milkflint; }
	is milkflint.vmtest.cert "$now"
}
