// Keep odhcpd running when IPv6 is serving the LAN. mesh11sd used to stop
// it at boot even with mesh idle, and the IPv6 page only wrote UCI.
'use strict';

import { cursor } from 'uci';

function lan_serving() {
	const c = cursor();
	const ra = c.get('dhcp', 'lan', 'ra') ?? '';
	const dhcpv6 = c.get('dhcp', 'lan', 'dhcpv6') ?? '';
	return ra == 'server' || ra == 'relay' || dhcpv6 == 'server' || dhcpv6 == 'relay';
}

function sync_odhcpd() {
	const on = lan_serving();
	let ok = true;
	if (on) {
		ok = system('/etc/init.d/odhcpd enable >/dev/null 2>&1') == 0 && ok;
		ok = system('/etc/init.d/odhcpd restart >/dev/null 2>&1') == 0 && ok;
	}
	const running = system('pidof odhcpd >/dev/null 2>&1') == 0;
	return { enabled: on, running, ok, ...(ok ? {} : { error: 'odhcpd service command failed.' }) };
}

return {
	'milkflint.ipv6': {
		status: {
			call: function() {
				return {
					enabled: lan_serving(),
					running: system('pidof odhcpd >/dev/null 2>&1') == 0,
				};
			}
		},
		sync: {
			call: function() {
				return sync_odhcpd();
			}
		}
	}
};
