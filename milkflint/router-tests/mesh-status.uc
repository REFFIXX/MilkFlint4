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
same('no mesh', mesh.peers(null, null), []);
same('no mesh interface', mesh.peers({ mesh_interfaces: {} }, {}), []);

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
