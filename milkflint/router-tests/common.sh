# The parts that the test files share.

# sys-block/ is /sys/block: as on the router, it has only links, and the folders
# are made here. sda is a USB disk and sdb is not.
usb=/devices/11190000.usb/usb1/1-1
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

# format_args FILE-SYSTEM LABEL WORD: the arguments of format, for the disk that is there now.
format_args() { printf '{"dev":"sda","id":"%s","fs":"%s","label":"%s","confirm":"%s"}' "$(disk_id)" "$1" "$2" "$3"; }

# save SECTION PATH NAME ACCESS PEOPLE GUESTS-CAN-WRITE [SHOW [MAKE [TYPE]]]: the arguments of
# share_save for the disk with the id $id. A new share has no section, and PATH is relative to the disk.
save() {
	printf '{"section":"%s","dev":"sda","id":"%s","path":"%s","name":"%s","access":"%s","people":[%s],"guestWrite":%s,"show":%s,"make":%s,"type":"%s"}' \
		"$1" "$id" "$2" "$3" "$4" "$5" "$6" "${7:-true}" "${8:-false}" "${9:-shared}"
}

# person NAME CAN-WRITE [PASSWORD]: one person for save. A present account needs no password.
person() { printf '{"name":"%s","write":%s,"password":"%s"}' "$1" "$2" "$3"; }

# stored_share SECTION NAME PATH [OPTION=VALUE ...]: write a share to the settings, without the plugin.
stored_share() {
	uci set "samba4.$1=sambashare"
	uci set "samba4.$1.name=$2"
	uci set "samba4.$1.path=$3"
	section=$1; shift 3
	for option in "$@"; do uci set "samba4.$section.$option"; done
	uci commit samba4
}

# stored_media SECTION PATH: write a media library to the settings, without the plugin.
stored_media() {
	uci set "milkflint.$1=usb_media"
	uci set "milkflint.$1.path=$2"
	uci commit milkflint
}

# section_of NAME: the section of the share with this name.
section_of() { ubus call milkflint.usb status | jsonfilter -e "@.shares[@.name=\"$1\"].section"; }
