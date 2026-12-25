# For the scripts in this folder, which run on the router in the VM.

feature=router
# the last release does not have the newest features: do not wait long for them (run.py)
[ "$2" != old ] || patience=8
failed=0

ok() { echo "ok - $feature: $1"; }
not_ok() {
	echo "not ok - $feature: $1"
	failed=1
}

# want TEXT COMMAND [SECONDS]: the command has to succeed within that time. A
# service needs some seconds after a start, so it is tried again.
want() {
	local left=${patience:-${3:-60}}
	while ! (eval "$2") >/dev/null 2>&1; do
		left=$((left - 2))
		if [ "$left" -le 0 ]; then
			not_ok "$1"
			(eval "$2") 2>&1 | tail -n 4 | sed 's/^/    /'
			return 0
		fi
		sleep 2
	done
	ok "$1"
}

# never TEXT COMMAND: the command has to fail
never() {
	if (eval "$2") >/dev/null 2>&1; then not_ok "$1"; else ok "$1"; fi
}

# is OPTION VALUE: the setting still has this value
is() {
	local now
	now=$(uci -q get "$1")
	if [ "$now" = "$2" ]; then ok "$1 is kept"; else not_ok "$1 is '$now' and not '$2'"; fi
}

# rpc OBJECT METHOD [ARGUMENTS] FILTER: one value of the answer, as the page reads it
rpc() {
	if [ $# = 3 ]; then
		ubus -t 60 call "$1" "$2" | jsonfilter -e "$3"
	else
		ubus -t 60 call "$1" "$2" "$3" | jsonfilter -e "$4"
	fi
}

running() { pidof "$1" >/dev/null; }
enabled() { "/etc/init.d/$1" enabled; }

# The home client and the internet provider (network.sh)
HOME_IP=192.168.1.50
HOME_MAC=02:11:22:33:44:50
LAPTOP_MAC=02:11:22:33:44:51
# not a documentation address: DNS rebind protection refuses those
WEB=11.22.33.1
at_home() { ip netns exec home "$@"; }
# the address that a web server on the internet sees when the client opens it
seen_as() { ip netns exec "${1:-home}" curl -s -m 5 "http://$WEB/cgi-bin/ip"; }
