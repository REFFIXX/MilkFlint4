// rpcd plugin for "modem": the USB modems and tethered phones that are
// connected now. It only reads sysfs. The pages write network, firewall, and
// mwan3 through uci, as for every other connection.
'use strict';

import { lsdir, readfile, readlink, stat } from 'fs';

const NET = '/sys/class/net';
const USB = '/sys/bus/usb/devices';

// Kernel driver -> how the connection is made. Phones, and modems that are a
// router themselves, answer DHCP. The others have to be dialled first.
const DRIVERS = {
	cdc_ether: 'dhcp',
	rndis_host: 'dhcp',
	cdc_ncm: 'dhcp',
	qmi_wwan: 'qmi',
	cdc_mbim: 'mbim',
};

function text(path) {
	return trim(readfile(path) ?? '');
}

function basename(path) {
	return path ? pop(split(path, '/')) : '';
}

function devices() {
	const out = [];
	for (let netdev in sort(lsdir(NET) ?? [])) {
		const dev = `${NET}/${netdev}/device`;
		const proto = DRIVERS[basename(readlink(`${dev}/driver`))];
		if (!proto)
			continue;
		// `device` is a link to the USB interface; its parent is the USB device.
		let control = '';
		for (let name in lsdir(`${dev}/usbmisc`) ?? [])
			if (match(name, /^cdc-wdm[0-9]+$/))
				control = `/dev/${name}`;
		push(out, {
			netdev,
			proto,
			control,
			maker: text(`${dev}/../manufacturer`),
			product: text(`${dev}/../product`),
			usb_id: `${text(`${dev}/../idVendor`)}:${text(`${dev}/../idProduct`)}`,
		});
	}
	return out;
}

// An iPhone needs a pairing service that is not in the image, so the page says so.
function iphone() {
	for (let name in lsdir(USB) ?? [])
		if (text(`${USB}/${name}/idVendor`) == '05ac' && match(text(`${USB}/${name}/product`), /iPhone/))
			return true;
	return false;
}

return {
	'milkflint.modem': {
		status: {
			call: function() {
				return {
					devices: devices(),
					iphone: iphone(),
					dialers: {
						qmi: stat('/lib/netifd/proto/qmi.sh') != null,
						mbim: stat('/lib/netifd/proto/mbim.sh') != null,
					},
				};
			}
		}
	}
};
