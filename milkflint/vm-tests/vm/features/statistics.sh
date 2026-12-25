# Pages: data-statistics traffic-flow
# What counts and records by itself, from the first start.
check() {
	want "Data Usage counts" 'running nlbwmon && enabled nlbwmon'
	want "Live Traffic sees the connection of a device" "at_home curl -s -m 5 http://$WEB/cgi-bin/ip; conntrack=\$(cat /proc/net/nf_conntrack); echo \"\$conntrack\" | grep -q 'src=$HOME_IP'"
}
