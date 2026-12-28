#!/bin/sh
# Calls the real Firewall Log plugin with a stand-in for the log program. run-plugins.sh starts this
# in a container after plugins.sh, so ubusd and rpcd run already.
failed=0
watch=/usr/sbin/infra-port-watch
# expect NAME ZONE_FOUND ANSWER-OF-THE-PROGRAM
expect() {
	printf "#!/bin/sh\ncat <<'A'\n%s\nA\n" "$3" >$watch
	chmod 755 $watch
	got=$(ubus call milkflint.firewalllog status | jsonfilter -e @.zone_found)
	[ "$got" = "$2" ] && { echo "ok - $1"; return; }
	failed=1
	echo "not ok - $1: got '$got', not '$2'"
}

expect "the WAN zone is there" true '{"enabled":true,"mode":"verdict","zone_found":true,"installed":true}'
expect "the WAN zone is not there" false '{"enabled":true,"mode":"verdict","zone_found":false,"installed":false}'
expect "an answer that stopped halfway says nothing of the zone" true '{"enabled":true,"mode":"verdict","redirects":['
expect "probe mode does not look for the zone" true '{"enabled":true,"mode":"probe","zone_found":false,"installed":false}'
rm -f $watch
exit "$failed"
