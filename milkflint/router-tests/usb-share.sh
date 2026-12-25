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
check "and the page has no partition to use" '' '@.disks[0].part' status
new_disk mkfs.ext4 -F
check "a disk with ext4 and no partitions is not empty" false '@.disks[0].blank' status
check "a file system without a partition table is a part of the disk" sda '@.disks[0].part' status
check "with the name of the disk" sda '@.disks[0].parts[*].name' status
check "status shows the UUID of a file system" "$(blkid -o value -s UUID /dev/sda)" '@.disks[0].parts[0].uuid' status
check "a disk that is not mounted has no free space" 0 '@.disks[0].parts[0].free' status
check "a disk that cannot be mounted says so" false '@.ok' mount '{"dev":"sda","on":true}'
expect "and leaves no folder on the router" '' "$(ls -d /mnt/usb-* 2>/dev/null)"
check "a disk with no error count is not known to be healthy" false '@.disks[0].parts[0].healthy' status
touch /etc/config/system
uci add system system >/dev/null
uci set system.@system[0].hostname=Flint4
uci commit system
check "status shows the name of the router" Flint4 '@.host' status

# event ACTION NAME: run our hotplug script, as OpenWrt does when a disk comes or goes.
event() { ACTION=$1 DEVNAME=$2 sh /etc/hotplug.d/block/20-milkflint-usb-share; }
eject="{\"dev\":\"sda\",\"id\":\"$(disk_id)\"}"
check "eject refuses a different disk" changed '@.error' eject '{"dev":"sda","id":"1000 X"}'
check "eject refuses a disk that is not USB" changed '@.error' eject '{"dev":"sdb","id":"65536"}'
printf '{"state":"running","steps":["check"],"at":0}\n' >/tmp/milkflint-usb-format.status
check "a disk cannot be ejected while a format is running" busy '@.error' eject "$eject"
rm -f /tmp/milkflint-usb-format.status
check "a disk is not ejected before somebody does it" false '@.disks[0].ejected' status
check "a disk with nothing mounted can be ejected" true '@.ok' eject "$eject"
check "then the page knows it" true '@.disks[0].ejected' status
echo C3D4 >$usb/serial
check "a different disk with the same name is not ejected" false '@.disks[0].ejected' status
echo A1B2 >$usb/serial
event remove sda
check "when the disk is removed, the router forgets that it was ejected" false '@.disks[0].ejected' status
check "eject again" true '@.ok' eject "$eject"
event remove sda1
check "also when the event names a partition" false '@.disks[0].ejected' status
new_disk mkfs.exfat
check "a disk with exFAT and no partitions is not empty" false '@.disks[0].blank' status

check "format refuses a wrong confirmation" confirm '@.error' format "$(format_args ext4 DATA sda)"
check "format refuses a disk with files without the word" confirm '@.error' format "$(format_args ext4 DATA '')"
check "format refuses NTFS" fs '@.error' format "$(format_args ntfs DATA erase)"
for label in '' 'two words' '$(id)' ABCDEFGHIJKL; do
	check "format refuses the name '$label' for a disk" label '@.error' format "$(format_args ext4 "$label" erase)"
done
check "format refuses a partition" changed '@.error' format '{"dev":"sda1","id":"65536 A1B2","fs":"ext4","label":"DATA","confirm":"erase"}'
check "format refuses a disk of a different size" changed '@.error' format '{"dev":"sda","id":"1000 A1B2","fs":"ext4","label":"DATA","confirm":"erase"}'
check "format refuses a disk with a different serial number" changed '@.error' format '{"dev":"sda","id":"65536 C3D4","fs":"ext4","label":"DATA","confirm":"erase"}'
check "format refuses when the page does not say which disk it showed" changed '@.error' format '{"dev":"sda","fs":"ext4","label":"DATA","confirm":"erase"}'
check "format refuses a disk that is not USB" changed '@.error' format '{"dev":"sdb","id":"65536","fs":"ext4","label":"DATA","confirm":"erase"}'
check "format refuses a disk with other files on it" changed '@.error' format '{"dev":"sda","id":"65536 A1B2","fs":"ext4","label":"DATA","confirm":"erase"}'
check "a refused format does not start" idle '@.state' format_status
# The image has no sfdisk, so this format starts and then stops with an error.
check "format starts on the disk that the page showed" true '@.started' format "$(format_args ext4 DATA erase)"
i=0
while [ "$(ubus call milkflint.usb format_status | jsonfilter -e '@.state')" = running ] && [ "$i" -lt 30 ]; do
	i=$((i + 1))
	sleep 1
