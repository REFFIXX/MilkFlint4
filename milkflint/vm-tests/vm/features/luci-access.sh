on() { rpc milkflint.luci enable '{"minutes":0}' @.enabled; }
check() {
	is milkflint.luci.access 1
	want "LuCI opens" 'curl -s -m 10 http://192.168.1.1/cgi-bin/luci/ | grep -qi luci'
}
