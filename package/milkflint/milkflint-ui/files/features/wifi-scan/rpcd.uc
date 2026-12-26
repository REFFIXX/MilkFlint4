// rpcd plugin for the "wifi-scan" feature: start a scan of nearby Wi-Fi
// networks, and read what the last one found. The scan itself runs in the
// background (/usr/libexec/milkflint/wifi-scan), since it takes seconds and
// rpcd answers one call at a time; it writes its results to STATE.
//
// Callers pass access-point ifnames (not phy names): on MT7996 multi-radio
// the bands share one phy, so a phy list would scan the wrong interfaces.
'use strict';

import { mkdir, readfile, rename, writefile } from 'fs';

const STATE = '/tmp/milkflint/wifi-scan.json';
// a scan that hasn't finished by then died (wifi-scan allows ~90 s for three
// sequential bands plus busy retries)
const STALE_S = 120;

function state() {
	try {
		return json(readfile(STATE) ?? 'null');
	}
	catch (e) {
		return null;
	}
}

function now_ms() {
	const t = clock(true);
	return t[0] * 1000 + int(t[1] / 1000000);
}

function alive(pid) {
	return type(pid) == 'int' && pid > 0 && index(readfile(`/proc/${pid}/cmdline`) ?? '', 'wifi-scan') >= 0;
}

function running(s) {
	if (s?.state != 'running')
		return false;
	if (type(s.pid) == 'int' && s.pid > 0 && !alive(s.pid))
		return false;
	return time() - (s.started ?? 0) < STALE_S;
}

function valid_iface(name) {
	return type(name) == 'string'
		&& match(name, /^[A-Za-z0-9][A-Za-z0-9._-]{0,14}$/)
		&& readfile(`/sys/class/net/${name}/phy80211/name`) != null;
}

return {
	'milkflint.wifiscan': {
		// scan these access points, one band after another; their devices
		// hear nothing from them for the second or few each scan takes
		start: {
			args: { ifaces: [] },
			call: function(req) {
				const ifaces = req.args.ifaces;
				if (type(ifaces) != 'array' || !length(ifaces) || length(ifaces) > 8)
					return { error: 'invalid ifaces' };
				const unique = [];
				for (let name in ifaces) {
					if (!valid_iface(name))
						return { error: 'invalid iface' };
					if (index(unique, name) < 0)
						push(unique, name);
				}
				const prev = state();
				if (running(prev))
					return { error: 'busy' };
				// Radar scan takes the 5 GHz radio down into monitor mode; do
				// not start a nearby scan on the same wiphy until it finishes.
				try {
					const radar = json(readfile('/tmp/milkflint/radar-scan.json') ?? 'null');
					const radar_alive = type(radar?.pid) == 'int' && radar.pid > 0 &&
						index(readfile(`/proc/${radar.pid}/cmdline`) ?? '', 'radar-scan') >= 0;
					const radar_starting = radar?.state == 'starting' &&
						(time() - (radar.started ?? 0)) < 15;
					if (radar_starting || ((radar?.state == 'starting' || radar?.state == 'running') && radar_alive))
						return { error: 'radar-busy' };
				}
				catch (e) {}
				const started = time();
				const started_ms = now_ms();
				const seq = (type(prev?.seq) == 'int' ? prev.seq : 0) + 1;
				mkdir('/tmp/milkflint');
				writefile(`${STATE}.tmp`, sprintf('%J', { state: 'running', started, started_ms, seq, ifaces: unique }));
				rename(`${STATE}.tmp`, STATE);
				const rc = system([ 'start-stop-daemon', '-S', '-b', '-x', '/usr/libexec/milkflint/wifi-scan', '--', ...unique ]);
				if (rc != 0) {
					writefile(`${STATE}.tmp`, sprintf('%J', {
						state: 'failed',
						started,
						started_ms,
						seq,
						finished: time(),
						ifaces: unique,
						error: `could not start wifi scan (status ${rc})`
					}));
					rename(`${STATE}.tmp`, STATE);
					return { error: 'could not start wifi scan' };
				}
				return { started: true };
			}
		},
		// the last scan (state none, running, done or failed) and the router's clock
		results: {
			call: function() {
				const s = state() ?? { state: 'none' };
				if (s.state == 'running' && !running(s))
					s.state = 'failed';
				s.now = time();
				return s;
			}
		}
	}
};