done
printf '{"state":"running","steps":["check"],"at":0}\n' >/tmp/milkflint-usb-format.status
check "a format with no process number is still running" running '@.state' format_status
printf '{"state":"running","steps":["check","part"],"at":0,"pid":%d}\n' $$ >/tmp/milkflint-usb-format.status
check "and so is one whose script runs" running '@.state' format_status
printf '{"state":"running","steps":["check","part"],"at":0,"pid":99999999}\n' >/tmp/milkflint-usb-format.status
check "a format whose script is gone is not running" error '@.state' format_status
check "before the erase, nothing is lost" check '@.error' format_status
printf '{"state":"running","steps":["check","part"],"at":1,"pid":99999999}\n' >/tmp/milkflint-usb-format.status
check "after that, the files are gone" pulled '@.error' format_status
printf '{"state":"running","steps":["check"],"at":0}\n' >/tmp/milkflint-usb-format.status
check "folders cannot be listed while a format is running" busy '@.error' folder_list '{"dev":"sda","id":"65536 A1B2","path":""}'
rm -f /tmp/milkflint-usb-format.status
check "folders cannot be listed on a different disk" changed '@.error' folder_list '{"dev":"sda","id":"1000 X","path":""}'
check "or on a disk that is not USB" changed '@.error' folder_list '{"dev":"sdb","id":"65536","path":""}'
new_disk
check "or on a disk with no file system" mount '@.error' folder_list '{"dev":"sda","id":"65536 A1B2","path":""}'
rm $usb/serial
check "an empty disk with no serial number is known by its size" 65536 '@.disks[0].id' status

# Three partitions: 100 MB of vfat, 900 MB of ext4 and 2 GB that the router cannot open.
# The image cannot make vfat, so this writes only the first sector, which blkid reads.
mkdir $sda/sda1 $sda/sda2 $sda/sda3
echo 204800 >$sda/sda1/size
echo 1843200 >$sda/sda2/size
echo 4194304 >$sda/sda3/size
dd if=/dev/zero of=/dev/sda1 bs=1M count=1 2>/dev/null
# at OFFSET BYTES: write the bytes into the first sector of sda1.
at() { printf "$2" | dd of=/dev/sda1 bs=1 seek="$1" conv=notrunc 2>/dev/null; }
at 0 '\353\074\220mkfs.fat\000\002\004\001\000\002\000\002\000\200\370\040\000'
at 54 'FAT16   '
at 510 '\125\252'
expect "the test made a vfat file system" vfat "$(blkid -o value -s TYPE /dev/sda1)"
dd if=/dev/zero of=/dev/sda2 bs=1M count=8 2>/dev/null
mkfs.ext4 -q -F /dev/sda2 || exit 1
dd if=/dev/zero of=/dev/sda3 bs=1M count=1 2>/dev/null
check "the page uses the largest partition that the router can open" sda2 '@.disks[0].part' status
rm -r $sda/sda2
check "vfat is a file system that the router can open" sda1 '@.disks[0].part' status
rm -r $sda/sda1
check "the page uses no partition that the router cannot open" '' '@.disks[0].part' status
rm -r $sda/sda3 /dev/sda1 /dev/sda2 /dev/sda3

mkdir $sda/sda1
echo 63488 >$sda/sda1/size
check "status shows the USB port of the disk" 1 '@.disks[0].port' status
check "a disk that does not rotate is an SSD" true '@.disks[0].ssd' status
mkdir -p $sda/queue
echo 1 >$sda/queue/rotational
check "a disk that rotates is not" false '@.disks[0].ssd' status
echo 1 >$sda/removable
check "a USB stick is, also if it says that it rotates" true '@.disks[0].ssd' status
check "status shows a disk with a partition" sda1 '@.disks[0].parts[0].name' status

# The disk has no file system that can be mounted here, so the shares come from the settings.
stored_share mf_1 anna /mnt/sda1/Anna users=anna
stored_share mf_2 guests /mnt/sda1/Guests guest_ok=yes

# Each reason to refuse a share. The disk has no file system here, so a correct request stops at the disk.
id=65536
new=$(person carl true password5)
check "a correct share gets to the disk" mount '@.error' share_save "$(save '' Photos family accounts "$new" false)"
check "a share on a different disk is refused" changed '@.error' share_save "$(save '' Photos family accounts "$new" false | sed 's/65536/1000/')"
check "a share that is not there cannot be changed" changed '@.error' share_save "$(save mf_99 Photos family accounts "$new" false)"
check "a name with a space is refused" name '@.error' share_save "$(save '' Photos 'my family' accounts "$new" false)"
check "the name of a different share is refused" name '@.error' share_save "$(save '' Photos GUESTS accounts "$new" false)"
check "a name that Samba uses is refused" name '@.error' share_save "$(save '' Photos homes accounts "$new" false)"
check "a share for accounts needs a person" people '@.error' share_save "$(save '' Photos family accounts '' false)"
check "the same person two times is refused" people '@.error' share_save "$(save '' Photos family accounts "$new,$new" false)"
check "an unknown choice is refused" people '@.error' share_save "$(save '' Photos family all "$new" false)"
check "a short password is refused" account '@.error' share_save "$(save '' Photos family accounts "$(person carl true short)" false)"
check "a new account needs a password" account '@.error' share_save "$(save '' Photos family accounts "$(person carl true)" false)"
check "an account of the router is refused" account '@.error' share_save "$(save '' Photos family accounts "$(person root true password5)" false)"
check "also one that is not in our list" account '@.error' share_save "$(save '' Photos family accounts "$(person logd true password5)" false)"
expect "a refused share makes no account" '' "$(grep carl /etc/passwd)"
check "a guest share needs no person" mount '@.error' share_save "$(save '' Photos family guests '' false)"
check "a share that is not there cannot be paused" false '@.ok' share_pause '{"section":"mf_99","paused":true}'
check "or deleted" false '@.ok' share_delete '{"section":"mf_99","accounts":[]}'
printf '{"state":"running","steps":["check"],"at":0}\n' >/tmp/milkflint-usb-format.status
check "no share_save while a format is running" busy '@.error' share_save "$(save '' Photos family guests '' false)"
check "no share_pause" busy '@.error' share_pause '{"section":"mf_1","paused":true}'
check "no share_delete" busy '@.error' share_delete '{"section":"mf_1","accounts":[]}'
rm -f /tmp/milkflint-usb-format.status

