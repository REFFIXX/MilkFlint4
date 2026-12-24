#!/bin/sh
# usb-disk.sh SET: prepares a new router with two USB disks, a share on the second one, and
# the accounts anna and bob. Then it runs the cases of usb-SET.sh. run-disk.sh starts this
# in a container that runs OpenWrt. The disk is a file. /dev/sda is a loop device of
# the file, and /dev/sda1 is a second one that starts at the first partition.
# The set "restart" comes after "eject", and checks what comes back after a power cut.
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
	for try in 1 2 3 4 5 6 7 8 9 10; do
		loop=$(losetup -f)
		minor=${loop#/dev/loop}
		[ -b "$loop" ] || mknod "$loop" b 7 "$minor"
		# This fails if another container took the same device first. Then try the next one.
		losetup "$@" "$loop" "$file" 2>/dev/null && { mknod "$node" b 7 "$minor" || exit 1; return; }
	done
	echo "No loop device for $file."
	exit 1
}

# samba SHARE LOGIN COMMAND: does it work?
samba() { smbclient "//192.168.1.1/$1" $2 -c "$3" >/dev/null 2>&1 && echo yes || echo no; }
anna='-U anna%password1'
bob='-U bob%password2'

# samba_ready: wait until Samba runs again after a change, and answers. The new smbd read the
# new settings when it started. The sleep of BusyBox cannot wait less than a second.
samba_ready() {
	for i in $(seq 100); do
		ucode -e 'sleep(100)'
		pid=$(pgrep -o smbd)
		if [ "$pid" ] && [ "$pid" != "$old_smbd" ] && smbclient -N -L //192.168.1.1 >/dev/null 2>&1; then
			# The same process two times: the first one is possibly at its end.
			[ "$pid" = "$new_smbd" ] && { old_smbd=$pid; return; }
			new_smbd=$pid
		fi
	done
	expect "Samba is ready in 10 seconds" yes no
}

# samba_gone: wait until Samba does not run.
samba_gone() {
	for i in $(seq 100); do
		pgrep smbd >/dev/null || return
		ucode -e 'sleep(100)'
	done
	expect "Samba stops in 10 seconds" yes no
}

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

# event ACTION PARTITION: what OpenWrt runs when a disk comes or goes.
event() { ACTION=$1 DEVTYPE=partition DEVNAME=$2 /sbin/hotplug-call block; }

[ "$1" = restart ] && { . /tests/usb-restart.sh; exit $failed; }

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
id="262144 99A1B2"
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

check "anna gets an account before sharing was ever on" true '@.ok' save_account '{"name":"anna","password":"password1"}'
check "eve gets an account" true '@.ok' save_account '{"name":"eve","password":"password3"}'
check "eve can be removed before sharing was ever on" '[ { "name": "anna" } ]' '@.accounts' delete_account '{"name":"eve"}'

check "bob gets an account" true '@.ok' save_account '{"name":"bob","password":"password2"}'

# The second disk. Its share must stay when the first disk is formatted.
check "the second disk can be mounted" true '@.ok' mount '{"dev":"sdb1","on":true}'
disk2=$(sed -n 's|^/dev/sdb1 \([^ ]*\).*|\1|p' /proc/mounts)
echo two >$disk2/two.txt
stored_share second second "$disk2" users=anna write_list=anna force_root=1
start=$(date +%s)
check "sharing turns on with the first active share" true '@.ok' share_pause '{"section":"second","paused":false}'
expect "in less than 4 seconds" yes "$([ $(($(date +%s) - start)) -lt 4 ] && echo yes)"
samba_ready

# new_disk FILE-SYSTEM: put an empty file system on the first disk, and mount it as $disk.
# This is faster than a format on the page.
new_disk() {
	[ "$(mounted)" ] && ubus call milkflint.usb mount '{"dev":"sda1","on":false}' >/dev/null
	for section in $(ubus call milkflint.usb status | jsonfilter -e '@.shares[@.name!="second"].section'); do
		uci delete "samba4.$section"
	done
	uci commit samba4
	case $1 in ext4) mkfs.ext4 -q -F /dev/sda1 ;; *) mkfs.exfat /dev/sda1 >/dev/null ;; esac || exit 1
	check "$1: a new disk can be mounted" true '@.ok' mount '{"dev":"sda1","on":true}'
	disk=$(mounted)
}

. "/tests/usb-$1.sh"
exit $failed
