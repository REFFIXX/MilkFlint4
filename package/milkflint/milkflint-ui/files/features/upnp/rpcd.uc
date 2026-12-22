// rpcd plugin for the "upnp" feature: the port mappings devices have opened
// through UPnP / NAT-PMP (miniupnpd's lease file), and clearing them.
'use strict';

import { readfile, unlink } from 'fs';
import { cursor } from 'uci';

function lease_file() {
	return cursor().get('upnpd', 'config', 'upnp_lease_file') ?? '/var/run/miniupnpd.leases';
}

function lease_file6() {
	return cursor().get('upnpd', 'config', 'upnp_lease_file6') ?? '/var/run/miniupnpd.leases6';
}

return {
	'milkflint.upnp': {
		mappings: {
			call: function() {
				const out = [];
				// PROTO:EXT_PORT:INT_IP:INT_PORT:EXPIRES:DESCRIPTION
				for (let line in split(readfile(lease_file()) ?? '', '\n')) {
					const f = split(line, ':', 6);
					if (length(f) < 6)
						continue;
					const expires = +f[4];
					// seconds left by the router's clock; null: the mapping never expires
					const remaining = (expires > 0) ? ((expires > time()) ? expires - time() : 0) : null;
					push(out, { family: 'ipv4', proto: f[0], ext_port: +f[1], int_addr: f[2], int_port: +f[3], remaining, description: f[5] });
				}
				// IPv6 pinholes have their own lease format:
				// PROTO;INTERNAL_ADDRESS;INTERNAL_PORT;REMOTE_ADDRESS;REMOTE_PORT;UID;EXPIRES;DESCRIPTION
				for (let line in split(readfile(lease_file6()) ?? '', '\n')) {
					const trimmed = trim(line);
					if (trimmed == '')
						continue;
					const f = split(trimmed, ';', 8);
					if (length(f) < 8)
						continue;
					const proto = f[0] == '6' ? 'TCP' : f[0] == '17' ? 'UDP' : uc(f[0]);
					const expires = +f[6];
					const remaining = (expires > 0) ? ((expires > time()) ? expires - time() : 0) : null;
					push(out, {
						family: 'ipv6', proto, ext_port: +f[4], int_addr: f[1], int_port: +f[2],
						remote_addr: f[3], uid: +f[5], remaining, description: f[7]
					});
				}
				const running = system('pidof miniupnpd >/dev/null 2>&1') == 0;
				return { mappings: out, running };
			}
		},
		// The page writes upnpd.config.enabled. That is not the init script:
		// first boot disables /etc/init.d/miniupnpd, and procd only reloads a
		// service it has already started. Turning the page on has to enable
		// and start it; turning it off has to stop it, or the WAN hotplug
		// brings it back.
		sync: {
			call: function() {
				const on = cursor().get('upnpd', 'config', 'enabled') == '1';
				let ok = true;
				if (on) {
					ok = system('/etc/init.d/miniupnpd enable >/dev/null 2>&1') == 0 && ok;
					ok = system('/etc/init.d/miniupnpd restart >/dev/null 2>&1') == 0 && ok;
				}
				else {
					ok = system('/etc/init.d/miniupnpd stop >/dev/null 2>&1') == 0 && ok;
					ok = system('/etc/init.d/miniupnpd disable >/dev/null 2>&1') == 0 && ok;
				}
				const running = system('pidof miniupnpd >/dev/null 2>&1') == 0;
				return { enabled: on, running, ok, ...(ok ? {} : { error: 'miniupnpd service command failed.' }) };
			}
		},
		clear: {
			call: function() {
				const on = cursor().get('upnpd', 'config', 'enabled') == '1';
				let ok = system('/etc/init.d/miniupnpd stop > /dev/null 2>&1') == 0;
				if (ok) {
					unlink(lease_file());
					unlink(lease_file6());
				}
				if (on)
					ok = system('/etc/init.d/miniupnpd start > /dev/null 2>&1') == 0 && ok;
				return { cleared: ok, ...(ok ? {} : { error: 'Could not stop or restart miniupnpd while clearing mappings.' }) };
			}
		}
	}
};
