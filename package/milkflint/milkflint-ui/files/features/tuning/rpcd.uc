// Performance tuning for Flint 4: stock firewall flow offload, OpenWrt
// packet steering, and the CPU governor. No WED and no board hotplug.
'use strict';

import { cursor } from 'uci';
import { lsdir, popen, readfile } from 'fs';

function sh(cmd) {
	const p = popen(cmd, 'r');
	const v = trim(p?.read('all') ?? '');
	p?.close();
	return v;
}

function flag(expr) {
	return sh('uci -q get ' + expr) == '1';
}

function sqm_on() {
	let on = false;
	cursor().foreach('sqm', 'queue', function(s) {
		if (s.enabled == '1')
			on = true;
	});
	return on;
}

function governors() {
	const raw = trim(readfile('/sys/devices/system/cpu/cpu0/cpufreq/scaling_available_governors') ?? '');
	const out = [];
	for (let g in split(raw, /[ \t]+/))
		if (g != '')
			push(out, g);
	return out;
}

function governor() {
	return trim(readfile('/sys/devices/system/cpu/cpu0/cpufreq/scaling_governor') ?? '');
}

function status() {
	return {
		flow: flag('firewall.@defaults[0].flow_offloading'),
		flowHw: flag('firewall.@defaults[0].flow_offloading_hw'),
		steering: sh('uci -q get network.@globals[0].packet_steering') || '0',
		governor: governor(),
		governors: governors(),
		sqmOn: sqm_on(),
	};
}

function set_governor(name) {
	if (!match(name, /^[a-z0-9_]+$/))
		return false;
	const allowed = governors();
	let ok = false;
	for (let g in allowed)
		if (g == name)
			ok = true;
	if (!ok)
		return false;
	for (let cpu in lsdir('/sys/devices/system/cpu') ?? []) {
		if (!match(cpu, /^cpu[0-9]+$/))
			continue;
		system(`printf '%s' '${name}' > /sys/devices/system/cpu/${cpu}/cpufreq/scaling_governor 2>/dev/null`);
	}
	system('uci -q set milkflint.tuning=tuning');
	system(`uci -q set milkflint.tuning.governor='${name}'`);
	system('uci -q commit milkflint');
	return true;
}

return {
	'milkflint.tuning': {
		status: {
			call: function() {
				return status();
			}
		},
		apply: {
			args: { flow: false, flowHw: false, steering: '0', governor: '' },
			call: function(req) {
				const sqm = sqm_on();
				let hw = req.args.flowHw ? '1' : '0';
				let blocked = false;
				if (hw == '1' && sqm) {
					hw = '0';
					blocked = true;
				}
				const steer = (req.args.steering == '1' || req.args.steering == '2') ? req.args.steering : '0';
				system(`uci -q set firewall.@defaults[0].flow_offloading='${req.args.flow ? '1' : '0'}'`);
				system(`uci -q set firewall.@defaults[0].flow_offloading_hw='${hw}'`);
				system('uci -q commit firewall');
				system('/etc/init.d/firewall reload >/dev/null 2>&1');
				system('uci -q get network.@globals[0] >/dev/null 2>&1 || uci -q set network.globals=globals');
				system(`uci -q set network.@globals[0].packet_steering='${steer}'`);
				system('uci -q commit network');
				system('/etc/init.d/network reload >/dev/null 2>&1 &');
				if (req.args.governor)
					set_governor(req.args.governor);
				const out = status();
				out.blocked = blocked;
				return out;
			}
		}
	}
};
