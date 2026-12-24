# Who can open a share, and change its files. usb-disk.sh starts this.

# on_disk FILE: is it in the share of anna? smbclient does not say when a delete fails.
on_disk() { [ -e "$disk/Private/$1" ] && echo yes || echo no; }

for fs in ext4 exfat; do
	new_disk $fs
	mkdir $disk/Public $disk/Private
	echo hello | tee $disk/Public/hello.txt >$disk/Private/hello.txt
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
