// Opt-in native LuCI. Off by default: /www/cgi-bin/luci stays the MilkFlint
// redirect. With uhttpd-mod-ucode, ucode_prefix wins over that CGI while
// ACCESS Luci is on, and removing it restores the redirect.
'use strict';

import { cursor } from 'uci';

const PREFIX = '/cgi-bin/luci=/usr/share/ucode/luci/uhttpd.uc';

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

function restart_uhttpd() {
	// Reply first: a restart drops the connection this call is on.
	system('(sleep 1; /etc/init.d/uhttpd restart) >/dev/null 2>&1 &');
}

function set_prefix(on) {
	const q = `'${PREFIX}'`;
	system(`uci -q del_list uhttpd.main.ucode_prefix=${q}`);
	if (on)
		system(`uci -q add_list uhttpd.main.ucode_prefix=${q}`);
	system('uci -q commit uhttpd');
}

return {
	'milkflint.luci': {
		status: {
			call: function() {
				return { enabled: enabled(), prefix: prefix_present() };
			}
		},
		enable: {
			call: function() {
				const c = cursor();
				ensure_section(c);
				c.set('milkflint', 'luci', 'access', '1');
				c.commit('milkflint');
				set_prefix(true);
				restart_uhttpd();
				return { enabled: true, prefix: true };
			}
		},
		disable: {
			call: function() {
				const c = cursor();
				ensure_section(c);
				c.set('milkflint', 'luci', 'access', '0');
				c.commit('milkflint');
				set_prefix(false);
				restart_uhttpd();
				return { enabled: false, prefix: false };
			}
		}
	}
};
