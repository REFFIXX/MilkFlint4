#!/bin/sh
# Calls the real Cloudflare Tunnel plugin. run-plugins.sh starts this in a
# container after plugins.sh, so ubusd and rpcd run already. The program, the
# init script and the log are stand-ins.
failed=0
# expect NAME WANT GOT
expect() {
	[ "$3" = "$2" ] && { echo "ok - $1"; return; }
	failed=1
	echo "not ok - $1: got '$3', not '$2'"
}
# ask FIELD METHOD [ARGUMENTS]
ask() {
	answer=$(ubus call milkflint.cloudflared "$2" ${3:+"$3"} 2>&1)
	echo "$answer" | jsonfilter -e "@.$1"
}

file=/etc/milkflint/cloudflared.token
id=11111111-2222-3333-4444-555555555555
encode() { ucode -e 'print(b64enc(ARGV[0]))' "$1"; }
token=$(encode "{\"a\":\"0123\",\"t\":\"$id\",\"s\":\"c2VjcmV0\"}")
other=$(encode "{\"a\":\"0123\",\"t\":\"$id\",\"s\":\"b3RoZXI=\"}")

rm -f "$file" /usr/bin/cloudflared /tmp/init-calls
printf '#!/bin/sh\necho "$1" >>/tmp/init-calls\n' >/etc/init.d/milkflint-cloudflared
chmod 755 /etc/init.d/milkflint-cloudflared

expect "it is off at first" off "$(ask state status)"
expect "it cannot turn on without the program" missing "$(ask refused set_enabled '{"enabled":true}')"
printf '#!/bin/sh\n' >/usr/bin/cloudflared
chmod 755 /usr/bin/cloudflared
expect "it cannot turn on without a token" no_token "$(ask refused set_enabled '{"enabled":true}')"

for bad in 'not a token' "$(encode '{"a":"0123"}')" "$(encode '["a","t","s"]')" "$token;reboot"; do
	expect "it refuses '$bad'" bad_token "$(ask refused set_token "{\"token\":\"$bad\"}")"
done
expect "a refused token is not saved" no "$([ -e "$file" ] && echo yes || echo no)"

expect "it saves a token" '' "$(ask refused set_token "{\"token\":\"$token\"}")"
case "$answer" in *"$token"* | *c2VjcmV0*) expect "the answer does not have the token" '' "$answer" ;; esac
expect "the file has the token" "$token" "$(cat "$file")"
expect "only root can read the file" -rw------- "$(ls -l "$file" | cut -c1-10)"
expect "only root can open the folder" drwx------ "$(ls -ld /etc/milkflint | cut -c1-10)"
expect "status says that a token is saved" true "$(ask has_token status)"
expect "status names the tunnel" "$id" "$(ask tunnel status)"
case "$answer" in *"$token"* | *c2VjcmV0*) expect "status does not have the token" '' "$answer" ;; esac
expect "saving a token does not start the tunnel" '' "$(cat /tmp/init-calls 2>/dev/null)"

expect "it turns on" true "$(ask enabled set_enabled '{"enabled":true}')"
expect "it starts the service" "enable restart" "$(xargs </tmp/init-calls)"
expect "the choice is saved" 1 "$(uci -q get milkflint.cloudflared.enabled)"

# the plugin reads the log only while the log service is on ubus: a stand-in
stand_in=
ubus list log >/dev/null 2>&1 || {
	ucode -e '
		import * as ubus from "ubus";
		import * as uloop from "uloop";
		uloop.init();
		const bus = ubus.connect();
		const log = bus.publish("log", {});
		uloop.run();
	' &
	stand_in=$!
	sleep 1
}
ubus list log >/dev/null || { echo "not ok - no log service to test with"; failed=1; }

# a log with an old error, a new one, and the advice that cloudflared adds
printf '#!/bin/sh\ncat /tmp/tunnel-log\n' >/tmp/logread
chmod 755 /tmp/logread
[ -e /tmp/logread.real ] || cp -P /sbin/logread /tmp/logread.real
rm -f /sbin/logread
cp /tmp/logread /sbin/logread
now=$(date -u +%Y-%m-%dT%H:%M:%SZ -d "@$(($(date +%s) + 5))")
echo "daemon.err cloudflared[1]: 2020-01-01T00:00:00Z ERR An old error" >/tmp/tunnel-log
expect "an error from before the token was saved is not shown" '' "$(ask error_text status)"
{
	echo "daemon.err cloudflared[1]: $now ERR Failed with $token connIndex=0"
	echo "daemon.err cloudflared[1]: $now ERR Please try the following things to diagnose this issue: event=0"
	echo "daemon.err cloudflared[1]: $now ERR   1. ensure that it works. event=0"
	echo "daemon.err cloudflared[1]: $now INF Retrying"
} >>/tmp/tunnel-log
expect "the last error is shown, without a token in it" "Failed with (token) connIndex=0" "$(ask error_text status)"
expect "a service that is on and does not run is stopped" stopped "$(ask state status)"
rm -f /sbin/logread
cp -P /tmp/logread.real /sbin/logread
# the real logread would wait for the stand-in to answer
[ -z "$stand_in" ] || { kill "$stand_in"; sleep 1; }

: >/tmp/init-calls
expect "a bad token leaves the saved one" bad_token "$(ask refused set_token '{"token":"x"}')"
expect "the saved token is as it was" "$token" "$(cat "$file")"
ask refused set_token "{\"token\":\"$other\"}" >/dev/null
expect "a new token replaces it" "$other" "$(cat "$file")"
expect "a new token restarts the tunnel" restart "$(xargs </tmp/init-calls)"
expect "removing the token turns the tunnel off" false "$(ask enabled set_token '{"token":""}')"
expect "the file is gone" no "$([ -e "$file" ] && echo yes || echo no)"
expect "the choice is saved as off" 0 "$(uci -q get milkflint.cloudflared.enabled)"

rm -f /usr/bin/cloudflared /etc/init.d/milkflint-cloudflared
exit "$failed"
