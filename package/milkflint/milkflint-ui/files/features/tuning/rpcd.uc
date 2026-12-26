// Performance tuning for Flint 4: stock firewall flow offload, OpenWrt
// packet steering, CPU governor, TCP congestion control, and conntrack limit.
// No WED and no board hotplug.
'use strict';

import { cursor } from 'uci';
import { lsdir, mkdir, popen, readfile, writefile } from 'fs';
import * as fan from '/usr/libexec/milkflint/fan.uc';

const CT_DEFAULT_PATH = '/tmp/milkflint-conntrack-default';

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

function tcp_ccs() {
	const raw = trim(readfile('/proc/sys/net/ipv4/tcp_available_congestion_control') ?? '');
	const out = [];
	for (let c in split(raw, /[ \t]+/))
		if (c != '')
			push(out, c);
	return out;
}

function tcp_cc() {
	return trim(readfile('/proc/sys/net/ipv4/tcp_congestion_control') ?? '');
}

function read_int(path) {
	const v = trim(readfile(path) ?? '');
	return match(v, /^[0-9]+$/) ? +v : 0;
}

function remember_default_ct() {
	if (readfile(CT_DEFAULT_PATH) == null && sh('uci -q get milkflint.tuning.conntrack_max') == '') {
		const cur = read_int('/proc/sys/net/netfilter/nf_conntrack_max');
		if (cur > 0)
			writefile(CT_DEFAULT_PATH, `${cur}\n`);
	}
}

function flow_active() {
	const out = sh('nft list flowtables inet fw4 2>/dev/null');
	return match(out, /flowtable[ \t]+/) != null;
}

function ensure_tuning_section() {
	if (!sh('uci -q get milkflint.tuning'))
		system('uci -q set milkflint.tuning=tuning');
}

function ensure_fw_defaults() {
	if (!sh('uci -q get firewall.@defaults[0]'))
		system('uci -q set firewall.defaults=defaults');
}

