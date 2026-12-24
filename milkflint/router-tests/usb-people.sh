# Shares with people, guests and pause. usb-disk.sh starts this. ben is a new account on the
# first file system.
ben='-U ben%password4'
can_change='{"name":"anna","write":true,"password":""}'
can_read='{"name":"ben","write":false,"password":"password4"}'
people="$can_change,$can_read"
as_json() { ubus call milkflint.usb status | jsonfilter -e "$1"; }
section_of() { as_json "@.shares[@.name=\"$1\"].section"; }

# save SECTION PATH NAME ACCESS PEOPLE GUESTS-CAN-WRITE [SHOW [MAKE [TYPE]]]: the arguments of share_save.
save() {
	printf '{"section":"%s","dev":"sda","id":"262144 99A1B2","path":"%s","name":"%s","access":"%s","people":[%s],"guestWrite":%s,"show":%s,"make":%s,"type":"%s"}' \
		"$1" "$2" "$3" "$4" "$5" "$6" "${7:-true}" "${8:-false}" "${9:-shared}"
}

# who_can_open NAME-OF-THE-CASES: read and write each share with the real Samba.
who_can_open() {
	rm -f "${disk:?}"/*/[a-g].txt
	expect "$1: anna can save" yes "$(samba fam "$anna" 'put /etc/passwd a.txt')"
	expect "$1: ben can read" yes "$(samba fam "$ben" 'get a.txt /dev/null')"
	expect "$1: ben cannot save" no "$(samba fam "$ben" 'put /etc/passwd b.txt')"
	expect "$1: bob is not on the list" no "$(samba fam "$bob" ls)"
	expect "$1: a guest cannot open it" no "$(samba fam -N ls)"
	expect "$1: people and guests: anna can save" yes "$(samba both "$anna" 'put /etc/passwd a.txt')"
	expect "$1: people and guests: ben can read" yes "$(samba both "$ben" 'get a.txt /dev/null')"
	expect "$1: people and guests: ben cannot save" no "$(samba both "$ben" 'put /etc/passwd b.txt')"
	expect "$1: people and guests: a guest can read" yes "$(samba both -N 'get a.txt /dev/null')"
	expect "$1: people and guests: a guest cannot save" no "$(samba both -N 'put /etc/passwd g.txt')"
	expect "$1: guests can write: a guest can save" yes "$(samba all -N 'put /etc/passwd g.txt')"
	expect "$1: guests can write: anna can save too" yes "$(samba all "$anna" 'put /etc/passwd a.txt')"
	expect "$1: guests only: a guest can save" yes "$(samba open -N 'put /etc/passwd g.txt')"
	expect "$1: guests only, read: a guest can read" yes "$(samba look -N 'get hello.txt /dev/null')"
	expect "$1: guests only, read: a guest cannot save" no "$(samba look -N 'put /etc/passwd g.txt')"
	expect "$1: guests only, read: anna cannot save" no "$(samba look "$anna" 'put /etc/passwd c.txt')"
	list=$(smbclient -N -L //192.168.1.1 2>/dev/null)
	expect "$1: the network list has a share" 1 "$(echo "$list" | grep -c '^	both ')"
	expect "$1: a hidden share is not in it" 0 "$(echo "$list" | grep -c hidden)"
	expect "$1: a hidden share opens by its name" yes "$(samba hidden "$anna" ls)"
}

for fs in ext4 exfat; do
	new_disk $fs
	mkdir "$disk/Public"
	echo hello >"$disk/Public/hello.txt"
	check "$fs: a share needs a folder that is there" path '@.error' share_save "$(save '' Nothing fam accounts "$people" false)"
	check "$fs: a share cannot leave the disk" path '@.error' share_save "$(save '' ../../etc fam accounts "$people" false)"
	expect "$fs: a refused share is not stored" '' "$(section_of fam)"
	check "$fs: a share for two people, with a new folder" true '@.ok' share_save "$(save '' "Mum's photos" fam accounts "$people" false true true)"
	expect "$fs: the folder is on the disk" yes "$([ -d "$disk/Mum's photos" ] && echo yes)"
	check "$fs: a share for people and guests" true '@.ok' share_save "$(save '' Public both both "$people" false)"
	mkdir "$disk/All" "$disk/Open"
	check "$fs: a share where guests can write" true '@.ok' share_save "$(save '' All all both "$people" true)"
	check "$fs: a share for guests only" true '@.ok' share_save "$(save '' Open open guests '' true)"
	check "$fs: a share that guests can only read" true '@.ok' share_save "$(save '' Public look guests '' false)"
	check "$fs: a hidden share" true '@.ok' share_save "$(save '' Open hidden accounts "$can_change" false false)"
	samba_ready
	who_can_open "$fs"

	fam=$(section_of fam)
	check "$fs: status shows the people" '[ { "name": "anna", "write": true }, { "name": "ben", "write": false } ]' '@.shares[@.name="fam"].people' status
	check "$fs: and also when guests can open the share" '[ { "name": "anna", "write": true }, { "name": "ben", "write": false } ]' '@.shares[@.name="both"].people' status
	check "$fs: status shows who can open a share" both '@.shares[@.name="both"].access' status
	check "$fs: status shows that guests can write" true '@.shares[@.name="all"].guestWrite' status
	check "$fs: status shows a share that is hidden" false '@.shares[@.name="hidden"].show' status
	check "$fs: status shows a share that is on" 0 '@.shares[@.name="fam"].paused' status

	check "$fs: a share can be paused" true '@.ok' share_pause "{\"section\":\"$fam\",\"paused\":true}"
	samba_ready
	expect "$fs: a paused share does not open" no "$(samba fam "$anna" ls)"
	check "$fs: it keeps its people" '[ { "name": "anna", "write": true }, { "name": "ben", "write": false } ]' '@.shares[@.name="fam"].people' status
	expect "$fs: status shows since when" yes "$([ $(($(date +%s) - $(as_json '@.shares[@.name="fam"].paused'))) -lt 60 ] && echo yes)"
	expect "$fs: another share stays open" yes "$(samba both -N ls)"
	check "$fs: a paused share can be changed" true '@.ok' share_save "{\"section\":\"$fam\",\"type\":\"shared\",\"name\":\"fam2\",\"access\":\"accounts\",\"people\":[$can_change],\"guestWrite\":false,\"show\":true}"
	samba_ready
	expect "$fs: and stays paused" no "$(samba fam2 "$anna" ls)"
	expect "$fs: while another share opens" yes "$(samba both -N ls)"
	check "$fs: it can be resumed" true '@.ok' share_pause "{\"section\":\"$fam\",\"paused\":false}"
	samba_ready
	expect "$fs: after resume it opens" yes "$(samba fam2 "$anna" ls)"
	expect "$fs: a person who is not on the list any more cannot open it" no "$(samba fam2 "$ben" ls)"
	check "$fs: a change without a disk keeps the folder" "$disk/Mum's photos" '@.shares[@.name="fam2"].path' status

	rm -r "${disk:?}/All"
	check "$fs: status shows that a folder is gone" true '@.shares[@.name="all"].missing' status
	check "$fs: and that another one is there" false '@.shares[@.name="both"].missing' status

	backup=$(save '' Backup backups accounts "$can_change" false true true tm)
	if [ $fs = ext4 ]; then
		check "$fs: Time Machine gets its own folder" true '@.ok' share_save "$backup"
		samba_ready
		expect "$fs: anna can save a backup" yes "$(samba backups "$anna" 'put /etc/passwd a.txt')"
		expect "$fs: a guest cannot open the backups" no "$(samba backups -N ls)"
		expect "$fs: Samba offers it to Time Machine" 1 "$(sed -n '/^\[backups\]/,/^$/p' /var/etc/smb.conf | grep -c 'fruit:time machine = yes')"
		check "$fs: status shows its type" tm '@.shares[@.name="backups"].type' status
	else
		check "$fs: Time Machine is refused" format '@.error' share_save "$backup"
		expect "$fs: and makes no folder" no "$([ -e "$disk/Backup" ] && echo yes || echo no)"
	fi

	check "$fs: an account that a share uses cannot be deleted" in_use '@.error' delete_account '{"name":"ben"}'
	check "$fs: a share can be deleted" true '@.ok' share_delete "{\"section\":\"$(section_of all)\",\"accounts\":[\"ben\"]}"
	expect "$fs: the share is gone" '' "$(section_of all)"
	expect "$fs: ben stays, because another share uses the account" yes "$(samba both "$ben" ls)"
done

# The newer Samba package has another template: it does not permit accounts without a password.
template=/etc/samba/smb.conf.template
sed -i -e '/^\tnull passwords/d' -e 's/^\tsecurity = user/&\n\tclient ipc min protocol = SMB2\n\tsmb encrypt = default\n\tserver signing = default\n\tserver smb encrypt = default/' $template
check "with the newer template, a share gets its old choices back" true '@.ok' share_save "$(save "$fam" "Mum's photos" fam accounts "$people" false)"
mkdir -p "$disk/All"
check "with the newer template, a share where guests can write" true '@.ok' share_save "$(save '' All all both "$people" true)"
samba_ready
expect "Samba uses the newer template" "0 4" "$(grep -c '^.null passwords' /var/etc/smb.conf) $(grep -cE '^.(client ipc min protocol|smb encrypt|server signing|server smb encrypt) = ' /var/etc/smb.conf)"
who_can_open "newer template"

for name in fam both all; do
	check "the share $name of ben is deleted" true '@.ok' share_delete "{\"section\":\"$(section_of $name)\",\"accounts\":[\"ben\"]}"
done
expect "with the last share, the account goes away" '' "$(as_json '@.accounts[@.name="ben"].name')"
expect "also in the files of the router" '' "$(grep -h '^ben:' /etc/passwd /etc/group /etc/samba/smbpasswd)"
expect "the user of anna stays" 2 "$(grep -h '^anna:' /etc/passwd /etc/group | wc -l)"
expect "all can read the list of users" -rw-r--r-- "$(ls -l /etc/passwd | cut -c1-10)"
check "the share of anna stays" hidden '@.shares[@.name="hidden"].name' status

# Pause the last active share.
for section in $(as_json '@.shares[*].section'); do
	check "$section is paused" true '@.ok' share_pause "{\"section\":\"$section\",\"paused\":true}"
done
samba_gone
expect "with no active share, sharing is off" 0 "$(uci get milkflint.usb.sharing)"
expect "and Samba does not run" no "$(pgrep smbd >/dev/null && echo yes || echo no)"
check "one share goes on" true '@.ok' share_pause "{\"section\":\"$(section_of hidden)\",\"paused\":false}"
samba_ready
expect "then sharing is on" 1 "$(uci get milkflint.usb.sharing)"
expect "and the share opens" yes "$(samba hidden "$anna" ls)"
expect "and no other share" no "$(samba look -N ls)"

# Version 3.2.5 deleted an account, but not its user in /etc/passwd.
smbpasswd -x bob >/dev/null
check "a name from a deleted account can be used again" true '@.ok' share_save "$(save '' Open bobs accounts '{"name":"bob","write":true,"password":"password2"}' false)"
samba_ready
expect "and bob can open his share" yes "$(samba bobs "$bob" ls)"

# An upgrade from version 3.2.4, where sharing was off for all shares. Its shares have no names
# in samba4. One of them is for all disks.
new_disk ext4
mkdir "$disk/Old" "$disk/New"
# old_share OPTION=VALUE ...: a share as version 3.2.4 wrote it.
old_share() {
	uci add samba4 sambashare >/dev/null
	for option in "$@" create_mask=0664 dir_mask=0775; do uci set "samba4.@sambashare[-1].$option"; done
	uci commit samba4
}
old_share name=old path=/mnt/ read_only=no guest_ok=yes
old_share name=annas path="$disk/Old" read_only=no guest_ok=no users=anna write_list=anna
check "3.2.4: sharing is on" true '@.enabled' set_enabled '{"enabled":true}'
samba_ready
expect "3.2.4: a guest can open all disks" yes "$(samba old -N ls)"
uci -q delete milkflint.defaults.usb_pause_off_shares
sh /etc/uci-defaults/90-milkflint-usb-share
expect "sharing was on: the old shares do not change" 'sambashare sambashare' "$(uci -X show samba4 | sed -n "s/^samba4\.cfg[^.]*=\(.*share\)$/\1/p" | tr '\n' ' ' | sed 's/ $//')"
check "3.2.4: sharing is off" false '@.enabled' set_enabled '{"enabled":false}'
uci -q delete milkflint.defaults.usb_pause_off_shares
uci commit milkflint
sh /etc/uci-defaults/90-milkflint-usb-share
old=$(section_of old)
expect "sharing was off: no share is active" '' "$(uci show samba4 | grep =sambashare)"
expect "the old shares get names that stay" 'mf_ mf_' "$(echo "$old $(section_of annas)" | tr -d 0-9)"
expect "status shows since when" yes "$([ "$(as_json '@.shares[@.name="old"].paused')" -gt 1700000000 ] && echo yes)"
check "status shows the choices of an old share for guests" guests '@.shares[@.name="old"].access' status
check "that they can write" true '@.shares[@.name="old"].guestWrite' status
check "and of an old share with an account" '[ { "name": "anna", "write": true } ]' '@.shares[@.name="annas"].people' status
check "a new share" true '@.ok' share_save "$(save '' New new guests '' true)"
samba_ready
expect "opens" yes "$(samba new -N ls)"
expect "and does not open the old ones" 'no no' "$(samba old -N ls) $(samba annas "$anna" ls)"
check "the old page can still change an old share" true '@.ok' save_share "$(share "$old" old "$disk/Old" true true '')"
samba_ready
expect "it stays paused" no "$(samba old -N ls)"
expect "while the new share opens" yes "$(samba new -N ls)"
check "the sharing switch of the old page" true '@.enabled' set_enabled '{"enabled":true}'
samba_ready
expect "opens it" yes "$(samba old -N ls)"
uci set milkflint.usb.sharing=0
sh /etc/uci-defaults/90-milkflint-usb-share
expect "the change of old shares comes only one time" sambashare "$(uci get "samba4.$old")"
