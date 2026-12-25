# Folders for TVs, with the real MiniDLNA. usb-disk.sh starts this, and then
# usb-media-restart.sh after a power cut.

# media PATH [MAKE]: the arguments of share_save for a media library on the first disk.
media() { printf '{"type":"media","dev":"sda","id":"%s","path":"%s","make":%s}' "$id" "$1" "${2:-false}"; }
running() { pgrep "$1" >/dev/null && echo yes || echo no; }

new_disk exfat
mkdir $disk/Films $disk/Public
music >$disk/Films/film.wav
music >$disk/Public/guest.wav
check "a share for guests" true '@.ok' share_save "$(save '' Public public guests '' true)"
samba_ready
expect "TVs do not get a share for guests" no "$(running minidlnad)"

check "a media library needs a folder that is there" path '@.error' share_save "$(media Nothing)"
check "and the disk that the page showed" changed '@.error' share_save "$(media Films | sed 's/262144/1000/')"
check "Films becomes a media library" mf_media_1 '@.section' share_save "$(media Films)"
expect "TVs find its music, and no other music" film "$(tv_finds film)"
check "a second media library, with a new folder" mf_media_2 '@.section' share_save "$(media "Mum's music" true)"
music >"$disk/Mum's music/song.wav"
expect "TVs find the music of both" "film song" "$(tv_finds "film song")"
expect "Samba did not restart" "$old_smbd" "$(pgrep -o smbd)"
expect "the network list has no media library" "public second" "$(smbclient -N -g -L //192.168.1.1 2>/dev/null | sed -n 's/^Disk|\([^|]*\)|.*/\1/p' | sort | tr '\n' ' ' | sed 's/ $//')"
check "status shows its type" media '@.shares[@.section="mf_media_1"].type' status
check "its folder" $disk/Films '@.shares[@.section="mf_media_1"].path' status
check "the folder as its name" Films '@.shares[@.section="mf_media_1"].name' status
check "and its disk" "mf_media_1" '@.disks[0].shares[@="mf_media_1"]' status
check "a share can have the name of a media library" true '@.ok' share_save "$(save '' Films films guests '' false)"
samba_ready

films='{"section":"mf_media_1","paused":'
check "a media library can be paused" true '@.ok' share_pause "${films}true}"
expect "TVs then find only the other one" song "$(tv_finds song)"
expect "status shows since when" yes "$([ $(($(date +%s) - $(ubus call milkflint.usb status | jsonfilter -e '@.shares[@.section="mf_media_1"].paused'))) -lt 60 ] && echo yes)"
check "the other one can be paused too" true '@.ok' share_pause '{"section":"mf_media_2","paused":true}'
expect "then MiniDLNA does not run" no "$(running minidlnad)"
check "a media library can be resumed" true '@.ok' share_pause "${films}false}"
expect "then TVs find its music again" film "$(tv_finds film)"
check "status shows that it is on" 0 '@.shares[@.section="mf_media_1"].paused' status

check "the disk can be ejected" true '@.ok' eject "{\"dev\":\"sda\",\"id\":\"$id\"}"
samba_ready
expect "then MiniDLNA does not run" no "$(running minidlnad)"
event remove sda1; event add sda1
expect "TVs find the music when the disk is connected again" film "$(tv_finds film)"

check "Films is paused again" true '@.ok' share_pause "${films}true}"
check "the complete disk can be a media library" mf_media_3 '@.section' share_save "$(media '')"
check "it has the name of the disk" "Samsung SSD T7" '@.shares[@.section="mf_media_3"].name' status
expect "TVs find all music of the disk" "film guest song" "$(tv_finds "film guest song")"
check "a media library can be deleted" true '@.ok' share_delete '{"section":"mf_media_3","accounts":[]}'
check "Films goes on" true '@.ok' share_pause "${films}false}"
expect "then TVs find only its music" film "$(tv_finds film)"
expect "and the files stay" yes "$([ -s "$disk/Mum's music/song.wav" ] && echo yes)"

# An upgrade from version 3.2.5, where a person chose one folder for TVs.
uci set milkflint.usb.dlna=1
uci set milkflint.usb.dlna_path=$disk/Public
uci commit milkflint
sh /etc/uci-defaults/90-milkflint-usb-share
expect "after the upgrade, the old settings are gone" '' "$(uci -q get milkflint.usb.dlna; uci -q get milkflint.usb.dlna_path)"
expect "and MiniDLNA is off" "0 no" "$(uci get minidlna.config.enabled) $(running minidlnad)"
expect "also after a restart" no "$(/etc/init.d/minidlna enabled && echo yes || echo no)"
check "a new choice turns it on" true '@.ok' share_pause "${films}false}"
expect "and TVs find the music" film "$(tv_finds film)"
sh /etc/uci-defaults/90-milkflint-usb-share
expect "the next upgrade does not turn it off" yes "$(running minidlnad)"
sync
