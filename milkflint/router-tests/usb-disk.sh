#!/bin/sh
# Shares a real disk with the real Samba. run-disk.sh starts this in a
# container that runs OpenWrt. The disk is a file, and /dev/sda1 is its loop device.
. /tests/common.sh
ip link add eth0 type dummy
# As on the router. With the name server of Docker, each Samba login waits 25 seconds.
echo "nameserver 127.0.0.1" >/etc/resolv.conf
until ip addr show br-lan 2>/dev/null | grep -q 192.168.1.1; do sleep 1; done
ubus -t 30 wait_for milkflint.usb || exit 1

mkdir -p /files/Public /files/Private
echo hello | tee /files/Public/hello.txt >/files/Private/hello.txt
# Each account may write here. A new disk does not permit that.
chmod 777 /files/Private
dd if=/dev/zero of=/disk.img bs=1M count=64 2>/dev/null
mkfs.ext4 -q -d /files /disk.img || exit 1
loop=$(losetup -f)
[ -b "$loop" ] || mknod "$loop" b 7 "${loop#/dev/loop}"
losetup "$loop" /disk.img && mknod /dev/sda1 b 7 "${loop#/dev/loop}" || exit 1
mkdir $sda/sda1
echo 131072 >$sda/sda1/size

check "the disk can be mounted" /mnt/sda1 '@.mount' mount '{"dev":"sda1","on":true}'
# The mount keeps the loop device. It goes away with the container.
losetup -d "$loop"
check "folders lists the folders on the disk" Private '@.folders[0]' folders '{"path":"/mnt/sda1"}'

exit $failed
