# What comes back after a power cut in usb-eject.sh. Samba runs before the disks are there, and
# then the disks come back with swapped names. Nobody presses Mount.
rm -f /etc/hotplug.d/block/00-test
until smbclient -N -L //192.168.1.1 >/dev/null 2>&1; do sleep 1; done
sleep 2

expect "restart: anna cannot save a file before the disk is there" no "$(samba private "$anna" 'put /etc/passwd lost.txt')"
expect "restart: the router has no folder for an absent disk" '' "$(ls /mnt)"

loop_disk /dev/sdb1 /disk.img -o 1M --sizelimit 126M
exec 8</dev/sdb1
losetup -d "$loop"
loop_disk /dev/sda1 /disk2.img
exec 9</dev/sda1
losetup -d "$loop"
event add sdb1
event add sda1
expect "restart: anna can read the first disk in its share" yes "$(samba private "$anna" 'get Private/hello.txt /dev/null')"
expect "restart: and the second disk in the other share" yes "$(samba second "$anna" 'get two.txt /dev/null')"
expect "restart: anna can save a file on the first disk" yes "$(samba private "$anna" 'put /etc/passwd new2.txt')"
expect "restart: a paused share is still paused" no "$(samba paused -N ls)"
expect "restart: and status shows it" yes "$([ "$(ubus call milkflint.usb status | jsonfilter -e '@.shares[@.name="paused"].paused')" -gt 0 ] && echo yes)"
expect "restart: TVs find the music again" yes "$(tv_music)"

event remove sda1
expect "a share closes when somebody pulls its disk" no "$(samba second "$anna" 'put /etc/passwd lost.txt')"
event add sda1
expect "and opens when the disk is connected again" yes "$(samba second "$anna" 'get two.txt /dev/null')"
