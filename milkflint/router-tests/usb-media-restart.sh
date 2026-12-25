# What TVs find after a power cut in usb-media.sh. The first disk comes back with another name.
rm -f /etc/hotplug.d/block/00-test
loop_disk /dev/sdb1 /disk.img -o 1M --sizelimit 126M
exec 8</dev/sdb1
losetup -d "$loop"
event add sdb1
expect "restart: TVs find the music again, and not that of the paused one" film "$(tv_finds film)"
