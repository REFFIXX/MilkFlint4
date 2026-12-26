// rpcd plugin for the "device" feature: what this router is and has. The menu,
// Home and the pages show what fits it. See bin/device-describe.uc.
'use strict';

import { access, basename, glob, open, readfile, readlink, stat, statvfs } from 'fs';
import { describe } from '/usr/libexec/milkflint/device-describe.uc';

const OWN = '/usr/share/milkflint/boards';
const PACKAGE = /^[a-z0-9][a-z0-9._+-]*$/;

let wpad_seen, wpad_time;

function parse(path) {
	try {
		return json(readfile(path) ?? 'null');
	} catch (e) {
		return null;
	}
}

// The fastest mode a card offers, from ethtool; a virtual card says nothing.
function fastest(device) {
	const p = access('/usr/sbin/ethtool') ? require('fs').popen(`ethtool ${device} 2>/dev/null`, 'r') : null;
	if (!p)
		return null;
	const text = p.read('all') ?? '';
	p.close();
	let max = 0, supported = false;
	for (let line in split(text, '\n')) {
		if (match(line, /Supported link modes:/))
			supported = true;
		else if (match(line, /:/))
			supported = false;
		if (supported)
			for (let m in match(line, /([0-9]+)base/g) ?? [])
				if (+m[1] > max)
					max = +m[1];
	}
	return max || null;
}

function devices() {
	const out = {}, conduits = {};
	for (let path in glob('/sys/class/net/*')) {
		const name = basename(path);
		// the kernel type of a switch port is dsa
		const uevent = readfile(`${path}/uevent`) ?? '';
		const dsa = index(uevent, 'DEVTYPE=dsa') >= 0;
		const physical = access(`${path}/device`) == true && !dsa && !access(`${path}/phy80211`) && !access(`${path}/wireless`);
		// a USB modem or a phone has a network card too
		const usb = index(readlink(`${path}/device/subsystem`) ?? '', '/usb') >= 0;
		if (!match(name, /^[A-Za-z0-9._-]+$/))
			continue;
		// any other device is listed too: a port of the board can be one
		const card = physical && !usb;
		out[name] = { dsa, physical: card, max: dsa || card ? fastest(name) : null };
		if (dsa)
			for (let lower in glob(`${path}/lower_*`))
				conduits[substr(basename(lower), 6)] = true;
	}
	for (let name in conduits)
		if (out[name])
			out[name].conduit = true;
	return out;
}

function memory() {
	const m = match(readfile('/proc/meminfo') ?? '', /MemTotal:[ \t]+([0-9]+)/);
	return m ? +m[1] * 1024 : null;
}

function storage() {
	const s = statvfs(access('/overlay/upper') ? '/overlay' : '/');
	return s ? { total: s.blocks * s.frsize, free: s.bavail * s.frsize } : null;
}

function sensors() {
	return {
		temperature: length(glob('/sys/class/hwmon/hwmon*/temp*_input', '/sys/class/thermal/thermal_zone*/temp')) > 0,
		fan: length(glob('/sys/class/hwmon/hwmon*/pwm1', '/sys/class/hwmon/hwmon*/fan1_input')) > 0
	};
}

// What the Wi-Fi program can do. OpenWrt's small one has no mesh security and
// no help for roaming. Asking starts a program ten times, so it is kept until
// the program changes.
function wpad() {
	const st = stat('/usr/sbin/hostapd');
	if (!st)
		return { installed: false };
	const key = `${st.mtime}-${st.size}`;
	if (wpad_time != key) {
		wpad_seen = { installed: true };
		for (let f in [ 'sae', 'owe', 'mesh', '11r', '11ax', '11be', 'eap', 'wps' ])
			wpad_seen[f] = system(`/usr/sbin/hostapd -v${f} >/dev/null 2>&1`) == 0;
		wpad_seen.mesh = system('/usr/sbin/wpa_supplicant -vmesh >/dev/null 2>&1') == 0;
		wpad_time = key;
	}
	return wpad_seen;
}

// Which of the packages that the pages ask about are here
function installed(want) {
	const out = {};
	if (!length(want))
		return out;
	const f = open('/lib/apk/db/installed', 'r');
	const have = {};
	if (f) {
		for (let line = f.read('line'); length(line); line = f.read('line'))
			if (substr(line, 0, 2) == 'P:')
				have[rtrim(substr(line, 2))] = true;
			else if (substr(line, 0, 2) == 'p:')
				for (let p in split(rtrim(substr(line, 2)), ' '))
					have[split(p, '=')[0]] = true;
		f.close();
	}
	for (let name in want)
		out[name] = have[name] == true;
	return out;
}

return {
	'milkflint.device': {
		describe: {
			args: { packages: [] },
			call: function(req) {
				const want = filter(req.args?.packages ?? [], (p) => type(p) == 'string' && match(p, PACKAGE));
				const board = parse('/etc/board.json') ?? {};
				const id = board.model?.id ?? '';
				return describe({
					board,
					own: match(id, /^[A-Za-z0-9,._+-]+$/) ? parse(`${OWN}/${id}.json`) : null,
					devices: devices(),
					memory: memory(),
					storage: storage(),
					sensors: sensors(),
					usb: length(glob('/sys/bus/usb/devices/usb*')) > 0,
					wpad: wpad(),
					packages: installed(slice(want, 0, 100))
				});
			}
		}
	}
};
