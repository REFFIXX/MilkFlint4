# The format of a disk, and what status then shows. usb-disk.sh starts this.

# format_wait: wait until the format is at its end.
format_wait() { while ubus call milkflint.usb format_status | grep -q running; do sleep 1; done; }

# format FILE-SYSTEM [NAME OF THE CASES]: format the disk, and wait until all events are done.
format() {
	check "${2:-$1}: format starts" true '@.started' format "$(format_args "$1" "NEW-$1" erase)"
	format_wait
	check "${2:-$1}: the format is complete" complete '@.state' format_status
	expect "${2:-$1}: the disk has the name that the person chose" "NEW-$1" "$(blkid -s LABEL -o value /dev/sda1)"
	sleep 6
	expect "${2:-$1}: the disk is still mounted later" yes "$([ "$(mounted)" ] && echo yes)"
}

# A new disk.
rm -r $sda/sda1
check "a disk with nothing on it needs no word" true '@.started' format "$(format_args ext4 DATA '')"
check "the page can show which disk it is" "Samsung SSD T7" '@.disk.model' format_status
check "a disk with no shares and no mount needs fewer steps" '[ "check", "part", "format", "mount" ]' '@.steps' format_status
format_wait
check "the last step is the end" 4 '@.at' format_status
check "the page can close the result" true '@.ok' format_close
check "then there is no format" idle '@.state' format_status
sleep 6
umount "$(mounted)"

# A disk with a file system and no partition table. The format must unmount the disk itself.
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
check "a format of a busy disk starts" true '@.started' format "$(format_args ext4 DATA erase)"
check "all steps are necessary" '[ "check", "stop", "unmount", "part", "format", "mount" ]' '@.steps' format_status
check "a format that runs cannot be closed" busy '@.error' format_close
format_wait
check "it stops because something uses the disk" busy '@.error' format_status
check "at this step" 2 '@.at' format_status
expect "then the disk is still mounted" "$disk" "$(mounted)"
expect "its share is still there" yes "$([ "$(section_of public)" ] && echo yes)"
expect "and the router still remembers the disk" "$disk" "$(uci -q get "fstab.mf_usb_${disk#/mnt/usb-}.target")"
check "the disk is not broken" false '@.disks[0].broken' status
exec 6<&-

# Somebody pulls the disk out while the router makes the partition.
sfdisk=$(command -v sfdisk)
mv "$sfdisk" /tmp/sfdisk
printf '#!/bin/sh\nexit 1\n' >"$sfdisk"
chmod +x "$sfdisk"
check "a format starts whose partition fails" true '@.started' format "$(format_args ext4 DATA erase)"
format_wait
check "it says that the files are probably gone" pulled '@.error' format_status
expect "its share is still there after that" yes "$([ "$(section_of public)" ] && echo yes)"
expect "and the router remembers the disk, so the page can show both" "$disk" "$(uci -q get "fstab.mf_usb_${disk#/mnt/usb-}.target")"
mv /tmp/sfdisk "$sfdisk"
check "the disk can be connected again" true '@.ok' mount '{"dev":"sda1","on":true}'
expect "at the same place" "$disk" "$(mounted)"

# The public share is the last one that is on. It goes away, and then the new file system fails.
check "the share on the other disk is paused" true '@.ok' share_pause '{"section":"second","paused":true}'
expect "sharing is on" 1 "$(uci get milkflint.usb.sharing)"
mkfs=$(command -v mkfs.ext4)
mv "$mkfs" /tmp/mkfs.ext4
# Here /dev/sda1 is a different device than /dev/sda, and still has the old files in its memory. So
# copy the start of the partition from the disk itself.
cat >"$mkfs" <<-'EOF'
	#!/bin/sh
	ubus call milkflint.usb format_status >/tmp/at-mkfs
	dd if=/dev/sda of=/tmp/start bs=1M skip=1 count=1 2>/dev/null
	dd if=/tmp/start of=/dev/sda1 bs=1M 2>/dev/null
	exit 1
EOF
chmod +x "$mkfs"
check "a format starts whose new file system fails" true '@.started' format "$(format_args ext4 DATA erase)"
format_wait
expect "during the format, the page can show the step" 4 "$(jsonfilter -i /tmp/at-mkfs -e '@.at')"
check "the files are gone" pulled '@.error' format_status
expect "the old file system is gone" '' "$(blkid -p -o value -s TYPE /tmp/start)"
check "the disk is not ready to use" true '@.disks[0].broken' status
expect "its share is gone" '' "$(section_of public)"
expect "without an active share, sharing is off" 0 "$(uci get milkflint.usb.sharing)"
samba_gone
rm "$mkfs"
mv /tmp/mkfs.ext4 "$mkfs"
format ext4 "after a failure"
check "after a failure: the disk is not broken any more" false '@.disks[0].broken' status
