# The folders of a disk that can be shared. usb-disk.sh starts this.

# list PATH: the arguments of folder_list.
list() { printf '{"dev":"sda","id":"262144 99A1B2","path":"%s"}' "$1"; }
folders_of() { ubus call milkflint.usb folder_list "$(list "$1")" | jsonfilter -e '@.folders[*]'; }

for fs in ext4 exfat; do
	new_disk $fs
	check "$fs: an empty disk has no folders" empty '@.mode' folder_list "$(list '')"
	mkdir "$disk/.hidden" "$disk/System Volume Information"
	echo hello >"$disk/two  spaces.txt"
	[ $fs = ext4 ] && ln -s /etc "$disk/a  link"
	check "$fs: no folder is left out because of its name" false '@.skipped' folder_list "$(list '')"
	mkdir "$disk/two  spaces"
	check "$fs: a folder is left out because of its name" true '@.skipped' folder_list "$(list '')"
	check "$fs: and then the disk has no folder to share" empty '@.mode' folder_list "$(list '')"
	rm -r "${disk:?}/.hidden" "${disk:?}/System Volume Information" "${disk:?}/two  spaces"
	mkdir -p $disk/Photos/2024/Italy "$disk/Mum's photos" $disk/Été $disk/.hidden "$disk/System Volume Information" "$disk/two  spaces" "$disk/50%off"
	echo hello >$disk/file.txt
	[ $fs = ext4 ] && ln -s /etc $disk/link && ln -s Photos $disk/inside
	check "$fs: a small disk gives the complete tree" tree '@.mode' folder_list "$(list '')"
	expect "$fs: it has the folders that can be shared, and no others" "Mum's photos|Photos|Photos/2024|Photos/2024/Italy|Été|" "$(folders_of '' | tr '\n' '|')"
	check "$fs: the folders in a folder" 2024 '@.folders[*]' folder_list "$(list Photos)"
	check "$fs: a folder with an apostrophe has no folders in it" '[ ]' '@.folders' folder_list "$(list "Mum's photos")"
	check "$fs: a path cannot leave the disk" path '@.error' folder_list "$(list ../../etc)"
	check "$fs: also not after a folder that is there" path '@.error' folder_list "$(list Photos/../../../etc)"
	check "$fs: a hidden folder is refused" path '@.error' folder_list "$(list .hidden)"
	check "$fs: a file is refused" path '@.error' folder_list "$(list file.txt)"
	check "$fs: a folder that is not there is refused" path '@.error' folder_list "$(list Nothing)"
	[ $fs = ext4 ] && check "$fs: a link is refused" path '@.error' folder_list "$(list link)"

	mkdir $disk/Photos/2024/Italy/Rome
	check "$fs: more than 3 levels give one level" levels '@.mode' folder_list "$(list '')"
	rmdir $disk/Photos/2024/Italy/Rome
	for i in $(seq 35); do mkdir "$disk/Photos/$i"; done
	check "$fs: 40 folders give the complete tree" tree '@.mode' folder_list "$(list '')"
	mkdir $disk/Photos/36
	check "$fs: more than 40 folders give one level" levels '@.mode' folder_list "$(list '')"
	expect "$fs: which has only the names of that level" "Mum's photos|Photos|Été|" "$(folders_of '' | tr '\n' '|')"
	check "$fs: a short level is complete" false '@.more' folder_list "$(list '')"
	check "$fs: a level says when a folder is left out" true '@.skipped' folder_list "$(list '')"
	check "$fs: but not for a different level" false '@.skipped' folder_list "$(list Photos)"
	mkdir $disk/Music
	for i in $(seq 640); do mkdir "$disk/Music/Artist $i"; done
	check "$fs: a long level has more folders" true '@.more' folder_list "$(list Music)"
	expect "$fs: it stops at 200" 200 "$(folders_of Music | wc -l)"

	check "$fs: the disk can be unmounted" '' '@.mount' mount '{"dev":"sda1","on":false}'
	check "$fs: a different disk is refused" changed '@.error' folder_list '{"dev":"sda","id":"1000 X","path":""}'
	expect "$fs: and is not mounted" '' "$(mounted)"
	check "$fs: a disk that is not mounted is mounted first" true '@.ok' folder_list "$(list '')"
	expect "$fs: in its own folder" "$disk" "$(mounted)"
done

# Without the option, the kernel gives Samba the names on a FAT disk as Latin-1.
mount -t vfat /dev/sda1 /mnt 2>/dev/null # Here the kernel loads vfat for this, which must fail.
new_disk vfat
expect "vfat: names with accents are UTF-8" yes "$(grep -q '^/dev/sda1 .*utf8' /proc/mounts && echo yes)" "$(grep '^/dev/sda1 ' /proc/mounts)"
expect "vfat: also when OpenWrt mounts the disk" utf8 "$(uci -q get "fstab.mf_usb_${disk#/mnt/usb-}.options")"
