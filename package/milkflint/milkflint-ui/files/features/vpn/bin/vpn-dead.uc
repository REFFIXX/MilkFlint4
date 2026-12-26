// Dead-tunnel fallthrough for the VPN client (ui feature "vpn"):
// when wg_out is enabled, the peer's handshake is stale, and the kill switch
// is off, insert a higher-priority main-table rule for the tunnel mark so
// marked devices go out directly until a handshake returns. With the kill
// switch on, leave routing alone so traffic stays in the silent tunnel (no
// internet). The milkflint-vpn init runs check() on a timer.
'use strict';

import { access, writefile, unlink, popen } from 'fs';
import { cursor } from 'uci';

export const MARK = '0x10000000/0xf0000000';
// before the page's own rules (900-902)
export const PRIORITY = '899';
export const STALE = 180;
export const FLAG = '/tmp/milkflint-vpn-fallthrough';

function output(cmd) {
	const p = popen(cmd, 'r');
	if (!p)
		return '';
	const out = p.read('all') ?? '';
	p.close();
	return out;
}

function run(cmd) {
	output(cmd);
}

function tool() {
	return cursor().get('network', 'wg_out', 'proto') == 'amneziawg' ? '/usr/bin/awg' : '/usr/bin/wg';
}

// When the server last answered, by the router's clock; 0 if it never did
export function handshake_age() {
	let last = 0;
	// one line for each peer: its key, a tab, the time
	for (let row in split(output(`${tool()} show wg_out latest-handshakes 2>/dev/null`), '\n'))
		last = max(last, +(split(row, '\t')[1] ?? 0));
	return last;
};

// A tunnel that nobody uses sends nothing, so it looks as dead as one whose
// server is gone, and once devices go around it nothing would ever wake it.
// Turning the keepalive on is what makes WireGuard ask the server at once.
function wake() {
	const wg = tool();
	for (let row in split(output(`${wg} show wg_out persistent-keepalive 2>/dev/null`), '\n')) {
		const cols = split(row, '\t'), peer = cols[0], every = cols[1];
		if (!length(peer) || !length(every))
			continue;
		const set = (value) => system([ wg, 'set', 'wg_out', 'peer', peer, 'persistent-keepalive', value ]);
		set('off');
		set(every == 'off' ? '25' : every);
		if (every == 'off')
			set('off');
	}
}

export function kill_switch_on(c) {
	c ??= cursor();
	const r = c.get_all('network', 'wg_out_kill');
	return r != null && r.disabled != '1';
};

export function client_enabled(c) {
	c ??= cursor();
	const iface = c.get_all('network', 'wg_out');
	return iface != null && iface.disabled != '1' && iface.proto in [ 'wireguard', 'amneziawg' ];
};

function rule_present(family) {
	const cmd = family == 'inet6' ? 'ip -6 rule' : 'ip rule';
	const text = output(`${cmd} show 2>/dev/null`);
	return match(text, regexp(`(^|\\n)${PRIORITY}:[^\\n]*lookup main`)) != null;
}

function add_rules() {
	if (!rule_present('inet'))
		run(`ip rule add fwmark ${MARK} lookup main priority ${PRIORITY}`);
	if (!rule_present('inet6'))
		run(`ip -6 rule add fwmark ${MARK} lookup main priority ${PRIORITY}`);
	writefile(FLAG, '1\n');
}

function del_rules() {
	for (let i = 0; i < 64 && rule_present('inet'); i++)
		run(`ip rule del fwmark ${MARK} lookup main priority ${PRIORITY} 2>/dev/null`);
	for (let i = 0; i < 64 && rule_present('inet6'); i++)
		run(`ip -6 rule del fwmark ${MARK} lookup main priority ${PRIORITY} 2>/dev/null`);
	unlink(FLAG);
}

function is_stale() {
	const last = handshake_age();
	return last <= 0 || time() - last >= STALE;
}

/**
 * Apply or clear fallthrough. Returns 'direct' | 'block' | 'none', or 'asked'
 * with wait = false: the server is asked, and the timer looks for its answer.
 */
export function check(wait) {
	const c = cursor();
	if (!client_enabled(c)) {
		del_rules();
		return 'none';
	}
	let stale = is_stale();
	if (stale) {
		wake();
		for (let i = 0; i < 4 && stale && wait !== false; i++) {
			sleep(1000);
			stale = is_stale();
		}
	}
	if (!stale) {
		del_rules();
		return 'none';
	}
	if (kill_switch_on(c)) {
		del_rules();
		return 'block';
	}
	if (wait === false)
		return 'asked';
	add_rules();
	return 'direct';
};

export function clear() {
	del_rules();
};

export function active() {
	return access(FLAG) == true;
};
