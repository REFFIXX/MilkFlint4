#!/bin/sh
# Calls the real USB sharing plugin. run.sh starts this in a container.
# The disk sda is a plain file at /dev/sda.
. /tests/common.sh
mkdir -p /var/run/ubus /mnt/sda1/Photos

ubusd &
until ubus list >/dev/null 2>&1; do sleep 1; done
rpcd &
ubus -t 10 wait_for milkflint.usb || { echo "The plugin did not load."; exit 1; }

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
