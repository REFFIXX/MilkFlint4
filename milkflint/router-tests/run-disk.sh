#!/bin/sh
# Runs the USB sharing tests that need a real disk and Samba:
#   milkflint/router-tests/run-disk.sh [SET ...]
# The sets are format, folders, shares, people, eject and media. Each one starts with a new router and new
# disks. Without a SET, all of them run, one after the other. GitHub runs one job for each.
# This starts OpenWrt in a container with more rights: to mount a loop device, and
# to set up the network.
# With the usual seccomp rules of Docker, Samba does not open a share.
# Do not use --privileged: it gives the container the disks of this computer, and
# one of them can be /dev/sda. The device rule permits only loop devices.
# /tmp is empty at the start, as on the router. The image has old Samba files there.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
features=$here/../../package/milkflint/milkflint-ui/files/features
name=milkflint-router-tests-disk

docker build -t $name --target disk - <"$here/Dockerfile"
box=
trap '[ -z "$box" ] || docker rm -f $box >/dev/null 2>&1' EXIT
failed=0
for set in ${*:-format folders shares people eject media}; do
	echo "== $set"
	# With the number of this run, so that two runs of a set do not use the same container.
	box=$name-$set-$$
	docker run -d --name $box --network none --cap-add SYS_ADMIN --cap-add NET_ADMIN \
		--security-opt apparmor=unconfined --security-opt seccomp=unconfined \
		--device /dev/loop-control --device-cgroup-rule 'b 7:* rwm' --tmpfs /tmp \
		-v "$here/sys-block:/sys/block:ro" \
		-v "$features/usb-share/bin/usb-disk.uc:/usr/libexec/milkflint/usb-disk.uc:ro" \
		-v "$features/usb-share/bin/usb-folders.uc:/usr/libexec/milkflint/usb-folders.uc:ro" \
		-v "$features/usb-share/bin/usb-samba.uc:/usr/libexec/milkflint/usb-samba.uc:ro" \
		-v "$features/usb-share/bin/usb-media.uc:/usr/libexec/milkflint/usb-media.uc:ro" \
		-v "$features/usb-share/rpcd.uc:/usr/share/rpcd/ucode/milkflint-usb-share:ro" \
		-v "$features/usb-share/uci-defaults:/etc/uci-defaults/90-milkflint-usb-share:ro" \
		-v "$features/usb-share/preinit:/lib/preinit/81_milkflint-usb-share:ro" \
		-v "$features/usb-share/hotplug.d/block/20-milkflint-usb-share:/etc/hotplug.d/block/20-milkflint-usb-share:ro" \
		-v "$here:/tests:ro" \
		$name >/dev/null
	docker exec $box ash /tests/usb-disk.sh $set || failed=1
	after=
	case $set in eject) after=restart ;; media) after=media-restart ;; esac
	if [ "$after" ]; then
		# A power cut. The disk files and the settings stay, and the mounts and /tmp go away.
		docker kill $box >/dev/null
		docker start $box >/dev/null
		docker exec $box ash /tests/usb-disk.sh $after || failed=1
	fi
	docker rm -f $box >/dev/null
	box=
done
exit $failed
