// Firewall log. The package (luci-app-log-viewer) has no ubus object of its
// own: it logs through nftables and answers through helper programs. This
// wraps those helpers. The inits follow the page's switch: milkflint-firewall-log
// matches them at boot, and sync after a save.
'use strict';

import { access, chmod, open, popen, readfile, rename, unlink, mkdir, writefile } from 'fs';
import { cursor } from 'uci';

function sh(cmd) {
	const p = popen(cmd, 'r');
	if (!p)
		return '';
	const v = p.read('all') ?? '';
	p.close();
	return v;
}

function read_json(raw) {
	if (raw == '')
		return null;
	try {
		return json(raw);
	}
	catch (e) {
		return null;
	}
}

function one_of(value, allowed, fallback) {
	if (type(value) != 'string')
		return fallback;
	for (let item in allowed) {
		if (item == value)
			return value;
	}
	return fallback;
}

function clip_search(value) {
	if (type(value) != 'string')
		return '';
	let out = '';
	let i = 0;
	while (i < length(value) && length(out) < 64) {
		const c = substr(value, i, 1);
		if (match(c, /^[0-9A-Za-z:._ -]$/s))
			out += c;
		i++;
	}
	return out;
}

function field(line, key) {
	let re = null;
	if (key == 'SRC')
		re = /(^|[ \t])SRC=([^ \t]+)/;
	else if (key == 'DST')
		re = /(^|[ \t])DST=([^ \t]+)/;
	else if (key == 'DPT')
		re = /(^|[ \t])DPT=([^ \t]+)/;
	else if (key == 'PROTO')
		re = /(^|[ \t])PROTO=([^ \t]+)/;
	else
		return '';
	const m = match(line, re);
	return m ? m[2] : '';
}

function verdict_of(line) {
	if (index(line, 'INFRA_PORT_OTHER:') >= 0)
		return 'other';
	if (index(line, 'INFRA_PORT_BLOCK:') >= 0)
		return 'blocked';
	if (index(line, 'INFRA_PORT_HIT:') >= 0)
		return 'probe';
	if (match(line, /(ALLOWED|ALLOW:|ACCEPTED|ACCEPT:|PASSED|PASS:)/))
		return 'allowed';
	if (match(line, /(DROP|REJECT|BLOCK)/))
		return 'blocked';
	return 'probe';
}

function row_of(line, geo) {
	const tm = match(line, /^([A-Z][a-z]{2}[ \t]+\S+[ \t]+\d+[ \t]+[0-9:]+[ \t]+\d{4})/);
	const source = field(line, 'SRC');
	const dpt = field(line, 'DPT');
	const place = geo[source];
	return {
		time: tm ? tm[1] : '',
		verdict: verdict_of(line),
		source: source,
		destination: field(line, 'DST'),
		port: match(dpt, /^[0-9]+$/s) ? +dpt : 0,
		protocol: uc(field(line, 'PROTO')),
		country: place?.country ?? '',
		country_code: place?.code ?? ''
	};
}

// The downloaded database, or until there is one, the one in the image.
function geo_env() {
	if (access('/usr/share/GeoIP/GeoLite2-Country.mmdb', 'r') == true)
		return '';
	return access('/usr/share/milkflint/geoip/GeoLite2-Country.mmdb', 'r') == true
		? 'GEOIP_DB_DIR=/usr/share/milkflint/geoip ' : '';
}

function geo_for(sources) {
	let args = '';
	let n = 0;
	for (let ip, _v in sources) {
		if (n >= 40)
			break;
		if (!match(ip, /^[0-9A-Fa-f:.]+$/s) || length(ip) > 45)
			continue;
		args += ' ' + ip;
		n++;
	}
	const geo = {};
	let found = false;
	if (n == 0 || access('/usr/bin/flint4-geoip', 'x') != true)
		return { map: geo, found: found };
	for (let line in split(sh(geo_env() + '/usr/bin/flint4-geoip --batch' + args), '\n')) {
		const obj = read_json(trim(line));
		if (type(obj) != 'object' || type(obj.ip) != 'string')
			continue;
		const country = type(obj.country_name) == 'string' ? obj.country_name : '';
		const code = type(obj.country_code) == 'string' ? obj.country_code : '';
		geo[obj.ip] = { country: country, code: code };
		if (country != '' || code != '')
			found = true;
	}
	return { map: geo, found: found };
}

const KEY = '/etc/milkflint/maxmind.key';

function key_ok(value) {
	return type(value) == 'string' && length(value) > 0 && length(value) <= 80 && match(value, /^[A-Za-z0-9_]+$/s) != null;
}

function has_key() {
	return access(KEY, 'r') == true;
}

const UPDATE_STATUS = '/tmp/log-viewer/geoip-update.status';

function zones_ready() {
	return access('/usr/share/GeoIP/zones/.ready', 'r') == true;
}

