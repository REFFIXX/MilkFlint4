// Opt-in native LuCI. Off by default: /www/cgi-bin/luci stays the MilkFlint
// redirect. With uhttpd-mod-ucode, ucode_prefix wins over that CGI while
// LuCI access is on, and removing it restores the redirect. Supports an
// optional auto-off maintenance timer (milkflint.luci.until) enforced in the
// background and discovers installed third-party LuCI apps from
// /usr/share/luci/menu.d/*.json.
'use strict';

import { lsdir, readfile, stat, unlink } from 'fs';
import { cursor } from 'uci';

const PREFIX = '/cgi-bin/luci=/usr/share/ucode/luci/uhttpd.uc';
const MENU_DIR = '/usr/share/luci/menu.d';
const MAX_MINUTES = 10080;
const LANG_PID = '/var/run/milkflint-luci-language.pid';
const LANG_OUT = '/tmp/milkflint-luci-language.log';

// Core LuCI menus handled natively by MilkFlint4 (hidden from the third-party app launcher).
const CORE_MENUS = {
	'luci-base.json': true,
	'luci-mod-status.json': true,
	'luci-mod-system.json': true,
	'luci-mod-network.json': true,
	'luci-mod-admin-full.json': true,
	'luci-theme-footstrap.json': true,
	'luci-app-firewall.json': true,
	'luci-app-opkg.json': true,
	'luci-app-package-manager.json': true,
	'luci-app-ddns.json': true,
	'luci-app-burrow.json': true,
	'luci-app-log-viewer.json': true,
	'luci-app-attendedsysupgrade.json': true,
};

function ensure_section(c) {
	if (c.get('milkflint', 'luci') == null)
		c.set('milkflint', 'luci', 'luci');
}

function prefix_present() {
	const v = cursor().get('uhttpd', 'main', 'ucode_prefix');
	if (type(v) == 'array') {
		for (let item in v)
			if (item == PREFIX)
				return true;
		return false;
	}
	return v == PREFIX;
}

function enabled() {
	return cursor().get('milkflint', 'luci', 'access') == '1';
}

function until_ts() {
	const v = cursor().get('milkflint', 'luci', 'until');
	const n = (type(v) == 'string' && match(v, /^[0-9]+$/)) ? +v : 0;
	return n > 0 ? n : null;
}

function restart_uhttpd() {
	// Reply first: a restart drops the connection this call is on.
	system('(sleep 1; /etc/init.d/uhttpd restart) >/dev/null 2>&1 &');
}

function set_prefix(on) {
	const c = cursor();
	const cur = c.get('uhttpd', 'main', 'ucode_prefix');
	const next = [];
	if (type(cur) == 'array') {
		for (let item in cur)
			if (item != PREFIX)
				push(next, item);
	}
	else if (type(cur) == 'string' && cur != '' && cur != PREFIX) {
		push(next, cur);
	}
	if (on)
		push(next, PREFIX);
	if (length(next) > 0)
		c.set('uhttpd', 'main', 'ucode_prefix', next);
	else
		c.delete('uhttpd', 'main', 'ucode_prefix');
	c.commit('uhttpd');
}

function schedule_auto_off(until) {
	const delay = until - time();
	if (delay <= 0)
		return;
	// Detached check verifies milkflint.luci.until still matches before
	// disabling, so changing the timer or disabling early never misfires.
	const q = `'${PREFIX}'`;
	system(`(sleep ${delay}; [ "$(uci -q get milkflint.luci.until)" = "${until}" ] && [ "$(uci -q get milkflint.luci.access)" = "1" ] && { uci -q set milkflint.luci.access='0'; uci -q delete milkflint.luci.until; uci -q commit milkflint; uci -q del_list uhttpd.main.ucode_prefix=${q}; uci -q commit uhttpd; /etc/init.d/uhttpd restart; }) >/dev/null 2>&1 &`);
}

