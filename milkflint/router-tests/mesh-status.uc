// Reads what mesh11sd 7.3.1 prints for "status": the routers of the mesh, and
// not the phones on them. Every number in it is text.
'use strict';

import { chmod, mkdir, writefile } from 'fs';
import * as mesh from '/usr/libexec/milkflint/mesh-status.uc';

const STATUS = {
	setup: { version: '7.3.1', node_type: 'MRP' },
	mesh_interfaces: {
		'm-11s-1': {
			mesh_id: '92d490daf46cfe534c56ddd669297e',
			active_peers: '2',
			peers: {
				'96:83:C4:A2:8E:CB': { next_hop: '96:83:c4:a2:8e:cb', hop_count: '1', airtime_metric: '1201', mpath_metric: '8193' },
				'96:83:c4:a2:8e:cc': { next_hop: '96:83:c4:a2:8e:cb', hop_count: '2', airtime_metric: '', mpath_metric: '9000' }
			},
			active_stations: '1',
			stations: { '11:22:33:44:55:66': { proxy_node: '96:83:c4:a2:8e:cb' } }
		}
	}
};

let failed = 0;
function same(what, got, want) {
	if (sprintf('%J', got) == sprintf('%J', want))
		return print(`ok ${what}\n`);
	print(`FAIL ${what}: ${got}, not ${want}\n`);
	failed++;
}

const peers = mesh.peers(STATUS, { '96:83:c4:a2:8e:cb': -61 });
same('only the mesh routers', map(peers, (p) => p.mac), [ '96:83:C4:A2:8E:CB', '96:83:c4:a2:8e:cc' ]);
same('the signal of a direct link', map(peers, (p) => p.signal), [ -61, null ]);
same('numbers are numbers', map(peers, (p) => [ p.metric, p.hops ]), [ [ 1201, 1 ], [ 9000, 2 ] ]);
// mesh11sd's report is no JSON for a mesh interface without a name: the kernel still lists its links
same('a link only the kernel knows', map(mesh.peers(null, { '52:00:00:00:03:00': -45 }), (p) => [ p.mac, p.signal, p.metric, p.hops ]), [ [ '52:00:00:00:03:00', -45, null, 1 ] ]);
same('an unknown cost is not a number', mesh.peers({ mesh_interfaces: { mesh0: { peers: { '42:00:00:00:00:00': { airtime_metric: '4294967295', mpath_metric: '4819', hop_count: '1' } } } } }, {})[0].metric, 4819);
same('the router itself is no other router', mesh.peers({ mesh_interfaces: { mesh0: { peers: { '52:54:00:00:02:01': { airtime_metric: '0', hop_count: '0' } } } } }, {}), []);
same('no mesh', mesh.peers(null, null), []);
same('no mesh interface', mesh.peers({ mesh_interfaces: {} }, {}), []);

// the map: a mesh router, one behind it, a wired access point, and one whose cable is not known
const A = '52:54:00:00:02:02', B = '52:54:00:00:03:03', WIRED = '10:00:00:00:00:01';
const seen = {
	mesh: {
		links: { [A]: { signal: -45, rate: 86.7, rx: 10, tx: 20 } },
		paths: { [A]: { via: A, hops: 1 }, [B]: { via: A, hops: 2 } },
		behind: { '52:54:00:01:02:02': A, '62:bd:21:36:d6:16': A }
	},
	roaming: { '192.168.1.9#hostapd.phy0-ap0': { n_assoc: 2 }, '192.168.1.9#hostapd.phy1-ap0': { n_assoc: 3 }, '192.168.1.3#hostapd.phy0-ap0': { n_assoc: 1 }, '192.168.1.4#x': {} },
	arp: { '192.168.1.9': WIRED, '192.168.1.3': '52:54:00:01:02:02' },
	names: { '52:54:00:01:02:02': { ip: '192.168.1.3', name: 'attic' }, '62:bd:21:36:d6:16': { ip: '192.168.1.50', name: 'phone' } }
};
const chart = mesh.chart(seen);
same('the map, by link', map(chart.nodes, (n) => [ n.id, n.link, n.via, n.hops ]), [ [ A, 'mesh', null, 1 ], [ B, 'mesh', A, 2 ], [ WIRED, 'wire', null, null ], [ '192.168.1.4', null, null, null ] ]);
same('the map, by name', map(chart.nodes, (n) => [ n.name, n.ip, n.devices ]), [ [ 'attic', '192.168.1.3', 1 ], [ null, null, null ], [ null, '192.168.1.9', 5 ], [ null, '192.168.1.4', 0 ] ]);
same('a name given on another address', mesh.chart({ mesh: { ...seen.mesh, behind: { '52:54:00:01:02:02': A } }, names: { '52:54:00:02:02:02': { ip: '192.168.63.2', name: 'loft' }, '52:54:00:01:02:02': { ip: '192.168.1.3', name: null } } }).nodes[0].name, 'loft');
same('this router is the main one', chart.main, null);
same('the main router over a cable', mesh.chart({ gateway: '192.168.1.1', arp: { '192.168.1.1': WIRED } }).main, WIRED);
same('the main router over the mesh', mesh.chart({ ...seen, gateway: '192.168.1.3' }).main, A);
same('the main router as mesh11sd has it', mesh.chart({ mesh: seen.mesh, portal: A }).main, A);
same('no other routers', mesh.chart({}), { main: null, nodes: [] });

const bin = ARGV[0];
mkdir(bin);
// BusyBox of this firmware has timeout, and that of the OpenWrt image here does not
writefile(`${bin}/timeout`, '#!/bin/sh\nshift\nexec "$@"\n');
chmod(`${bin}/timeout`, 0755);
const program = (text) => {
	writefile(`${bin}/mesh11sd`, `#!/bin/sh\ncat <<'X'\n${text}\nX\n`);
	chmod(`${bin}/mesh11sd`, 0755);
};
program(sprintf('%J', STATUS));
same('reads the program', mesh.read()?.setup?.node_type, 'MRP');
program('{ "setup":{');
same('broken output', mesh.read(), null);

exit(failed ? 1 : 0);
