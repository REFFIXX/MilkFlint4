on() { rpc milkflint.tuning apply '{"flow":false,"flowHw":false,"steering":"1","conntrackSetting":"77777","setConntrack":true}' @.conntrackMax; }
check() {
	is network.@globals[0].packet_steering 1
	want "the limit of connections is set" '[ "$(cat /proc/sys/net/netfilter/nf_conntrack_max)" = 77777 ]'
}
