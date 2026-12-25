# A disk in the USB port, formatted and shared by the page's own methods.
disk() { rpc milkflint.usb status "@.disks[0].$1"; }
on() {
	want "the router sees the disk" '[ -n "$(disk id)" ]'
	rpc milkflint.usb format "{\"dev\":\"$(disk name)\",\"id\":\"$(disk id)\",\"fs\":\"ext4\",\"label\":\"VMDISK\",\"confirm\":\"erase\"}" @.started
	want "the format ends well" '[ "$(rpc milkflint.usb format_status @.state)" = complete ]' 90
	rpc milkflint.usb share_save "{\"section\":\"\",\"dev\":\"$(disk name)\",\"id\":\"$(disk id)\",\"path\":\"Films\",\"name\":\"Films\",\"access\":\"guests\",\"people\":[],\"guestWrite\":true,\"show\":true,\"make\":true,\"type\":\"shared\"}" @.ok
}
check() {
	is milkflint.usb.sharing 1
	want "the disk is connected" 'grep -q " /mnt/usb-" /proc/mounts'
	want "the share is there" 'rpc milkflint.usb status "@.shares[*].name" | grep -qx Films'
	want "sharing runs" 'running smbd && enabled samba4 && enabled wsdd2'
}
