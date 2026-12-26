// Safe native apk package manager (ui feature "packages"): lists installed
// packages with MilkFlint-pinned core builds locked, searches configured
// indexes, refreshes indexes, and installs/removes non-core packages while
// blocking mismatched snapshot kmod-* installs and protecting runtime deps.
'use strict';

import { popen, readfile } from 'fs';
import { cursor } from 'uci';
import * as kept from '/usr/libexec/milkflint/packages-keep.uc';

const DB = '/lib/apk/db/installed';
const WORLD = '/etc/apk/world';
const MAX_OUTPUT = 8000;
const MAX_RESULTS = 80;

// Packages essential to the router/UI/SSH/LCD that must never be removed or
// overwritten from public snapshot feeds via this UI.
const PROTECTED = {
	'base-files': true,
	'busybox': true,
	'dropbear': true,
	'ethtool': true,
	'glinet-panel-ui': true,
	'kernel': true,
	'libc': true,
	'libgcc1': true,
	'luci-base': true,
	'luci-theme-footstrap': true,
	'mesh11sd': true,
	'milkflint-bcrypt': true,
	'milkflint-ui': true,
	'milkflint4-lcd-control': true,
	'netifd': true,
	'openwrt-keyring': true,
	'procd': true,
	'rpcd': true,
	'rpcd-mod-iwinfo': true,
	'rpcd-mod-ucode': true,
	'ubus': true,
	'uci': true,
	'ucode': true,
	'ucode-mod-fs': true,
	'ucode-mod-nl80211': true,
	'ucode-mod-resolv': true,
	'ucode-mod-socket': true,
	'ucode-mod-uci': true,
	'uhttpd': true,
	'uhttpd-mod-ubus': true,
	'uhttpd-mod-ucode': true,
	'usteer': true,
	'wpad-mbedtls': true,
};

function sh_quote(s) {
	return "'" + replace(s, "'", "'\\''") + "'";
}

// Reject leading '-' so apk never interprets package names as CLI options.
function valid_pkg(name) {
	return type(name) == 'string' && match(name, /^[A-Za-z0-9][A-Za-z0-9._+-]{0,63}$/) != null;
}

function is_kmod(name) {
	return index(name, 'kmod-') == 0;
}

function read_pins() {
	const pins = {};
	for (let line in split(readfile(WORLD) ?? '', '\n')) {
		const t = trim(line);
		if (t == '' || substr(t, 0, 1) == '!')
			continue;
		const m = match(t, /^([A-Za-z0-9][A-Za-z0-9._+-]*)(@[A-Za-z0-9._-]+)?([=<>~]+)(.+)$/);
		if (m)
			pins[m[1]] = m[3] + m[4];
	}
	return pins;
}

