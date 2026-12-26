// Mesh status: wrap mesh11sd's JSON status for the MilkFlint mesh page,
// plus a safe reload after UCI changes to mesh11sd.setup.
'use strict';

import { access, readfile } from 'fs';
import { cursor } from 'uci';
import { connect } from 'ubus';
import * as mesh from '/usr/libexec/milkflint/mesh-status.uc';

function local_role(st) {
	const c = cursor();
	c.load('mesh11sd');
	const portal = c.get('mesh11sd', 'setup', 'portal_detect') ?? '1';
	const auto = c.get('mesh11sd', 'setup', 'auto_config') ?? '0';
	// MRP: the main router; MPE: a router that joined it
	const code = st?.setup?.node_type;
	return {
		portalDetect: portal,
		autoConfig: auto,
		portalType: (code == '' || code == 'N/A') ? null : code,
		hostname: trim(readfile('/proc/sys/kernel/hostname') ?? '') || null,
		meshId: c.get('mesh11sd', 'setup', 'auto_mesh_id') ?? null
	};
}

return {
	'milkflint.mesh': {
		status: {
			call: function() {
				const installed = access('/usr/sbin/mesh11sd', 'x') == true
					|| access('/etc/init.d/mesh11sd', 'x') == true;
				const bus = connect();
				const running = installed && mesh.running(bus);
				const st = running ? mesh.read() : null;
				const peers = mesh.peers(st, mesh.signals());
				bus?.disconnect();
				return { installed, running, local: local_role(st), peers };
			}
		},
		map: {
			call: function() {
				const bus = connect();
				const out = mesh.map_of(bus);
				bus?.disconnect();
				return out;
			}
		},
		reload: {
			call: function() {
				system('/etc/init.d/mesh11sd reload >/dev/null 2>&1 || mesh11sd config_reload >/dev/null 2>&1 || true');
				return { reloaded: true };
			}
		},
		sync: {
			call: function() {
				const on = cursor().get('mesh11sd', 'setup', 'enabled') == '1';
				let ok = true;
				if (on) {
					ok = system('/etc/init.d/mesh11sd enable >/dev/null 2>&1') == 0 && ok;
					ok = system('/etc/init.d/mesh11sd restart >/dev/null 2>&1') == 0 && ok;
				} else {
					ok = system('/etc/init.d/mesh11sd stop >/dev/null 2>&1') == 0 && ok;
					ok = system('/etc/init.d/mesh11sd disable >/dev/null 2>&1') == 0 && ok;
				}
				const ra = cursor().get('dhcp', 'lan', 'ra') ?? '';
				const dhcpv6 = cursor().get('dhcp', 'lan', 'dhcpv6') ?? '';
				if (ra == 'server' || ra == 'relay' || dhcpv6 == 'server' || dhcpv6 == 'relay') {
					system('/etc/init.d/odhcpd enable >/dev/null 2>&1');
					system('/etc/init.d/odhcpd start >/dev/null 2>&1');
				}
				const bus = connect();
				const running = mesh.running(bus);
				bus?.disconnect();
				return { enabled: on, running, ok };
			}
		}
	}
};
