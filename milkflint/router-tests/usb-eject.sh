# Eject and unmount, with two disks. usb-disk.sh starts this, and then usb-restart.sh
# after a power cut.

new_disk exfat
mkdir $disk/Public $disk/Private
echo hello | tee $disk/Public/hello.txt >$disk/Private/hello.txt
check "a share for anna can be added" true '@.ok' save_share "$(share '' private $disk/Private false false anna)"
section=$(ubus call milkflint.usb status | jsonfilter -e '@.shares[@.name="private"].section')

# Eject, with a second partition on the disk: a loop device of its own file.
dd if=/dev/zero of=/disk3.img bs=1M count=0 seek=32 2>/dev/null
loop_disk /dev/sda2 /disk3.img
exec 5</dev/sda2
losetup -d "$loop"
# Without metadata_csum, so that the test can write an error count.
mkfs.ext4 -q -O ^metadata_csum /dev/sda2 || exit 1
# The kernel counts the errors in /sys/fs/ext4, in a folder with the name of the loop device.
# On the router the folder is sda2. This link gives it that name here.
mkdir /kernel-ext4
mount -o bind /sys/fs/ext4 /kernel-ext4 && mount -t tmpfs tmpfs /sys/fs/ext4 || exit 1
ln -s "/kernel-ext4/${loop#/dev/}" /sys/fs/ext4/sda2
mkdir $sda/sda2
echo 65536 >$sda/sda2/size
eject='{"dev":"sda","id":"262144 99A1B2"}'
check "a second partition can be mounted" true '@.ok' mount '{"dev":"sda2","on":true}'
part2=$(sed -n 's|^/dev/sda2 \([^ ]*\).*|\1|p' /proc/mounts)
healthy='@.disks[0].parts[@.name="sda2"].healthy'
check "an ext4 partition with no errors is healthy" true "$healthy" status
check "the page uses the larger partition" sda1 '@.disks[0].part' status
exec 6<$disk/Public/hello.txt
check "eject says when a file on the disk is open" in_use '@.error' eject "$eject"
check "then the disk is not ejected" false '@.disks[0].ejected' status
exec 6<&-
# Eject unmounted the second partition. Write 3 errors into its superblock: s_error_count is at 1024 + 404.
printf '\003' | dd of=/dev/sda2 bs=1 seek=1428 conv=notrunc 2>/dev/null
check "the second partition can be mounted again" true '@.ok' mount '{"dev":"sda2","on":true}'
expect "the kernel reads the errors" 3 "$(cat /sys/fs/ext4/sda2/errors_count)"
check "an ext4 partition with errors is not healthy" false "$healthy" status
check "eject unmounts the disk" true '@.ok' eject "$eject"
expect "nothing of the disk is mounted" '' "$(grep '^/dev/sda[0-9]* ' /proc/mounts)"
expect "and the router has no folder for it" '' "$(ls -d $disk $part2 2>/dev/null)"
check "the page knows that it can be unplugged" true '@.disks[0].ejected' status
expect "the router still remembers the disk" $disk "$(uci -q get "fstab.mf_usb_${disk#/mnt/usb-}.target")"
samba_ready
expect "the share on the ejected disk is closed" no "$(samba private "$anna" ls)"
expect "the share on the other disk still works" yes "$(samba second "$anna" 'get two.txt /dev/null')"
event remove sda1; event add sda1
check "after it is connected again, it is not ejected" false '@.disks[0].ejected' status
expect "and it is mounted again" $disk "$(mounted)"
check "it can be ejected again" true '@.ok' eject "$eject"
check "and mounted on the page" $disk '@.mount' mount '{"dev":"sda1","on":true}'
check "then it is not ejected" false '@.disks[0].ejected' status
rm -r $sda/sda2
uci delete "fstab.mf_usb_${part2#/mnt/usb-}"
uci commit fstab

check "anna gets the complete disk" true '@.ok' save_share "$(share "$section" private $disk false false anna)"
samba_ready
expect "anna can save a file on the disk" yes "$(samba private "$anna" 'put /etc/passwd new.txt')"
check "the disk can be unmounted" '' '@.mount' mount '{"dev":"sda1","on":false}'
samba_ready
expect "then she cannot save a file on the router" no "$(samba private "$anna" 'put /etc/passwd lost.txt')"
expect "while the share on the other disk opens" yes "$(samba second "$anna" ls)"
expect "and the router has no folder for the disk" no "$([ -e $disk ] && echo yes || echo no)"
check "the disk can be mounted again" $disk '@.mount' mount '{"dev":"sda1","on":true}'
expect "the router remembers the disk for later" "Samsung SSD T7,134217728,A1B2,1" "$(uci show fstab | sed -n "s/.*\.disk_[a-z]*='\(.*\)'/\1/p" | grep -A3 Samsung | tr '\n' , | sed 's/,$//')"

# One second of silence, for the TVs.
{ printf 'RIFF\244\037\0\0WAVEfmt \020\0\0\0\001\0\001\0\100\037\0\0\100\037\0\0\001\0\010\0data\200\037\0\0'; head -c 8064 /dev/zero; } >$disk/Public/song.wav
check "TVs get a folder on the first disk" true '@.ready' set_dlna "{\"enabled\":true,\"path\":\"$disk/Public\"}"
expect "TVs find the music" yes "$(tv_music)"
check "a share for the restart" true '@.ok' share_save '{"section":"","dev":"sda","id":"262144 99A1B2","path":"Public","type":"shared","name":"paused","access":"guests","people":[],"guestWrite":false,"show":true}'
paused=$(ubus call milkflint.usb status | jsonfilter -e '@.shares[@.name="paused"].section')
samba_ready
expect "opens" yes "$(samba paused -N ls)"
check "and can be paused" true '@.ok' share_pause "{\"section\":\"$paused\",\"paused\":true}"
sync
