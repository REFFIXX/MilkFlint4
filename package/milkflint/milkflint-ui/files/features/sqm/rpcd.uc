// After a Smart Queue save: start or stop sqm-scripts, and keep hardware
// flow offload from bypassing CAKE. Turning the last queue off puts
// hardware offload back only if this method turned it off.
'use strict';

import { popen } from 'fs';
import { cursor } from 'uci';

function uci_get(expr) {
	const p = popen('uci -q get ' + expr, 'r');
	const v = trim(p?.read('all') ?? '');
	p?.close();
	return v;
}

function sh(cmd) {
	system(cmd + ' >/dev/null 2>&1');
}

function any_on() {
	let on = false;
	cursor().foreach('sqm', 'queue', function(s) {
		if (s.enabled == '1')
			on = true;
	});
	return on;
}

return {
	'milkflint.sqm': {
		sync: {
			call: function() {
				const on = any_on();
				const cur = uci_get('firewall.@defaults[0].flow_offloading_hw');
				const was = uci_get('milkflint.sqm.hw_was');
				if (on) {
					if (cur == '1') {
						sh('uci -q set milkflint.sqm=sqm');
						sh("uci -q set milkflint.sqm.hw_was='1'");
						sh("uci -q set firewall.@defaults[0].flow_offloading_hw='0'");
						sh('uci -q commit milkflint');
						sh('uci -q commit firewall');
						sh('/etc/init.d/firewall reload');
					}
					sh('/etc/init.d/sqm enable');
					sh('/etc/init.d/sqm restart');
				} else {
					if (was == '1') {
						if (uci_get('firewall.@defaults[0].flow_offloading') == '1') {
							sh("uci -q set firewall.@defaults[0].flow_offloading_hw='1'");
							sh('uci -q commit firewall');
							sh('/etc/init.d/firewall reload');
						}
						sh('uci -q delete milkflint.sqm.hw_was');
						sh('uci -q commit milkflint');
					}
					sh('/etc/init.d/sqm stop');
					sh('/etc/init.d/sqm disable');
				}
				return { enabled: on };
			}
		}
	}
};
