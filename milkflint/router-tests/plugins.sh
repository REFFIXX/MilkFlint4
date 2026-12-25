# Runs in OpenWrt, from run-plugins.sh. Every MilkFlint plugin has to load, and
# every method the pages may read has to answer without throwing. A ucode mistake
# such as a function that is not exported compiles, and shows only here.
# The container has no radios, no internet, and few packages, so what the methods
# answer is not checked. rpcd reports a script that threw as "Unknown error".

log=/tmp/rpcd.log
if ! ubus list >/dev/null 2>&1; then
	mkdir -p /var/run/ubus /var/lock /tmp/run
	ubusd &
	sleep 1
	rpcd >"$log" 2>&1 &
	sleep 4
fi

failed=0
tried=0
missing=
for acl in /usr/share/rpcd/acl.d/milkflint*.json; do
	# "object method" for each method in the read part of the access list
	ucode -e '
		import { readfile } from "fs";
		for (let role, acl in json(readfile(ARGV[0])))
			for (let object, methods in acl.read?.ubus ?? {})
				if (index(object, "milkflint") == 0)
					for (let method in methods) print(object, " ", method, "\n");
	' "$acl"
done | sort -u >/tmp/reads

while read -r object method; do
	if ! ubus list "$object" >/dev/null 2>&1; then
		case " $missing " in *" $object "*) ;; *) missing="$missing $object"; echo "not ok - $object did not load" ;; esac
		failed=1
		continue
	fi
	tried=$((tried + 1))
	error=$(ubus -t 25 call "$object" "$method" '{}' 2>&1 >/dev/null </dev/null)
	case "$error" in
	*"Unknown error"*)
		echo "not ok - $object $method threw"
		failed=1
		;;
	esac
done </tmp/reads

# a backup that was cut off, or is no backup, is refused before a setting changes
backup=/tmp/milkflint-restore.tar.gz
for bad in cut other; do
	if [ "$bad" = cut ]; then
		tar -czf /tmp/whole.tar.gz -C / etc/config 2>/dev/null
		head -c $(($(wc -c </tmp/whole.tar.gz) / 2)) /tmp/whole.tar.gz >$backup
	else
		tar -czf $backup -C / etc/passwd 2>/dev/null
	fi
	case "$(ubus call milkflint.maintenance restore '{}' 2>&1)" in
	*"Nothing was changed"*) ;;
	*) echo "not ok - a bad backup ($bad) was not refused"; failed=1 ;;
	esac
done
rm -f $backup /tmp/whole.tar.gz

[ "$tried" -ge 60 ] || { echo "not ok - only $tried methods were called"; failed=1; }
if [ "$failed" = 0 ]; then
	echo "ok - $tried methods answered"
elif [ -f "$log" ]; then
	echo "--- rpcd"
	tail -n 60 "$log"
fi
exit "$failed"