return {
	'milkflint.firewalllog': {
		status: {
			call: function() {
				const installed = access('/usr/sbin/infra-port-watch', 'x') == true;
				let watch = null;
				if (installed)
					watch = read_json(trim(sh('/usr/sbin/infra-port-watch get')));
				let geo = null;
				if (access('/usr/bin/flint4-geoip', 'x') == true)
					geo = read_json(trim(sh(geo_env() + '/usr/bin/flint4-geoip --status')));
				const upd = read_json(trim(readfile(UPDATE_STATUS) ?? ''));
				const w = type(watch) == 'object' ? watch : {};
				const g = type(geo) == 'object' ? geo : {};
				const u = type(upd) == 'object' ? upd : {};
				let ports = 0;
				if (type(w.port_count) == 'int' || type(w.port_count) == 'double')
					ports = int(w.port_count);
				return {
					installed: installed,
					rules: w.installed == true,
					// it looks for the zone only in verdict mode, and no answer is not "no zone"
					zone_found: w.zone_found != false || w.mode == 'probe',
					port_count: ports,
					geoip: g.available == true,
					geo_reason: type(g.reason) == 'string' ? g.reason : '',
					geo_stale: g.stale == true,
					update_state: type(u.state) == 'string' ? u.state : 'idle',
					update_message: type(u.message) == 'string' ? u.message : '',
					has_key: has_key(),
					zones: zones_ready()
				};
			}
		},
		events: {
			args: { verdict: '', protocol: '', search: '', limit: 50 },
			call: function(req) {
				if (access('/usr/sbin/log-viewer-query', 'x') != true)
					return { total: 0, rows: [], geoip: false };
				const args = req.args ?? {};
				const verdict = one_of(args.verdict, [ 'all', 'blocked', 'allowed', 'other', 'probe' ], 'blocked');
				const protocol = one_of(args.protocol, [ 'all', 'tcp', 'udp', 'icmp' ], 'all');
				let limit = type(args.limit) == 'int' ? args.limit : 50;
				if (limit < 1 || limit > 100)
					limit = 50;
				const search = clip_search(args.search);
				let cmd = '/usr/sbin/log-viewer-query --verdict ' + verdict + ' --protocol ' + protocol + ' --limit ' + limit + ' --sort time --order desc';
				if (search != '')
					cmd += " --search '" + search + "'";
				const page = read_json(trim(sh(cmd)));
				const lines = type(page) == 'object' && type(page.lines) == 'array' ? page.lines : [];
				const sources = {};
				let n = 0;
				for (let line in lines) {
					if (type(line) != 'string')
						continue;
					const ip = field(line, 'SRC');
					if (ip == '' || sources[ip] != null)
						continue;
					sources[ip] = 1;
					n++;
					if (n >= 40)
						break;
				}
				const looked = geo_for(sources);
				const rows = [];
				for (let line in lines) {
					if (type(line) != 'string')
						continue;
					push(rows, row_of(line, looked.map));
				}
				return {
					total: type(page) == 'object' && type(page.total) == 'int' ? page.total : length(rows),
					rows: rows,
					geoip: looked.found == true
				};
			}
		},
		// enabled=1 does not start the watch while its init is disabled, and
		// the history collector is what fills the ring the query reads.
		sync: {
			call: function() {
				const on = cursor().get('infra-port-watch', 'main', 'enabled') == '1';
				if (on) {
					system('/etc/init.d/infra-port-watch enable >/dev/null 2>&1');
					system('/etc/init.d/infra-port-watch restart >/dev/null 2>&1');
					system('/etc/init.d/log-viewer-history enable >/dev/null 2>&1');
					system('/etc/init.d/log-viewer-history restart >/dev/null 2>&1');
				}
				else {
					system('/etc/init.d/infra-port-watch stop >/dev/null 2>&1');
					system('/etc/init.d/infra-port-watch disable >/dev/null 2>&1');
					system('/etc/init.d/log-viewer-history stop >/dev/null 2>&1');
					system('/etc/init.d/log-viewer-history disable >/dev/null 2>&1');
				}
				// starts or stops the automatic country database update
				system('/etc/init.d/milkflint-firewall-log restart >/dev/null 2>&1');
				return { enabled: on };
			}
		},
		geoip: {
			call: function() {
				let bin = '/usr/bin/flint4-geoip-update';
				if (has_key() && access('/usr/libexec/milkflint/maxmind-geo', 'x') == true)
					bin = '/usr/libexec/milkflint/maxmind-geo';
				if (access(bin, 'x') != true)
					return { started: false };
				mkdir('/tmp/log-viewer');
				// The job starts in the background. Without this the page can read the state
				// of the last download first, and then it does not look again.
				writefile(UPDATE_STATUS, '{"state":"running","message":"The download has started."}\n');
				// A job that ends without saying why must not leave the page waiting.
				system(`(${bin} </dev/null >/tmp/log-viewer/geoip-update.out 2>&1 ||
					grep -qE '"state":"(error|failed|busy)"' ${UPDATE_STATUS} ||
					printf '{"state":"failed","message":"The download stopped before it finished."}\\n' >${UPDATE_STATUS}) >/dev/null 2>&1 &`);
				return { started: true };
			}
		},
		// { key }: store it, or delete the file when key is empty. The key
		// is never returned. A bad key leaves the saved one as it was.
		set_key: {
			args: { key: '' },
			call: function(req) {
				const raw = req.args?.key;
				if (type(raw) != 'string')
					return { ok: false, error: 'key' };
				const key = trim(raw);
				mkdir('/etc/milkflint', 0o700);
				chmod('/etc/milkflint', 0o700);
				if (key == '') {
					if (has_key())
						unlink(KEY);
					return { ok: true };
				}
				if (!key_ok(key))
					return { ok: false, error: 'key' };
				const tmp = KEY + '.tmp';
				const f = open(tmp, 'w', 0o600);
				if (!f)
					return { ok: false, error: 'write' };
				const all = f.write(key + '\n') == length(key) + 1;
				if (f.close() != true || !all || !chmod(tmp, 0o600) || system([ 'fsync', tmp ]) != 0 || !rename(tmp, KEY)) {
					unlink(tmp);
					return { ok: false, error: 'write' };
				}
				return { ok: true };
			}
		}
	}
};
