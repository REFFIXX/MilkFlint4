# The parts that the test files share.

# sys-block/ is /sys/block: as on the router, it has only links, and the folders
# are made here. sda is a USB disk and sdb is not.
usb=/devices/usb1/1-1
sda=$usb/1-1:1.0/host0/target0:0:0/0:0:0:0/block/sda
sdb=/devices/ata1/host1/target1:0:0/1:0:0:0/block/sdb
mkdir -p $sda $sdb
ln -sfn ../.. $sda/device
echo A1B2 >$usb/serial
echo 65536 | tee $sda/size >$sdb/size

# The router has these files.
touch /etc/config/milkflint /etc/config/samba4 /etc/config/minidlna

failed=0
# expect NAME WANT GOT [DETAILS]
expect() {
	[ "$3" = "$2" ] && { echo "ok   $1"; return; }
	failed=1
	echo "FAIL $1"
	echo "     got '$3', not '$2'${4:+, in: $4}"
}

# check NAME WANT FIELD METHOD [ARGUMENTS]: call the plugin and compare one field of its answer.
check() {
	answer=$(ubus call milkflint.usb "$4" ${5:+"$5"} 2>&1 | tr -d '\n\t')
	expect "$1" "$2" "$(echo "$answer" | jsonfilter -e "$3" 2>/dev/null)" "$3 of $answer"
}

# disk_id: what the page sends back to say which disk it showed.
disk_id() { ubus call milkflint.usb status | jsonfilter -e '@.disks[0].id'; }

# share SECTION NAME PATH READ-ONLY GUEST ACCOUNTS: the arguments of save_share. A new share has no section.
share() {
	printf '{"section":"%s","name":"%s","path":"%s","readOnly":%s,"guest":%s,"users":"%s","kind":"share","remove":false}' "$@"
}