# A share from an older version, which could be /mnt/.
uci set samba4.old=sambashare
uci set samba4.old.path=/mnt/
uci commit samba4
check "an old share of all disks is still in the list" /mnt/ '@.shares[@.section="old"].path' status
check "it can be deleted" true '@.ok' share_delete '{"section":"old","accounts":[]}'
expect "then it is gone" '' "$(uci -q get samba4.old)"

# The format stops MiniDLNA before the erase. Here, that puts another disk in the port.
mkfs.ext4 -F /dev/sda1 32M >/dev/null 2>&1
disk=$(ubus call milkflint.usb status | jsonfilter -e '@.disks[0].parts[0].folder')
kept=mf_3
stored_share $kept kept "$disk/Kept" users=anna
check "status names the shares of a disk that is not mounted" "$kept" '@.disks[0].shares[*]' status
printf '#!/bin/sh\necho C3D4 >%s/serial\n' $usb >/etc/init.d/minidlna
chmod +x /etc/init.d/minidlna
check "a format starts" true '@.started' format "$(format_args ext4 DATA erase)"
while ubus call milkflint.usb format_status | grep -q running; do sleep 1; done
check "it stops when the disk changes before the erase" check '@.error' format_status
expect "then the shares of the disk stay" kept "$(uci get "samba4.$kept.name")"

# A disk that the router remembers, but that is not connected.
touch /etc/config/fstab
remember() {
	uci -q batch <<-UCI
		set fstab.mf_usb_$1=mount
		set fstab.mf_usb_$1.target='$2'
		set fstab.mf_usb_$1.disk_name='WD Elements'
		set fstab.mf_usb_$1.disk_size='2000398934016'
		set fstab.mf_usb_$1.disk_serial='7788'
		set fstab.mf_usb_$1.disk_ssd='0'
		commit fstab
	UCI
}
remember ${disk#/mnt/usb-} "$disk"
check "a connected disk is not absent" '[ ]' '@.absent' status
remember 1111222233334444 /mnt/usb-1111222233334444
uci set fstab.other=mount
uci set fstab.other.target=/mnt/other
uci commit fstab
films=mf_4
stored_share $films films /mnt/usb-1111222233334444/Films guest_ok=yes
stored_media mf_media_1 /mnt/usb-1111222233334444
stored_media mf_media_2 "$disk/Kept"
check "status shows only our absent disk" 1111222233334444 '@.absent[*].key' status
check "with its name" 'WD Elements' '@.absent[0].model' status
check "its size" 2000398934016 '@.absent[0].bytes' status
check "the end of its serial number" 7788 '@.absent[0].serial' status
check "its kind" false '@.absent[0].ssd' status
check "and its shares" "[ \"$films\", \"mf_media_1\" ]" '@.absent[0].shares' status
check "a media library of all of it has its name" 'WD Elements' '@.shares[@.section="mf_media_1"].name' status

check "a connected disk cannot be forgotten" changed '@.error' forget "{\"key\":\"${disk#/mnt/usb-}\"}"
check "an entry that is not ours cannot be forgotten" changed '@.error' forget '{"key":"other"}'
printf '{"state":"running","steps":["check"],"at":0}\n' >/tmp/milkflint-usb-format.status
check "a disk cannot be forgotten while a format is running" busy '@.error' forget '{"key":"1111222233334444"}'
rm -f /tmp/milkflint-usb-format.status
for section in mf_1 mf_2 $kept; do uci set samba4.$section=mf_paused; done
uci commit samba4
uci set milkflint.usb.sharing=1
uci commit milkflint
check "an absent disk can be forgotten" true '@.ok' forget '{"key":"1111222233334444"}'
check "then it is not in the list" '[ ]' '@.absent' status
expect "with its active share, sharing goes off" 0 "$(uci get milkflint.usb.sharing)"
expect "its share is gone" '' "$(uci -q get "samba4.$films")"
expect "its media library is gone" '' "$(uci -q get milkflint.mf_media_1)"
expect "the media library on the other disk stays" "$disk/Kept" "$(uci get milkflint.mf_media_2.path)"
expect "the share on the other disk stays" kept "$(uci get "samba4.$kept.name")"
expect "the entry of the other disk stays" "$disk" "$(uci get "fstab.mf_usb_${disk#/mnt/usb-}.target")"
expect "the entry that is not ours stays" /mnt/other "$(uci get fstab.other.target)"

exit $failed
