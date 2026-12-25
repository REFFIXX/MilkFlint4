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
	samba_ready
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
	samba_ready
	expect "$fs: then anna can save a file" yes "$(samba private "$anna" 'put /etc/passwd new.txt')"
	samba private "$anna" 'put /etc/passwd hello.txt' >/dev/null
	expect "$fs: anna can change a file that she did not make" yes "$(cmp -s /etc/passwd $disk/Private/hello.txt && echo yes)"
	expect "$fs: the new file is on the disk" yes "$(on_disk new.txt)"
	samba private "$anna" 'rm new.txt' >/dev/null
	expect "$fs: anna can delete it" no "$(on_disk new.txt)"
	expect "$fs: bob still cannot open the share of anna" no "$(samba private "$bob" ls)"
done

# wsdd2 shows the router to Windows. Its start script sleeps 5 seconds, and nobody may wait for that.
# wsdd2_is WANT: wait until it runs (yes) or not (no), and stays so for 7 seconds.
wsdd2_is() {
	same=0
	for i in $(seq 40); do
		pgrep wsdd2 >/dev/null && now=yes || now=no
		[ $now = $1 ] && same=$((same + 1)) || same=0
		[ $same = 7 ] && break
		sleep 1
	done
	echo $now
}
section=$(ubus call milkflint.usb status | jsonfilter -e '@.shares[@.name="private"].section')
expect "wsdd2 runs while sharing is on" yes "$(wsdd2_is yes)"
start=$(date +%s)
for read_only in true false true; do
	ubus call milkflint.usb save_share "$(share "$section" private $disk/Private $read_only false anna)" >/dev/null
done
check "sharing turns off after 3 changes" false '@.enabled' set_enabled '{"enabled":false}'
took=$(($(date +%s) - start))
expect "in less than 10 seconds" yes "$([ $took -lt 10 ] && echo yes)" "$took seconds"
expect "then wsdd2 stops" no "$(wsdd2_is no)"
expect "and does not start with the router" no "$(/etc/init.d/wsdd2 enabled && echo yes || echo no)"
for on in true false true; do
	ubus call milkflint.usb set_enabled "{\"enabled\":$on}" >/dev/null
done
expect "after on, off and on, wsdd2 runs" yes "$(wsdd2_is yes)"
expect "and starts with the router" yes "$(/etc/init.d/wsdd2 enabled && echo yes || echo no)"
for on in false true false; do
	ubus call milkflint.usb set_enabled "{\"enabled\":$on}" >/dev/null
done
expect "after off, on and off, it does not run" no "$(wsdd2_is no)"
ubus call milkflint.usb set_enabled '{"enabled":true}' >/dev/null
