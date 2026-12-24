#!/bin/sh
# Formats a disk and shares it with the real Samba. run-disk.sh starts this in a
# container that runs OpenWrt. The disk is a file. /dev/sda is a loop device of
# the file, and /dev/sda1 is a second one that starts at the first partition.
. /tests/common.sh
ip link add eth0 type dummy
# As on the router. With the name server of Docker, each Samba login waits 25 seconds.
echo "nameserver 127.0.0.1" >/etc/resolv.conf
until ip addr show br-lan 2>/dev/null | grep -q 192.168.1.1; do sleep 1; done
ubus -t 30 wait_for milkflint.usb || exit 1

# loop_disk NODE [OPTIONS]: make NODE a loop device of the disk file.
loop_disk() {
	node=$1; shift
	# block-mount makes a node for each disk of this computer. This removes only the node in the container.
	rm -f "$node"
	loop=$(losetup -f)
	minor=${loop#/dev/loop}
	[ -b "$loop" ] || mknod "$loop" b 7 "$minor"
	losetup "$@" "$loop" /disk.img && mknod "$node" b 7 "$minor" || exit 1
}
dd if=/dev/zero of=/disk.img bs=1M count=0 seek=128 2>/dev/null
loop_disk /dev/sda1 -o 1M --sizelimit 126M
exec 8</dev/sda1
losetup -d "$loop"
loop_disk /dev/sda -P
exec 9</dev/sda
losetup -d "$loop"
# The open files 8 and 9 keep the two loop devices. They go away with the container.
echo 262144 >$sda/size
mkdir $sda/sda1
echo 258048 >$sda/sda1/size

# The router has exFAT from the start. Here the kernel loads it for this mount, which must fail.
mount -t exfat /dev/sda1 /mnt 2>/dev/null
grep -q exfat /proc/filesystems || { echo "The kernel of this computer has no exFAT."; exit 1; }

# A new partition table makes the kernel remove the partition and add it again.
# OpenWrt gets these events late. Here they have the name of the loop device.
cat >/etc/hotplug.d/block/00-test <<EOF
[ "\$DEVNAME" = ${loop#/dev/}p1 ] && sleep 1 && DEVNAME=sda1 /sbin/block hotplug
EOF

# samba SHARE LOGIN COMMAND: does it work?
samba() { smbclient "//192.168.1.1/$1" $2 -c "$3" >/dev/null 2>&1 && echo yes || echo no; }
anna='-U anna%password1'
bob='-U bob%password2'

# mounted: the folder where sda1 is, from the kernel.
mounted() { sed -n 's|^/dev/sda1 \([^ ]*\).*|\1|p' /proc/mounts; }

# on_disk FILE: is it in the share of anna? smbclient does not say when a delete fails.
on_disk() { [ -e "/mnt/sda1/Private/$1" ] && echo yes || echo no; }

# format FILE-SYSTEM: format the disk, and wait until all events are done.
format() {
	check "$1: format starts" true '@.started' format "{\"dev\":\"sda\",\"fs\":\"$1\",\"confirm\":\"sda\",\"id\":\"262144 A1B2\"}"
	while ubus call milkflint.usb format_status | grep -q running; do sleep 1; done
	check "$1: the format is complete" complete '@.state' format_status
	sleep 6
	expect "$1: the disk is still mounted later" /mnt/sda1 "$(mounted)"
}

check "anna gets an account before sharing was ever on" true '@.ok' save_account '{"name":"anna","password":"password1"}'
check "eve gets an account" true '@.ok' save_account '{"name":"eve","password":"password3"}'
check "eve can be removed before sharing was ever on" '[ { "name": "anna" } ]' '@.accounts' delete_account '{"name":"eve"}'

start=$(date +%s)
check "sharing turns on" true '@.enabled' set_enabled '{"enabled":true}'
expect "sharing turns on in less than 4 seconds" yes "$([ $(($(date +%s) - start)) -lt 4 ] && echo yes)"
sleep 2
check "bob gets an account" true '@.ok' save_account '{"name":"bob","password":"password2"}'


for fs in ext4 exfat; do
	format $fs
	# So that the later checks also run if the disk is not mounted.
	[ "$(mounted)" ] || check "$fs: mount" /mnt/sda1 '@.mount' mount '{"dev":"sda1","on":true}'
	mkdir /mnt/sda1/Public /mnt/sda1/Private
	echo hello | tee /mnt/sda1/Public/hello.txt >/mnt/sda1/Private/hello.txt
	check "$fs: status shows the partition" /mnt/sda1 '@.disks[0].parts[0].mount' status
	check "$fs: folders lists the folders on the disk" Private '@.folders[0]' folders '{"path":"/mnt/sda1"}'
	uci -q delete samba4.@sambashare[1]; uci -q delete samba4.@sambashare[0]
	check "$fs: a share for guests can be added" true '@.ok' save_share "$(share '' public /mnt/sda1/Public true true '')"
	check "$fs: a read-only share for anna can be added" true '@.ok' save_share "$(share '' private /mnt/sda1/Private true false anna)"
	sleep 2
	expect "$fs: a guest can read the share for guests" yes "$(samba public -N 'get hello.txt /dev/null')"
	expect "$fs: a guest cannot write to it" no "$(samba public -N 'put /etc/passwd new.txt')"
	expect "$fs: anna can read her share" yes "$(samba private "$anna" 'get hello.txt /dev/null')"
	expect "$fs: a guest cannot open the share of anna" no "$(samba private -N ls)"
	expect "$fs: bob cannot open the share of anna" no "$(samba private "$bob" ls)"
	expect "$fs: anna cannot write to her read-only share" no "$(samba private "$anna" 'put /etc/passwd new.txt')"
	samba private "$anna" 'rm hello.txt' >/dev/null
	expect "$fs: anna cannot delete from her read-only share" yes "$(on_disk hello.txt)"

	section=$(ubus call milkflint.usb status | jsonfilter -e '@.shares[@.name="private"].section')
	check "$fs: the share of anna can be made writable" true '@.ok' save_share "$(share "$section" private /mnt/sda1/Private false false anna)"
	sleep 2
	expect "$fs: then anna can save a file" yes "$(samba private "$anna" 'put /etc/passwd new.txt')"
	samba private "$anna" 'put /etc/passwd hello.txt' >/dev/null
	expect "$fs: anna can change a file that she did not make" yes "$(cmp -s /etc/passwd /mnt/sda1/Private/hello.txt && echo yes)"
	expect "$fs: the new file is on the disk" yes "$(on_disk new.txt)"
	samba private "$anna" 'rm new.txt' >/dev/null
	expect "$fs: anna can delete it" no "$(on_disk new.txt)"
	expect "$fs: bob still cannot open the share of anna" no "$(samba private "$bob" ls)"
done

check "anna gets the complete disk" true '@.ok' save_share "$(share "$section" private /mnt/sda1 false false anna)"
sleep 2
expect "anna can save a file on the disk" yes "$(samba private "$anna" 'put /etc/passwd new.txt')"
check "the disk can be unmounted" '' '@.mount' mount '{"dev":"sda1","on":false}'
sleep 2
expect "then she cannot save a file on the router" no "$(samba private "$anna" 'put /etc/passwd lost.txt')"
expect "and the router has no folder for the disk" no "$([ -e /mnt/sda1 ] && echo yes || echo no)"
check "the disk can be mounted again" /mnt/sda1 '@.mount' mount '{"dev":"sda1","on":true}'

exit $failed
