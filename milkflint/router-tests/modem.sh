#!/bin/sh
# Calls the real USB modem plugin. run-modem.sh starts this in a container.
# sys-modem/ has a phone, a QMI and an MBIM modem, an iPhone, and a USB network
# card whose driver is not a modem's.
mkdir -p /var/run/ubus /lib/netifd/proto
rm -f /lib/netifd/proto/mbim.sh
touch /lib/netifd/proto/qmi.sh

ubusd &
until ubus list >/dev/null 2>&1; do sleep 1; done
rpcd &
ubus -t 10 wait_for milkflint.modem || { echo "The plugin did not load."; exit 1; }
answer=$(ubus call milkflint.modem status | tr -d '\n\t')

failed=0
check() {
	got=$(echo "$answer" | jsonfilter -e "$3" 2>/dev/null | tr '\n' ' ')
	[ "$got" = "$2 " ] && { echo "ok   $1"; return; }
	failed=1
	echo "FAIL $1"
	echo "     got '$got', not '$2 ', in: $answer"
}

check "the modems, and no other network device" "usb0 wwan0 wwan1" '@.devices[*].netdev'
check "how each one connects" "dhcp qmi mbim" '@.devices[*].proto'
check "a phone has no control port" "" '@.devices[0].control'
check "the control port of a QMI modem" "/dev/cdc-wdm0" '@.devices[1].control'
check "the control port of an MBIM modem" "/dev/cdc-wdm1" '@.devices[2].control'
check "the maker" "Google" '@.devices[0].maker'
check "the product" "Pixel 9" '@.devices[0].product'
check "the USB id" "1199:9091" '@.devices[2].usb_id'
check "an iPhone" "true" '@.iphone'
check "a dialler that is installed" "true" '@.dialers.qmi'
check "a dialler that is not" "false" '@.dialers.mbim'
exit "$failed"
