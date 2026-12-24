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
check "status shows a disk with a partition" /mnt/sda1 '@.disks[0].parts[0].mount' status

start=$(date +%s)
check "sharing turns on" true '@.enabled' set_enabled '{"enabled":true}'
expect "sharing turns on in less than 4 seconds" yes "$([ $(($(date +%s) - start)) -lt 4 ] && echo yes)"
sleep 2
check "anna gets an account" true '@.ok' save_account '{"name":"anna","password":"password1"}'
check "bob gets an account" true '@.ok' save_account '{"name":"bob","password":"password2"}'
check "a share for guests can be added" true '@.ok' save_share "$(share '' public /mnt/sda1/Public true true '')"
check "a read-only share for anna can be added" true '@.ok' save_share "$(share '' private /mnt/sda1/Private true false anna)"
sleep 2

# samba SHARE LOGIN COMMAND: does it work?
samba() { smbclient "//192.168.1.1/$1" $2 -c "$3" >/dev/null 2>&1 && echo yes || echo no; }
anna='-U anna%password1'
expect "a guest can read the share for guests" yes "$(samba public -N 'get hello.txt /dev/null')"
expect "anna can read her share" yes "$(samba private "$anna" 'get hello.txt /dev/null')"
expect "a guest cannot open the share of anna" no "$(samba private -N ls)"
expect "bob cannot open the share of anna" no "$(samba private '-U bob%password2' ls)"
expect "anna cannot write to her read-only share" no "$(samba private "$anna" 'put /etc/passwd new.txt')"

section=$(ubus call milkflint.usb status | jsonfilter -e '@.shares[@.name="private"].section')
check "the share of anna can be made writable" true '@.ok' save_share "$(share "$section" private /mnt/sda1/Private false false anna)"
sleep 2
expect "then anna can write to it" yes "$(samba private "$anna" 'put /etc/passwd new.txt')"

exit $failed
