# The format of a disk, and what status then shows. usb-disk.sh starts this.

# format FILE-SYSTEM [NAME OF THE CASES]: format the disk, and wait until all events are done.
format() {
	check "${2:-$1}: format starts" true '@.started' format "{\"dev\":\"sda\",\"fs\":\"$1\",\"confirm\":\"sda\",\"id\":\"$(disk_id)\"}"
	while ubus call milkflint.usb format_status | grep -q running; do sleep 1; done
	check "${2:-$1}: the format is complete" complete '@.state' format_status
	sleep 6
	expect "${2:-$1}: the disk is still mounted later" yes "$([ "$(mounted)" ] && echo yes)"
}

# A disk with a file system and no partition table. The format must unmount the disk itself.
rm -r $sda/sda1
mkfs.ext4 -q -F /dev/sda || exit 1
check "a disk with no partition table can be mounted" true '@.ok' mount '{"dev":"sda","on":true}'
whole=$(sed -n 's|^/dev/sda \([^ ]*\).*|\1|p' /proc/mounts)
format ext4 "no partition table"
expect "no partition table: the disk itself is not mounted any more" '' "$(grep '^/dev/sda ' /proc/mounts)"
expect "no partition table: the router forgets the old file system" '' "$(uci -q get "fstab.mf_usb_${whole#/mnt/usb-}")"
mkdir $sda/sda1
echo 258048 >$sda/sda1/size

mkdir $disk2/Music
music >$disk2/Music/other.wav
stored_media mf_media_9 $disk2/Music

for fs in ext4 exfat; do
	format $fs
	# So that the later checks also run if the disk is not mounted.
	[ "$(mounted)" ] || check "$fs: mount" true '@.ok' mount '{"dev":"sda1","on":true}'
	disk=$(mounted)
	id=$(disk_id)
	expect "$fs: the format deletes the shares of this disk, and no other share" "second Music" "$(ubus call milkflint.usb status | jsonfilter -e '@.shares[*].name' | tr '\n' ' ' | sed 's/ $//')"
	expect "$fs: TVs find the music on the other disk after the format" other "$(tv_finds other)"
	mkdir $disk/Public $disk/Private
	echo hello | tee $disk/Public/hello.txt >$disk/Private/hello.txt
	check "$fs: status shows the partition" $disk '@.disks[0].parts[0].mount' status
	check "$fs: the page uses this partition" sda1 '@.disks[0].part' status
	free=$(($(ubus call milkflint.usb status | jsonfilter -e '@.disks[0].parts[0].free') / 1024))
	available=$(df -P -k $disk | awk 'NR==2 {print $4}')
	expect "$fs: the free space is what the disk can still take" yes "$([ $((free - available)) -gt -1024 ] && [ $((free - available)) -lt 1024 ] && echo yes)" "$free and $available kB"
	total=$(ubus call milkflint.usb status | jsonfilter -e '@.disks[0].parts[0].total')
	expect "$fs: status shows the space on the disk" yes "$([ "$total" -gt 90000000 ] && [ "$total" -le 132120576 ] && echo yes)" "$total"
	used=$(ubus call milkflint.usb status | jsonfilter -e '@.disks[0].parts[0].used')
	head -c 5000000 /dev/urandom >$disk/big && sync
	more=$(($(ubus call milkflint.usb status | jsonfilter -e '@.disks[0].parts[0].used') - used))
	expect "$fs: a file of 5 MB adds 5 MB to the used space" yes "$([ "$more" -ge 5000000 ] && [ "$more" -lt 6000000 ] && echo yes)" "$more"
	rm $disk/big
	check "$fs: a share for the next format to delete" true '@.ok' share_save "$(save '' Public public guests '' false)"
	check "$fs: and a media library" true '@.ok' share_save "$(save '' Public '' '' '' false true false media)"
done

# A person has a file of the disk open, so the format must stop and keep everything.
exec 6<$disk/Public/hello.txt
check "a format of a busy disk starts" true '@.started' format "{\"dev\":\"sda\",\"fs\":\"ext4\",\"confirm\":\"sda\",\"id\":\"$(disk_id)\"}"
while ubus call milkflint.usb format_status | grep -q running; do sleep 1; done
check "it stops because something uses the disk" busy '@.message' format_status
expect "then the disk is still mounted" "$disk" "$(mounted)"
expect "its share is still there" yes "$([ "$(section_of public)" ] && echo yes)"
expect "and the router still remembers the disk" "$disk" "$(uci -q get "fstab.mf_usb_${disk#/mnt/usb-}.target")"
exec 6<&-