function status() {
	const ct_saved = sh('uci -q get milkflint.tuning.conntrack_max');
	return {
		flow: flag('firewall.@defaults[0].flow_offloading'),
		flowHw: flag('firewall.@defaults[0].flow_offloading_hw'),
		flowActive: flow_active(),
		steering: sh('uci -q get network.@globals[0].packet_steering') || '0',
		governor: governor(),
		governors: governors(),
		tcpCc: tcp_cc(),
		tcpCcs: tcp_ccs(),
		conntrackMax: read_int('/proc/sys/net/netfilter/nf_conntrack_max'),
		conntrackCount: read_int('/proc/sys/net/netfilter/nf_conntrack_count'),
		conntrackSetting: match(ct_saved, /^[0-9]+$/) ? ct_saved : '',
		sqmOn: sqm_on(),
		fan: fan.status(),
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
	let wrote = false;
	for (let cpu in lsdir('/sys/devices/system/cpu') ?? []) {
		if (!match(cpu, /^cpu[0-9]+$/))
			continue;
		if (system(`printf '%s' '${name}' > /sys/devices/system/cpu/${cpu}/cpufreq/scaling_governor 2>/dev/null`) == 0)
			wrote = true;
	}
	if (!wrote || governor() != name)
		return false;
	ensure_tuning_section();
	system(`uci -q set milkflint.tuning.governor='${name}'`);
	system('uci -q commit milkflint');
	return true;
}

function set_tcp_cc(name) {
	if (!match(name, /^[a-z0-9_]+$/))
		return false;
	const allowed = tcp_ccs();
	let ok = false;
	for (let c in allowed)
		if (c == name)
			ok = true;
	if (!ok)
		return false;
	if (system(`printf '%s' '${name}' > /proc/sys/net/ipv4/tcp_congestion_control 2>/dev/null`) != 0)
		return false;
	if (tcp_cc() != name)
		return false;
	ensure_tuning_section();
	system(`uci -q set milkflint.tuning.tcp_cc='${name}'`);
	system('uci -q commit milkflint');
	mkdir('/etc/sysctl.d', 0o755);
	writefile('/etc/sysctl.d/99-milkflint-tuning.conf', `net.ipv4.tcp_congestion_control=${name}\n`);
	return true;
}

function set_conntrack_max(raw) {
	if (type(raw) != 'string')
		return false;
	remember_default_ct();
	const v = trim(raw);
	if (v == '') {
		system('uci -q delete milkflint.tuning.conntrack_max');
		system('uci -q commit milkflint');
		const def_v = read_int(CT_DEFAULT_PATH);
		if (def_v > 0) {
			if (system(`printf '%s' '${def_v}' > /proc/sys/net/netfilter/nf_conntrack_max 2>/dev/null`) != 0)
				return false;
		}
		return true;
	}
	if (!match(v, /^[0-9]+$/))
		return false;
	const n = +v;
	if (n < 16384 || n > 524288)
		return false;
	if (system(`printf '%s' '${n}' > /proc/sys/net/netfilter/nf_conntrack_max 2>/dev/null`) != 0)
		return false;
	if (read_int('/proc/sys/net/netfilter/nf_conntrack_max') != n)
		return false;
	ensure_tuning_section();
	system(`uci -q set milkflint.tuning.conntrack_max='${n}'`);
	system('uci -q commit milkflint');
	return true;
}

return {
	'milkflint.tuning': {
		status: {
			call: function() {
				remember_default_ct();
				return status();
			}
		},
		// The temperatures at which the fan goes to each speed. The board's own ones are not saved.
		fan: {
			args: { low: 0, medium: 0, high: 0 },
			call: function(req) {
				const temps = fan.parse(req.args.low, req.args.medium, req.args.high);
				if (!temps)
					return { error: 'temperatures' };
				if (!fan.set(temps))
					return { error: 'fan' };
				const c = cursor();
				if (c.get('milkflint', 'tuning') == null)
					c.set('milkflint', 'tuning', 'tuning');
				if (join(' ', temps) == join(' ', fan.DEFAULT))
					c.delete('milkflint', 'tuning', 'fan');
				else
					c.set('milkflint', 'tuning', 'fan', join(' ', temps));
				if (!c.commit('milkflint'))
					return { error: 'write' };
				return { ok: true, fan: fan.status() };
			}
		},
		apply: {
			args: { flow: false, flowHw: false, steering: '0', governor: '', tcpCc: '', conntrackSetting: '', setConntrack: false },
			call: function(req) {
				const warnings = [];
				const sqm = sqm_on();
				const flow = req.args.flow == true;
				let hw = (flow && req.args.flowHw == true) ? '1' : '0';
				let blocked = false;
				if (req.args.flowHw == true && sqm) {
					hw = '0';
					blocked = true;
				}
				const steer = (req.args.steering == '1' || req.args.steering == '2') ? req.args.steering : '0';
				ensure_fw_defaults();
				system(`uci -q set firewall.@defaults[0].flow_offloading='${flow ? '1' : '0'}'`);
				system(`uci -q set firewall.@defaults[0].flow_offloading_hw='${hw}'`);
				system('uci -q commit firewall');
				// Clear stale SQM hardware-offload restore marker if user explicitly turned flow/hw off.
				if (!flow || req.args.flowHw != true) {
					system('uci -q delete milkflint.sqm.hw_was');
					system('uci -q commit milkflint');
				}
				if (system('/etc/init.d/firewall reload >/dev/null 2>&1') != 0)
					push(warnings, 'Firewall reload returned a non-zero exit code.');
				system('uci -q get network.@globals[0] >/dev/null 2>&1 || uci -q set network.globals=globals');
				system(`uci -q set network.@globals[0].packet_steering='${steer}'`);
				system('uci -q commit network');
				system('/etc/init.d/network reload >/dev/null 2>&1 &');
				if (req.args.governor && !set_governor(req.args.governor))
					push(warnings, `Could not apply CPU governor "${req.args.governor}".`);
				if (req.args.tcpCc && !set_tcp_cc(req.args.tcpCc))
					push(warnings, `Could not apply TCP congestion control "${req.args.tcpCc}".`);
				if (req.args.setConntrack == true && !set_conntrack_max(req.args.conntrackSetting ?? ''))
					push(warnings, 'Could not apply connection tracking limit.');
				const out = status();
				out.blocked = blocked;
				if (length(warnings) > 0)
					out.warnings = warnings;
				return out;
			}
		}
	}
};