function set_access(on, until) {
	const c = cursor();
	ensure_section(c);
	c.set('milkflint', 'luci', 'access', on ? '1' : '0');
	if (on && until != null && until > 0)
		c.set('milkflint', 'luci', 'until', `${until}`);
	else
		c.delete('milkflint', 'luci', 'until');
	c.commit('milkflint');
	set_prefix(on);
	const applied = prefix_present();
	restart_uhttpd();
	if (on && applied && until != null && until > 0)
		schedule_auto_off(until);
	return applied;
}

function discover_apps() {
	const out = [];
	const seen = {};
	for (let name in sort(lsdir(MENU_DIR) ?? [])) {
		if (!match(name, /\.json$/) || CORE_MENUS[name])
			continue;
		const raw = readfile(`${MENU_DIR}/${name}`);
		if (!raw)
			continue;
		let data = null;
		try {
			data = json(raw);
		}
		catch (e) {
			continue;
		}
		if (type(data) != 'object')
			continue;
		let best = null;
		let best_score = -1;
		for (let path, entry in data) {
			if (type(path) != 'string' || !match(path, /^admin\/[A-Za-z0-9_\/-]+$/))
				continue;
			if (type(entry) != 'object' || type(entry.title) != 'string' || entry.title == '')
				continue;
			const depth = length(split(path, '/'));
			// Prefer leaf entries with an explicit action and depth >= 3 over
			// shared parent stubs like "admin/services".
			const score = (entry.action != null ? 10 : 0) + (depth >= 3 ? 5 : 0) - depth * 0.1;
			if (score > best_score) {
				best_score = score;
				best = {
					id: replace(name, /\.json$/, ''),
					title: entry.title,
					path,
					file: name
				};
			}
		}
		if (best != null && !seen[best.path]) {
			seen[best.path] = true;
			push(out, best);
		}
	}
	return sort(out, (a, b) => a.title < b.title ? -1 : a.title > b.title ? 1 : 0);
}

// LuCI's language, and whether one is being fetched (bin/luci-language)
function language() {
	const pid = trim(readfile(LANG_PID) ?? '');
	const out = trim(readfile(LANG_OUT) ?? '');
	const busy = match(pid, /^[0-9]+$/) != null && stat(`/proc/${pid}`) != null;
	return {
		code: replace(cursor().get('luci', 'main', 'lang') ?? 'auto', '_', '-'),
		busy,
		error: busy || out == '' ? '' : substr(out, -400)
	};
}

return {
	'milkflint.luci': {
		status: {
			call: function() {
				const on = enabled();
				const until = until_ts();
				const expired = on && until != null && time() >= until;
				return { enabled: on, prefix: prefix_present(), until: on ? until : null, expired };
			}
		},
		enable: {
			args: { minutes: 0 },
			call: function(req) {
				const raw = req.args?.minutes;
				const mins = (raw == null) ? 0
					: (type(raw) == 'int' || type(raw) == 'double') ? int(raw)
					: -1;
				if (mins < 0 || mins > MAX_MINUTES)
					return { enabled: enabled(), prefix: prefix_present(), until: until_ts(), error: 'Invalid timer duration.' };
				const until = mins > 0 ? (time() + mins * 60) : null;
				const ok = set_access(true, until);
				return {
					enabled: enabled(),
					prefix: ok,
					until,
					...(ok ? {} : { error: 'Could not update uhttpd configuration for LuCI access.' })
				};
			}
		},
		disable: {
			call: function() {
				set_access(false, null);
				return { enabled: false, prefix: false, until: null };
			}
		},
		language: {
			call: language
		},
		set_language: {
			args: { code: '' },
			call: function(req) {
				const code = req.args.code;
				if (type(code) != 'string' || !match(code, /^[a-z]{2,4}(-[a-z]{2})?$/))
					return { ...language(), error: 'Choose a language from the list.' };
				if (!language().busy) {
					unlink(LANG_OUT);
					// here already, so the page sees it at work from the first answer
					system(`/usr/libexec/milkflint/luci-language ${code} </dev/null >/dev/null 2>&1 & echo $! > ${LANG_PID}`);
				}
				return language();
			}
		},
		apps: {
			call: function() {
				return { apps: discover_apps() };
			}
		}
	}
};
