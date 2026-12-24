#!/bin/sh
# Formats a disk and shares it with the real Samba. run-disk.sh starts this in a
# container that runs OpenWrt. The disk is a file. /dev/sda is a loop device of
# the file, and /dev/sda1 is a second one that starts at the first partition.
# With "restart", it checks what comes back after a power cut.
. /tests/common.sh
ip link add eth0 type dummy
# As on the router. With the name server of Docker, each Samba login waits 25 seconds.
echo "nameserver 127.0.0.1" >/etc/resolv.conf
until ip addr show br-lan 2>/dev/null | grep -q 192.168.1.1; do sleep 1; done
ubus -t 30 wait_for milkflint.usb || exit 1

# loop_disk NODE FILE [OPTIONS]: make NODE a loop device of FILE.
loop_disk() {
	node=$1 file=$2; shift 2
	# block-mount makes a node for each disk of this computer. This removes only the node in the container.
	rm -f "$node"
	loop=$(losetup -f)
	minor=${loop#/dev/loop}
	[ -b "$loop" ] || mknod "$loop" b 7 "$minor"
	losetup "$@" "$loop" "$file" && mknod "$node" b 7 "$minor" || exit 1
}

# samba SHARE LOGIN COMMAND: does it work?
samba() { smbclient "//192.168.1.1/$1" $2 -c "$3" >/dev/null 2>&1 && echo yes || echo no; }
anna='-U anna%password1'
bob='-U bob%password2'

# mounted: the folder where sda1 is, from the kernel.
mounted() { sed -n 's|^/dev/sda1 \([^ ]*\).*|\1|p' /proc/mounts; }

# tv_music: does MiniDLNA offer one piece of music within 20 seconds?
tv_music() {
	for i in $(seq 20); do
		wget -qO- http://192.168.1.1:8200/ | grep -q 'Audio files</td><td>1<' && { echo yes; return; }
		sleep 1
	done
	echo no
}

[ "$1" = restart ] && . /tests/usb-restart.sh

dd if=/dev/zero of=/disk.img bs=1M count=0 seek=128 2>/dev/null
loop_disk /dev/sda1 /disk.img -o 1M --sizelimit 126M
exec 8</dev/sda1
losetup -d "$loop"
loop_disk /dev/sda /disk.img -P
exec 9</dev/sda
losetup -d "$loop"
# The open files 8 and 9 keep the two loop devices. They go away with the container.
# A second disk, with ext4.
dd if=/dev/zero of=/disk2.img bs=1M count=0 seek=32 2>/dev/null
loop_disk /dev/sdb1 /disk2.img
exec 7</dev/sdb1
losetup -d "$loop"
mkfs.ext4 -q /dev/sdb1 || exit 1
echo 262144 >$sda/size
echo 99A1B2 >$usb/serial
echo "Samsung " >$sda/device/vendor
echo "SSD T7  " >$sda/device/model
mkdir $sda/sda1
echo 258048 >$sda/sda1/size

# The router has exFAT from the start. Here the kernel loads it for this mount, which must fail.
mount -t exfat /dev/sda1 /mnt 2>/dev/null
grep -q exfat /proc/filesystems || { echo "The kernel of this computer has no exFAT."; exit 1; }

# A new partition table makes the kernel remove the partition and add it again.
# OpenWrt gets these events late. Here they have the name of the loop device.
cat >/etc/hotplug.d/block/00-test <<EOF
[ "\$DEVNAME" = ${loop#/dev/}p1 ] && sleep 1 && DEVNAME=sda1 /sbin/hotplug-call block
EOF

# on_disk FILE: is it in the share of anna? smbclient does not say when a delete fails.
on_disk() { [ -e "$disk/Private/$1" ] && echo yes || echo no; }

# format FILE-SYSTEM: format the disk, and wait until all events are done.
format() {
	check "$1: format starts" true '@.started' format "{\"dev\":\"sda\",\"fs\":\"$1\",\"confirm\":\"sda\",\"id\":\"$(disk_id)\"}"
	while ubus call milkflint.usb format_status | grep -q running; do sleep 1; done
	check "$1: the format is complete" complete '@.state' format_status
	sleep 6
	expect "$1: the disk is still mounted later" yes "$([ "$(mounted)" ] && echo yes)"
}

check "anna gets an account before sharing was ever on" true '@.ok' save_account '{"name":"anna","password":"password1"}'
check "eve gets an account" true '@.ok' save_account '{"name":"eve","password":"password3"}'
check "eve can be removed before sharing was ever on" '[ { "name": "anna" } ]' '@.accounts' delete_account '{"name":"eve"}'

start=$(date +%s)
check "sharing turns on" true '@.enabled' set_enabled '{"enabled":true}'
expect "sharing turns on in less than 4 seconds" yes "$([ $(($(date +%s) - start)) -lt 4 ] && echo yes)"
sleep 2
check "bob gets an account" true '@.ok' save_account '{"name":"bob","password":"password2"}'

# The second disk. Its share must stay when the first disk is formatted.
check "the second disk can be mounted" true '@.ok' mount '{"dev":"sdb1","on":true}'
disk2=$(sed -n 's|^/dev/sdb1 \([^ ]*\).*|\1|p' /proc/mounts)
echo two >$disk2/two.txt
check "it can be shared" true '@.ok' save_share "$(share '' second "$disk2" false false anna)"

for fs in ext4 exfat; do
	format $fs
	# So that the later checks also run if the disk is not mounted.
	[ "$(mounted)" ] || check "$fs: mount" true '@.ok' mount '{"dev":"sda1","on":true}'
	disk=$(mounted)
	expect "$fs: the format deletes the shares of this disk, and no other share" second "$(ubus call milkflint.usb status | jsonfilter -e '@.shares[*].name')"
	mkdir $disk/Public $disk/Private
	echo hello | tee $disk/Public/hello.txt >$disk/Private/hello.txt
	check "$fs: status shows the partition" $disk '@.disks[0].parts[0].mount' status
	check "$fs: folders lists the folders on the disk" Private '@.folders[0]' folders "{\"path\":\"$disk\"}"
	check "$fs: a share for guests can be added" true '@.ok' save_share "$(share '' public $disk/Public true true '')"
	check "$fs: a read-only share for anna can be added" true '@.ok' save_share "$(share '' private $disk/Private true false anna)"
	sleep 2
	expect "$fs: a guest can read the share for guests" yes "$(samba public -N 'get hello.txt /dev/null')"
	expect "$fs: a guest cannot write to it" no "$(samba public -N 'put /etc/passwd new.txt')"
	expect "$fs: anna can read her share" yes "$(samba private "$anna" 'get hello.txt /dev/null')"
	expect "$fs: a guest cannot open the share of anna" no "$(samba private -N ls)"
	expect "$fs: bob cannot open the share of anna" no "$(samba private "$bob" ls)"
	expect "$fs: anna cannot write to her read-only share" no "$(samba private "$anna" 'put /etc/passwd new.txt')"
	samba private "$anna" 'rm hello.txt' >/dev/null
	expect "$fs: anna cannot delete from her read-only share" yes "$(on_disk hello.txt)"

	check "$fs: Time Machine is possible only on ext4" $([ $fs = ext4 ] && echo true || echo false) '@.ok' \
		save_share "$(share '' mac $disk/Mac false false anna | sed 's/"share"/"timemachine"/')"

	section=$(ubus call milkflint.usb status | jsonfilter -e '@.shares[@.name="private"].section')
	check "$fs: the share of anna can be made writable" true '@.ok' save_share "$(share "$section" private $disk/Private false false anna)"
	sleep 2
	expect "$fs: then anna can save a file" yes "$(samba private "$anna" 'put /etc/passwd new.txt')"
	samba private "$anna" 'put /etc/passwd hello.txt' >/dev/null
	expect "$fs: anna can change a file that she did not make" yes "$(cmp -s /etc/passwd $disk/Private/hello.txt && echo yes)"
	expect "$fs: the new file is on the disk" yes "$(on_disk new.txt)"
	samba private "$anna" 'rm new.txt' >/dev/null
	expect "$fs: anna can delete it" no "$(on_disk new.txt)"
	expect "$fs: bob still cannot open the share of anna" no "$(samba private "$bob" ls)"
done

check "anna gets the complete disk" true '@.ok' save_share "$(share "$section" private $disk false false anna)"
sleep 2
expect "anna can save a file on the disk" yes "$(samba private "$anna" 'put /etc/passwd new.txt')"
check "the disk can be unmounted" '' '@.mount' mount '{"dev":"sda1","on":false}'
sleep 2
expect "then she cannot save a file on the router" no "$(samba private "$anna" 'put /etc/passwd lost.txt')"
expect "and the router has no folder for the disk" no "$([ -e $disk ] && echo yes || echo no)"
check "the disk can be mounted again" $disk '@.mount' mount '{"dev":"sda1","on":true}'
expect "the router remembers the disk for later" "Samsung SSD T7,134217728,A1B2" "$(uci show fstab | sed -n "s/.*\.disk_[a-z]*='\(.*\)'/\1/p" | grep -A2 Samsung | tr '\n' , | sed 's/,$//')"

# A person has a file of the disk open, so the format must stop and keep everything.
exec 6<$disk/Private/hello.txt
check "a format of a busy disk starts" true '@.started' format "{\"dev\":\"sda\",\"fs\":\"ext4\",\"confirm\":\"sda\",\"id\":\"$(disk_id)\"}"
while ubus call milkflint.usb format_status | grep -q running; do sleep 1; done
check "it stops because something uses the disk" busy '@.message' format_status
expect "then the disk is still mounted" $disk "$(mounted)"
expect "and its share is still there" private "$(uci get "samba4.$section.name")"
exec 6<&-

# Version 3.2.4 had the disk at /mnt/sda1. The first Mount moves its shares to the new folder.
check "the disk can be unmounted for the upgrade" '' '@.mount' mount '{"dev":"sda1","on":false}'
uci -q delete "fstab.mf_usb_${disk#/mnt/usb-}"
uci set samba4.old=sambashare
uci set samba4.old.name=old
uci set samba4.old.path=/mnt/sda1/Private
uci set samba4.old.read_only=yes
uci set samba4.old.guest_ok=no
uci set samba4.old.users=anna
uci set samba4.old.write_list=anna
uci commit
check "after an upgrade the disk can be mounted" $disk '@.mount' mount '{"dev":"sda1","on":true}'
expect "and the old share has the new folder" $disk/Private "$(uci get samba4.old.path)"
sleep 2
expect "anna can read the old share" yes "$(samba old "$anna" 'get hello.txt /dev/null')"
expect "and still cannot write to it, because it is read-only" no "$(samba old "$anna" 'put /etc/passwd new.txt')"
check "the old share can be deleted" true '@.ok' save_share '{"section":"old","remove":true}'

# A disk that does not mount must not leave a folder: Samba would save files in it, on the router.
mkdir -p /mnt/usb-gone
ACTION=add DEVTYPE=partition DEVNAME=none /sbin/hotplug-call block
expect "a folder with no disk goes away" no "$([ -e /mnt/usb-gone ] && echo yes || echo no)"
expect "and the folder of the mounted disk stays" $disk "$(mounted)"

# One second of silence, for the TVs.
{ printf 'RIFF\244\037\0\0WAVEfmt \020\0\0\0\001\0\001\0\100\037\0\0\100\037\0\0\001\0\010\0data\200\037\0\0'; head -c 8064 /dev/zero; } >$disk/Public/song.wav
check "TVs get a folder on the first disk" true '@.ready' set_dlna "{\"enabled\":true,\"path\":\"$disk/Public\"}"
expect "TVs find the music" yes "$(tv_music)"
sync

exit $failed
