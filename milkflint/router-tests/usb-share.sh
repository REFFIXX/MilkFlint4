#!/bin/sh
# Calls the real USB sharing plugin. run.sh starts this in a container.
# The disk sda is a plain file at /dev/sda. sys-block/ is /sys/block: as on the
# router, it has only links, and the folders are made here. sdb is not a USB disk.
usb=/devices/usb1/1-1
sda=$usb/1-1:1.0/host0/target0:0:0/0:0:0:0/block/sda
sdb=/devices/ata1/host1/target1:0:0/1:0:0:0/block/sdb
mkdir -p /var/run/ubus /mnt/sda1/Photos $sda $sdb
ln -s ../.. $sda/device
echo A1B2 >$usb/serial
echo 65536 | tee $sda/size >$sdb/size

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
# $sda/size is the same size in sectors of 512 bytes.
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

check "format refuses a wrong confirmation" confirm '@.error' format '{"dev":"sda","fs":"ext4","confirm":"yes","id":"65536 A1B2"}'
check "format refuses a partition" confirm '@.error' format '{"dev":"sda1","fs":"ext4","confirm":"sda1","id":"65536 A1B2"}'
check "format refuses a disk of a different size" changed '@.error' format '{"dev":"sda","fs":"ext4","confirm":"sda","id":"1000 A1B2"}'
check "format refuses a disk with a different serial number" changed '@.error' format '{"dev":"sda","fs":"ext4","confirm":"sda","id":"65536 C3D4"}'
check "format refuses when the page does not say which disk it showed" changed '@.error' format '{"dev":"sda","fs":"ext4","confirm":"sda"}'
check "format refuses a disk that is not USB" changed '@.error' format '{"dev":"sdb","fs":"ext4","confirm":"sdb","id":"65536"}'
check "a refused format does not start" idle '@.state' format_status
# The image has no sfdisk, so this format starts and then stops with an error.
check "format starts on the disk that the page showed" true '@.started' format '{"dev":"sda","fs":"ext4","confirm":"sda","id":"65536 A1B2"}'
rm $usb/serial
check "a disk with no serial number is known by its size" 65536 '@.disks[0].id' status

check "folders lists a folder on the disk" Photos '@.folders[0]' folders '{"path":"/mnt/sda1"}'
check "folders does not list /etc" '[ ]' '@.folders' folders '{"path":"/etc"}'
check "folders does not leave /mnt with .." '[ ]' '@.folders' folders '{"path":"/mnt/../etc"}'

exit $failed
