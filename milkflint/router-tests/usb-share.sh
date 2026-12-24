#!/bin/sh
# Calls the real USB sharing plugin. run.sh starts this in a container.
# The disk sda is a plain file at /dev/sda, and sys-block/sda/ is its /sys/block entry.
mkdir -p /var/run/ubus /mnt/sda1/Photos

ubusd &
until ubus list >/dev/null 2>&1; do sleep 1; done
rpcd &
ubus -t 10 wait_for milkflint.usb || { echo "The plugin did not load."; exit 1; }

failed=0
# check NAME WANT FIELD METHOD [ARGUMENTS]
check() {
	answer=$(ubus call milkflint.usb "$4" ${5:+"$5"} 2>&1 | tr -d '\n\t')
	got=$(echo "$answer" | jsonfilter -e "$3" 2>/dev/null)
	[ "$got" = "$2" ] && { echo "ok   $1"; return; }
	failed=1
	echo "FAIL $1"
	echo "     $3 is '$got', not '$2', in: $answer"
}

# new_disk [MKFS COMMAND]: an empty 32 MB disk, or one with a file system and no partitions.
# sys-block/sda/size is the same size in sectors of 512 bytes.
new_disk() {
	dd if=/dev/zero of=/dev/sda bs=1M count=32 2>/dev/null || exit 1
	[ $# = 0 ] || "$@" /dev/sda >/dev/null 2>&1 || { echo "$* did not work."; exit 1; }
}

new_disk
check "a disk with nothing on it is empty" true '@.disks[0].blank' status
new_disk mkfs.ext4 -F
check "a disk with ext4 and no partitions is not empty" false '@.disks[0].blank' status
new_disk mkfs.exfat
check "a disk with exFAT and no partitions is not empty" false '@.disks[0].blank' status

check "format refuses a wrong confirmation" confirm '@.error' format '{"dev":"sda","fs":"ext4","confirm":"yes"}'
check "format refuses a partition" confirm '@.error' format '{"dev":"sda1","fs":"ext4","confirm":"sda1"}'
check "a refused format does not start" idle '@.state' format_status

check "folders lists a folder on the disk" Photos '@.folders[0]' folders '{"path":"/mnt/sda1"}'
check "folders does not list /etc" '[ ]' '@.folders' folders '{"path":"/etc"}'
check "folders does not leave /mnt with .." '[ ]' '@.folders' folders '{"path":"/mnt/../etc"}'

exit $failed