function read_installed() {
	const pins = read_pins();
	const out = [];
	const text = readfile(DB) ?? '';
	let cur = {};
	const flush = () => {
		if (cur.name && cur.version) {
			const pinned = pins[cur.name] != null;
			out[length(out)] = {
				name: cur.name,
				version: cur.version,
				description: cur.description ?? '',
				size: match(cur.size ?? '', /^[0-9]+$/) ? +cur.size : 0,
				pinned,
				locked: pinned || !!PROTECTED[cur.name] || is_kmod(cur.name),
				is_kmod: is_kmod(cur.name)
			};
		}
		cur = {};
	};
	for (let line in split(text, '\n')) {
		if (line == '') {
			flush();
			continue;
		}
		const k = substr(line, 0, 2);
		const v = substr(line, 2);
		if (k == 'P:') cur.name = v;
		else if (k == 'V:') cur.version = v;
		else if (k == 'T:') cur.description = v;
		else if (k == 'I:') cur.size = v;
	}
	flush();
	return sort(out, (a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
}

function run_apk(cmd, timeout_s, from_head) {
	const limit = timeout_s ?? 60;
	const wrapped = `( exec ${cmd} 2>&1 ) & p=$!; ( s=""; trap 'kill $s 2>/dev/null; wait $s 2>/dev/null; exit 0' TERM; sleep ${limit} & s=$!; wait $s || exit 0; kill -TERM $p 2>/dev/null; sleep 1 & s=$!; wait $s || exit 0; kill -KILL $p 2>/dev/null ) >/dev/null 2>&1 & w=$!; wait $p; rc=$?; kill -TERM $w 2>/dev/null; wait $w 2>/dev/null; exit $rc`;
	const p = popen(wrapped, 'r');
	if (!p)
		return { ok: false, output: 'Could not run apk.', truncated: false };
	const raw = p.read('all') ?? '';
	const rc = p.close();
	if (rc == 143 || rc == 137)
		return { ok: false, output: 'Timed out waiting for apk. Check internet connectivity or retry.', truncated: false };
	const truncated = length(raw) > MAX_OUTPUT;
	return {
		ok: rc == 0,
		truncated,
		output: truncated ? (from_head ? substr(raw, 0, MAX_OUTPUT) : substr(raw, -MAX_OUTPUT)) : trim(raw)
	};
}

function search_packages(query) {
	const q = trim(query ?? '');
	if (type(q) != 'string' || !match(q, /^[A-Za-z0-9][A-Za-z0-9._+-]{1,47}$/))
		return { error: 'Enter 2–48 letters, digits, dots, underscores, plus, or dashes (starting with a letter or digit).', results: [] };
	const installed = {};
	for (let p in read_installed())
		installed[p.name] = p;
	const r = run_apk(`apk search -v -d -- ${sh_quote(q)}`, 20, true);
	if (!r.ok && r.output == '')
		return { error: 'Could not search packages.', results: [] };
	const out = [];
	const seen = {};
	for (let line in split(r.output ?? '', '\n')) {
		const t = trim(line);
		if (t == '')
			continue;
		// Typical apk search -v -d output: "tcpdump-4.99.5-r1 - Network monitoring..."
		const m = match(t, /^([A-Za-z0-9][A-Za-z0-9._+-]*)-([0-9][A-Za-z0-9._~+-]*)[ \t]+-[ \t]+(.*)$/);
		if (!m)
			continue;
		const name = m[1];
		const version = m[2];
		const description = m[3];
		if (!valid_pkg(name) || seen[name])
			continue;
		seen[name] = true;
		const inst = installed[name];
		push(out, {
			name,
			version,
			description,
			installed: inst != null,
			locked: inst?.locked == true || !!PROTECTED[name] || is_kmod(name),
			is_kmod: is_kmod(name)
		});
		if (length(out) >= MAX_RESULTS)
			break;
	}
	return { results: sort(out, (a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0) };
}

// What an upgrade does with the packages someone added.
function restore_status() {
	return {
		enabled: cursor().get('milkflint', 'packages', 'restore') != '0',
		added: map(kept.added(), (p) => ({ name: p.name, file: p.file })),
		pending: kept.pending(),
		failed: kept.failed()
	};
}

return {
	'milkflint.packages': {
		restore_status: {
			call: restore_status
		},
		set_restore: {
			args: { enabled: true },
			call: function(req) {
				const uci = cursor();
				uci.set('milkflint', 'packages', 'packages');
				uci.set('milkflint', 'packages', 'restore', req.args.enabled === false ? '0' : '1');
				uci.commit('milkflint');
				return restore_status();
			}
		},
		// again: try the ones that failed once more; otherwise forget them
		restore: {
			args: { again: true },
			call: function(req) {
				if (req.args.again === false) {
					system('/etc/init.d/milkflint-packages stop >/dev/null 2>&1');
					kept.forget();
				} else if (kept.retry())
					system('/etc/init.d/milkflint-packages restart >/dev/null 2>&1');
				return restore_status();
			}
		},
		list: {
			call: function() {
				const pkgs = read_installed();
				return { packages: pkgs };
			}
		},
		search: {
			args: { query: '' },
			call: function(req) {
				return search_packages(req.args.query);
			}
		},
		update: {
			call: function() {
				return run_apk('apk update', 60);
			}
		},
		install: {
			args: { name: '' },
			call: function(req) {
				const name = req.args.name;
				if (!valid_pkg(name))
					return { ok: false, output: 'Invalid package name.' };
				if (is_kmod(name))
					return {
						ok: false,
						output: 'Blocked: snapshot kmod-* kernel modules do not match MilkFlint4’s kernel 6.18.'
					};
				if (PROTECTED[name])
					return {
						ok: false,
						output: `Blocked: ${name} is a core protected package managed by the firmware image.`
					};
				const pins = read_pins();
				if (pins[name] != null)
					return {
						ok: false,
						output: `${name} is pinned to MilkFlint4’s built-in version (${pins[name]}).`
					};
				return run_apk(`apk add -- ${sh_quote(name)}`, 60);
			}
		},
		remove: {
			args: { name: '' },
			call: function(req) {
				const name = req.args.name;
				if (!valid_pkg(name))
					return { ok: false, output: 'Invalid package name.' };
				if (PROTECTED[name] || is_kmod(name))
					return {
						ok: false,
						output: `Blocked: ${name} is protected because the router depends on it.`
					};
				const pins = read_pins();
				if (pins[name] != null)
					return {
						ok: false,
						output: `${name} is pinned to MilkFlint4’s built-in build and cannot be removed here.`
					};
				return run_apk(`apk del -- ${sh_quote(name)}`, 60);
			}
		}
	}
};
