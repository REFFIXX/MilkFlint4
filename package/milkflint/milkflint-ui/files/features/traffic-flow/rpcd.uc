// Live Traffic Flow telemetry for MilkFlint4.
// Returns a single lightweight snapshot per poll combining:
//   - active conntrack flows aggregated by country, ASN, TCP/UDP port, service, and device
//   - cached GeoIP + ASN lookups (prefers user's MaxMind DB in /usr/share/GeoIP,
//     falls back to bundled DB-IP Lite CC BY 4.0 DB in /usr/share/milkflint/geoip)
//   - live WAN Mbps delta (/proc/net/dev), per-core CPU % (/proc/stat)
//   - live SQM / CAKE delay & drops (tc -s qdisc) and WAN latency (/tmp/milkflint/quality.json)
//   - recent blocked inbound probes from Firewall Log (/tmp/log-viewer/events.json if present)
'use strict';

import { access, mkdir, open, popen, readfile, rename, writefile } from 'fs';
import { cursor } from 'uci';
import { connect } from 'ubus';

const TMP_DIR = '/tmp/milkflint';
const PREV_FILE = `${TMP_DIR}/traffic-prev.json`;
const GEO_CACHE_FILE = `${TMP_DIR}/geoip-cache.json`;
const PROBES_CACHE_FILE = `${TMP_DIR}/probes-cache.json`;
const PROBES_TTL = 10;

let nl80211 = null;
try {
	nl80211 = require('nl80211');
}
catch (e) {
	// Without ucode-mod-nl80211, Wi-Fi band attribution falls back to 5g.
}
const MAX_CT_LINES = 2200;
const MAX_GEO_BATCH = 40;
const MAX_GEO_CACHE = 1500;
const GEO_TTL = 6 * 3600;
const GEO_MISS_TTL = 300;
const MAX_FLOWS_OUT = 60;

const PORT_SERVICES = {
	'tcp:22': 'SSH',
	'tcp:25': 'SMTP',
	'tcp:53': 'DNS',
	'udp:53': 'DNS',
	'tcp:80': 'HTTP',
	'tcp:110': 'POP3',
	'udp:123': 'NTP',
	'tcp:143': 'IMAP',
	'tcp:443': 'HTTPS',
	'udp:443': 'QUIC',
	'tcp:465': 'SMTPS',
	'tcp:587': 'SMTP',
	'udp:500': 'IPsec',
	'tcp:853': 'DoT',
	'udp:853': 'DoQ',
	'tcp:993': 'IMAPS',
	'tcp:995': 'POP3S',
	'udp:1194': 'OpenVPN',
	'tcp:1194': 'OpenVPN',
	'tcp:1935': 'RTMP',
	'udp:3478': 'STUN',
	'tcp:3478': 'STUN',
	'tcp:5222': 'XMPP',
	'tcp:5223': 'Push',
	'tcp:5228': 'Google',
	'udp:4500': 'NAT-T',
	'udp:5353': 'mDNS',
	'tcp:8080': 'HTTP-Alt',
	'tcp:8443': 'HTTPS-Alt',
	'tcp:9000': 'Stream',
	'udp:27015': 'Steam',
	'tcp:27015': 'Steam',
	'udp:3074': 'Xbox',
	'udp:3479': 'PlayStation',
	'udp:51820': 'WireGuard',
	'udp:41641': 'Tailscale',
	'tcp:6881': 'BitTorrent',
	'udp:6881': 'BitTorrent',
};

function read_json(path) {
	try {
		const raw = readfile(path);
		if (raw == null || raw == '')
			return null;
		return json(raw);
	}
	catch (e) {
		return null;
	}
}

function save_json(path, obj) {
	mkdir(TMP_DIR);
	const tmp = `${path}.tmp`;
	if (writefile(tmp, sprintf('%J', obj)))
		rename(tmp, path);
}

function sh_rc(cmd) {
	const p = popen(cmd, 'r');
	if (!p)
		return { out: '', rc: -1 };
	const out = p.read('all') ?? '';
	const rc = p.close();
	return { out, rc };
}

function sh(cmd) {
	return sh_rc(cmd).out;
}

function round1(v) {
	return +sprintf('%.1f', v);
}

function round2(v) {
	return +sprintf('%.2f', v);
}

function clamp_int(v, lo, hi) {
	const i = int(v + 0.5);
	if (i < lo) return lo;
	if (i > hi) return hi;
	return i;
}

function num(v) {
	const n = +v;
	return (n == n) ? n : 0;
}

function is_valid_ip(ip) {
	if (type(ip) != 'string' || length(ip) < 2 || length(ip) > 45)
		return false;
	return match(ip, /^[0-9a-fA-F:.]+$/) != null;
}

function is_private_ip(ip) {
	if (type(ip) != 'string' || ip == '')
		return true;
	if (index(ip, ':') >= 0) {
		const low = lc(ip);
		if (substr(low, 0, 7) == '::ffff:') {
			const tail = substr(low, 7);
			if (index(tail, '.') >= 0)
				return is_private_ip(tail);
		}
		if (low == '::1' || low == '::')
			return true;
		return match(low, /^(fe[89ab][0-9a-f]|f[cd][0-9a-f]{2}|ff[0-9a-f]{2}):/) != null;
	}
	const parts = split(ip, '.');
	if (length(parts) != 4)
		return true;
	const a = +parts[0];
	const b = +parts[1];
	if (a == 0 || a == 10 || a == 127 || a >= 224)
		return true;
	if (a == 169 && b == 254)
		return true;
	if (a == 172 && b >= 16 && b <= 31)
		return true;
	if (a == 192 && b == 168)
		return true;
	if (a == 100 && b >= 64 && b <= 127)
		return true;
	return false;
}

function service_of(proto, port) {
	const k = `${proto}:${port}`;
	if (PORT_SERVICES[k] != null)
		return PORT_SERVICES[k];
	if (proto == 'udp' && port >= 27000 && port <= 27050)
		return 'Steam';
	if (proto == 'udp' && port >= 50000 && port <= 55000)
		return 'Voice/RTC';
	if (proto == 'tcp' && port >= 6881 && port <= 6889)
		return 'BitTorrent';
	return '';
}

function category_of(proto, port) {
	if (proto == 'udp' && port == 443)
		return 'quic';
	if (port == 53 || port == 853)
		return 'dns';
	if (port == 51820 || port == 41641 || port == 1194 || port == 500 || port == 4500)
		return 'vpn';
	if (port == 27015 || port == 3074 || port == 3478 || port == 3479 || (proto == 'udp' && port >= 27000 && port <= 27050))
		return 'gaming';
	if (port == 443 || port == 8443 || port == 80 || port == 8080)
		return 'web';
	if (proto == 'tcp' && (port == 22 || port == 25 || port == 465 || port == 587 || port == 993))
		return 'other';
	return 'other';
}

function geo_source() {
	if (access('/usr/share/GeoIP/GeoLite2-Country.mmdb', 'r') == true)
		return { mode: 'maxmind', dir: '/usr/share/GeoIP' };
	if (access('/usr/share/milkflint/geoip/GeoLite2-Country.mmdb', 'r') == true)
		return { mode: 'dbip-lite', dir: '/usr/share/milkflint/geoip' };
	return { mode: 'none', dir: '' };
}

function resolve_geo(ips, src, now, shared_cache) {
	const cache = shared_cache ?? (read_json(GEO_CACHE_FILE) ?? {});
	const out = {};
	const todo = [];
	const todo_set = {};
	let dirty = false;

	for (let ip in ips) {
		const hit = cache[ip];
		const ttl = (type(hit) == 'object' && hit.miss == true) ? GEO_MISS_TTL : GEO_TTL;
		if (type(hit) == 'object' && hit.ts != null && (now - hit.ts) < ttl) {
			out[ip] = hit;
		}
		else if (src.mode != 'none' && is_valid_ip(ip) && length(todo) < MAX_GEO_BATCH && !todo_set[ip]) {
			todo_set[ip] = true;
			push(todo, ip);
		}
	}

	if (length(todo) > 0 && access('/usr/bin/flint4-geoip', 'x') == true) {
		let args = '';
		for (let ip in todo)
			args += ` '${ip}'`;
		const cmd = `timeout 2 env GEOIP_DB_DIR='${src.dir}' /usr/bin/flint4-geoip --batch${args} 2>/dev/null`;
		const res = sh_rc(cmd);
		const returned = {};
		for (let line in split(res.out, '\n')) {
			if (trim(line) == '')
				continue;
			let obj = null;
			try {
				obj = json(line);
			}
			catch (e) {
				continue;
			}
			if (type(obj) != 'object' || type(obj.ip) != 'string')
				continue;
			const entry = {
				cc: type(obj.country_code) == 'string' ? uc(obj.country_code) : '',
				country: type(obj.country_name) == 'string' ? obj.country_name : '',
				asn: obj.asn != null ? `${obj.asn}` : '',
				org: type(obj.asn_organization) == 'string' ? obj.asn_organization : '',
				ts: now
			};
			cache[obj.ip] = entry;
			out[obj.ip] = entry;
			returned[obj.ip] = true;
			dirty = true;
		}

		// Negative-cache misses: full TTL on clean exit, short TTL on timeout/error
		for (let ip in todo) {
			if (!returned[ip]) {
				const miss = { cc: '', country: '', asn: '', org: '', ts: now, ...(res.rc == 0 ? {} : { miss: true }) };
				cache[ip] = miss;
				out[ip] = miss;
				dirty = true;
			}
		}

		if (dirty) {
			// Bound cache size by evicting oldest entries first (trim in-place so shared_cache stays bounded)
			const ckeys = keys(cache);
			if (length(ckeys) > MAX_GEO_CACHE) {
				const by_age = sort(ckeys, function(a, b) {
					return (cache[b].ts ?? 0) - (cache[a].ts ?? 0);
				});
				let kept = 0;
				for (let k in by_age) {
					const ttl = (cache[k].miss == true) ? GEO_MISS_TTL : GEO_TTL;
					if (cache[k].ts != null && (now - cache[k].ts) < ttl && kept < MAX_GEO_CACHE - 200)
						kept++;
					else
						delete cache[k];
				}
			}
			save_json(GEO_CACHE_FILE, cache);
		}
	}

	return out;
}

function active_wan(bus) {
	let dev = '';
	let ip = '';
	try {
		const st = bus?.call('network.interface.wan', 'status', {});
		if (type(st) == 'object') {
			dev = st.l3_device ?? st.device ?? '';
			if (type(st['ipv4-address']) == 'array' && length(st['ipv4-address']) > 0)
				ip = st['ipv4-address'][0].address ?? '';
		}
	}
	catch (e) {}
	if (dev == '') {
		for (let line in split(readfile('/proc/net/route') ?? '', '\n')) {
			const f = match(line, /^([^ \t]+)[ \t]+00000000[ \t]/);
			if (f) {
				dev = f[1];
				break;
			}
		}
	}
	return { dev, ip };
}

function read_cpu() {
	const out = {};
	for (let line in split(readfile('/proc/stat') ?? '', '\n')) {
		const m = match(line, /^(cpu[0-9]*)[ \t]+([0-9]+)[ \t]+([0-9]+)[ \t]+([0-9]+)[ \t]+([0-9]+)[ \t]+([0-9]+)[ \t]+([0-9]+)[ \t]+([0-9]+)/);
		if (!m)
			continue;
		const total = num(m[2]) + num(m[3]) + num(m[4]) + num(m[5]) + num(m[6]) + num(m[7]) + num(m[8]);
		const idle = num(m[5]) + num(m[6]);
		out[m[1]] = [total, idle];
	}
	return out;
}

function read_dev_bytes(dev) {
	if (dev == '')
		return [0, 0];
	for (let line in split(readfile('/proc/net/dev') ?? '', '\n')) {
		const t = trim(line);
		if (substr(t, 0, length(dev) + 1) != `${dev}:`)
			continue;
		const rest = trim(substr(t, length(dev) + 1));
		const f = split(replace(rest, /[ \t]+/g, ' '), ' ');
		if (length(f) >= 9)
			return [num(f[0]), num(f[8])];
	}
	return [0, 0];
}

function parse_delay_us(txt) {
	let best = 0;
	let rest = txt;
	while (true) {
		const m = match(rest, /av_delay[ \t]+([0-9.]+)(us|ms|s)/);
		if (!m)
			break;
		const v = num(m[1]);
		const us = m[2] == 's' ? v * 1000000.0 : m[2] == 'ms' ? v * 1000.0 : v;
		if (us > best) best = us;
		const pos = index(rest, m[0]);
		if (pos < 0)
			break;
		rest = substr(rest, pos + length(m[0]));
	}
	return best;
}

function parse_backlog_bytes(txt) {
	let total = 0;
	let rest = txt;
	while (true) {
		const m = match(rest, /backlog[ \t]+([0-9]+)([KM]?b)/);
		if (!m)
			break;
		const v = num(m[1]);
		total += m[2] == 'Mb' ? v * 1048576 : m[2] == 'Kb' ? v * 1024 : v;
		const pos = index(rest, m[0]);
		if (pos < 0)
			break;
		rest = substr(rest, pos + length(m[0]));
	}
	return total;
}

function read_sqm(wan_dev) {
	const c = cursor();
	let enabled = false;
	let down_kbps = 0;
	let up_kbps = 0;
	let iface = '';
	c.foreach('sqm', 'queue', function(s) {
		if (s.enabled == '1' && !enabled) {
			enabled = true;
			down_kbps = num(s.download);
			up_kbps = num(s.upload);
			iface = s.interface ?? wan_dev;
		}
	});
	if (!enabled)
		return { enabled: false, delayMs: 0, drops: 0, backlogBytes: 0, downMbps: 0, upMbps: 0 };

	let drops = 0;
	let backlog = 0;
	let delay_us = 0;
	for (let dev in [iface, `ifb4${iface}`]) {
		if (dev == '' || match(dev, /^[a-zA-Z0-9._-]+$/) == null)
			continue;
		const txt = sh(`timeout 2 tc -s qdisc show dev '${dev}' 2>/dev/null`);
		const md = match(txt, /dropped[ \t]+([0-9]+)/);
		if (md) drops += num(md[1]);
		backlog += parse_backlog_bytes(txt);
		const d = parse_delay_us(txt);
		if (d > delay_us) delay_us = d;
	}
	return {
		enabled: true,
		delayMs: round2(delay_us / 1000.0),
		drops,
		backlogBytes: backlog,
		downMbps: round1(down_kbps / 1000.0),
		upMbps: round1(up_kbps / 1000.0)
	};
}

function read_wifi_bands() {
	const out = {};
	if (!nl80211)
		return out;
	try {
		const nc = nl80211.const;
		for (let i in nl80211.request(nc.NL80211_CMD_GET_INTERFACE, nc.NLM_F_DUMP) ?? []) {
			if (!i?.ifname)
				continue;
			const freq = num(i.wiphy_freq);
			if (freq >= 5900) out[i.ifname] = '6g';
			else if (freq >= 4900) out[i.ifname] = '5g';
			else if (freq > 0) out[i.ifname] = '2g';
		}
	}
	catch (e) {}
	return out;
}

function read_clients(bus) {
	const by_ip = {};
	const mac_band = {};
	// Read band frequencies via nl80211 (never call ubus 'iwinfo' from inside
	// rpcd: rpcd-mod-iwinfo shares the single-threaded rpcd event loop and a
	// synchronous self-call deadlocks the entire admin panel).
	const if_bands = read_wifi_bands();
	// Wi-Fi stations via hostapd.* get_clients (separate daemon from rpcd).
	try {
		const objs = bus?.list('hostapd.*') ?? [];
		for (let obj in objs) {
			const ifname = replace(obj, /^hostapd\./, '');
			const band = if_bands[ifname] ?? '5g';
			const st = bus?.call(obj, 'get_clients', {});
			for (let mac, c in (st?.clients ?? {})) {
				mac_band[lc(mac)] = band;
			}
		}
	}
	catch (e) {}

	// DHCP leases: ip -> { name, mac }
	const leases = {};
	for (let line in split(readfile('/tmp/dhcp.leases') ?? '', '\n')) {
		const f = split(line, ' ');
		if (length(f) >= 4) {
			const mac = lc(f[1]);
			const name = (f[3] != '*' && f[3] != '') ? f[3] : '';
			leases[f[2]] = { mac, name };
		}
	}

	// ARP table for wired/static devices
	for (let line in split(readfile('/proc/net/arp') ?? '', '\n')) {
		const f = split(replace(trim(line), /[ \t]+/g, ' '), ' ');
		if (length(f) < 6 || f[0] == 'IP')
			continue;
		const ip = f[0];
		const mac = lc(f[3]);
		if (mac == '00:00:00:00:00:00')
			continue;
		const l = leases[ip];
		const band = mac_band[mac] ?? 'lan';
		const name = (l && l.name != '') ? l.name : ip;
		by_ip[ip] = { ip, mac, name, band };
	}
	for (let ip, l in leases) {
		if (by_ip[ip] == null) {
			by_ip[ip] = { ip, mac: l.mac, name: l.name != '' ? l.name : ip, band: mac_band[l.mac] ?? 'lan' };
		}
	}
	return by_ip;
}

function read_latency() {
	const q = read_json('/tmp/milkflint/netquality.json');
	if (type(q) == 'object' && type(q.samples) == 'array' && length(q.samples) > 0) {
		for (let i = length(q.samples) - 1; i >= 0; i--) {
			const s = q.samples[i];
			if (type(s) != 'object')
				continue;
			const rtt = num(s.internet ?? s.gateway);
			if (rtt > 0)
				return round1(rtt);
		}
	}
	return null;
}

function log_field(line, key) {
	let re = null;
	if (key == 'SRC')
		re = /(^|[ \t])SRC=([^ \t]+)/;
	else if (key == 'DPT')
		re = /(^|[ \t])DPT=([^ \t]+)/;
	else if (key == 'PROTO')
		re = /(^|[ \t])PROTO=([^ \t]+)/;
	else
		return '';
	const m = match(line, re);
	return m ? m[2] : '';
}

function read_blocked_probes(geo_src, now, shared_cache) {
	const cached = read_json(PROBES_CACHE_FILE);
	if (type(cached) == 'object' && cached.ts != null && (now - cached.ts) < PROBES_TTL && type(cached.rows) == 'array')
		return cached.rows;

	const out = [];
	const ips = [];
	const picked = [];
	if (access('/usr/sbin/log-viewer-query', 'x') == true) {
		const raw = trim(sh('timeout 2 /usr/sbin/log-viewer-query --verdict blocked --limit 16 --sort time --order desc 2>/dev/null'));
		let page = null;
		if (raw != '') {
			try {
				page = json(raw);
			}
			catch (e) {
				page = null;
			}
		}
		const lines = (type(page) == 'object' && type(page.lines) == 'array') ? page.lines : [];
		for (let line in lines) {
			if (type(line) != 'string')
				continue;
			const ip = log_field(line, 'SRC');
			if (!is_valid_ip(ip) || is_private_ip(ip))
				continue;
			const dpt = log_field(line, 'DPT');
			const proto = lc(log_field(line, 'PROTO') || 'tcp');
			push(picked, {
				ip,
				proto,
				port: match(dpt, /^[0-9]+$/) ? num(dpt) : 0,
				ts: now,
				cc: '',
				country: ''
			});
			if (index(ips, ip) < 0 && length(ips) < 20)
				push(ips, ip);
			if (length(picked) >= 16)
				break;
		}
	}
	const geo = length(ips) > 0 ? resolve_geo(ips, geo_src, now, shared_cache) : {};
	for (let p in picked) {
		const g = geo[p.ip];
		push(out, {
			ip: p.ip,
			proto: p.proto,
			port: p.port,
			service: service_of(p.proto, p.port),
			ts: p.ts,
			cc: (p.cc != '') ? p.cc : (g?.cc ?? ''),
			country: (p.country != '') ? p.country : (g?.country ?? ''),
			org: g?.org ?? ''
		});
	}
	save_json(PROBES_CACHE_FILE, { ts: now, rows: out });
	return out;
}

function snapshot() {
	const now = time();
	const bus = connect();
	const wan = active_wan(bus);
	const gsrc = geo_source();
	const clients = read_clients(bus);
	bus?.disconnect();

	// CPU + WAN rate deltas (avoid inflating Mbps on same-second polls)
	const prev = read_json(PREV_FILE) ?? {};
	const cpu_now = read_cpu();
	const wan_now = read_dev_bytes(wan.dev);
	const can_delta = prev.ts != null && now > prev.ts;
	const dt = can_delta ? (now - prev.ts) : 0;

	let cpu_total = num(prev.cpu_total);
	let cpu_cores = type(prev.cpu_cores) == 'array' ? prev.cpu_cores : [];
	if (can_delta) {
		cpu_cores = [];
		for (let k in sort(keys(cpu_now))) {
			const cur = cpu_now[k];
			const old = prev.cpu?.[k];
			let pct = 0;
			if (type(old) == 'array' && length(old) == 2 && cur[0] > old[0]) {
				const dtotal = cur[0] - old[0];
				const didle = cur[1] - old[1];
				pct = clamp_int(((dtotal - didle) * 100.0) / dtotal, 0, 100);
			}
			if (k == 'cpu')
				cpu_total = pct;
			else
				push(cpu_cores, pct);
		}
	}

	let rx_bps = num(prev.rx_bps);
	let tx_bps = num(prev.tx_bps);
	if (can_delta && type(prev.wan) == 'array' && length(prev.wan) == 2 && prev.wan_dev == wan.dev) {
		rx_bps = wan_now[0] >= prev.wan[0] ? (wan_now[0] - prev.wan[0]) / dt : 0;
		tx_bps = wan_now[1] >= prev.wan[1] ? (wan_now[1] - prev.wan[1]) / dt : 0;
	}
	else if (prev.wan_dev != wan.dev) {
		rx_bps = 0;
		tx_bps = 0;
	}
	if (can_delta || prev.ts == null || now < prev.ts || prev.wan_dev != wan.dev)
		save_json(PREV_FILE, { ts: now, cpu: cpu_now, wan: wan_now, wan_dev: wan.dev, cpu_total, cpu_cores, rx_bps, tx_bps });

	// Stream /proc/net/nf_conntrack line-by-line so busy routers never load/split the entire table
	const flows = [];
	const remote_ips = {};
	const dev_stats = {};
	const tcp_ports = {};
	const udp_ports = {};
	const cat_counts = { web: 0, quic: 0, dns: 0, gaming: 0, vpn: 0, other: 0 };
	let total_flows = 0;
	let lines_read = 0;

	const ct = open('/proc/net/nf_conntrack', 'r');
	if (ct) {
		let line;
		// ucode's file.read('line') returns "" at EOF, not null.
		while (lines_read < MAX_CT_LINES && (line = ct.read('line')) != null && line != '') {
			if (line == '\n')
				continue;
			lines_read++;
		const mp = match(line, /[ \t](tcp|udp|icmp|icmpv6)[ \t]/);
		if (!mp)
			continue;
		const proto = mp[1];
		const msrc = match(line, /src=([0-9a-fA-F:.]+)/);
		const mdst = match(line, /dst=([0-9a-fA-F:.]+)/);
		if (!msrc || !mdst)
			continue;
		const src_ip = msrc[1];
		const dst_ip = mdst[1];
		if (is_private_ip(dst_ip) || (wan.ip != '' && dst_ip == wan.ip))
			continue;
		total_flows++;

		const mdp = match(line, /dport=([0-9]+)/);
		const port = mdp ? num(mdp[1]) : 0;

		// Optional byte counters (two occurrences: orig then reply)
		let tx_b = 0;
		let rx_b = 0;
		let idx = index(line, 'bytes=');
		if (idx >= 0) {
			const tail1 = substr(line, idx + 6);
			const m1 = match(tail1, /^([0-9]+)/);
			if (m1) tx_b = num(m1[1]);
			const idx2 = index(tail1, 'bytes=');
			if (idx2 >= 0) {
				const m2 = match(substr(tail1, idx2 + 6), /^([0-9]+)/);
				if (m2) rx_b = num(m2[1]);
			}
		}

		let state = '';
		if (proto == 'tcp') {
			const ms = match(line, /[ \t](ESTABLISHED|SYN_SENT|SYN_RECV|FIN_WAIT|TIME_WAIT|CLOSE_WAIT|LAST_ACK)[ \t]/);
			if (ms) state = ms[1];
		}

		const svc = service_of(proto, port);
		const cat = category_of(proto, port);
		cat_counts[cat] = (cat_counts[cat] ?? 0) + 1;

		if (port > 0) {
			const pmap = (proto == 'udp') ? udp_ports : tcp_ports;
			const pk = `${port}`;
			if (pmap[pk] == null)
				pmap[pk] = { port, proto, service: svc, flows: 0, bytes: 0 };
			pmap[pk].flows++;
			pmap[pk].bytes += rx_b + tx_b;
		}

		if (clients[src_ip] != null) {
			if (dev_stats[src_ip] == null)
				dev_stats[src_ip] = { ...clients[src_ip], flows: 0, rxBytes: 0, txBytes: 0, topService: svc != '' ? svc : cat };
			dev_stats[src_ip].flows++;
			dev_stats[src_ip].rxBytes += rx_b;
			dev_stats[src_ip].txBytes += tx_b;
		}

		if (remote_ips[dst_ip] == null)
			remote_ips[dst_ip] = { ip: dst_ip, flows: 0, bytes: 0 };
		remote_ips[dst_ip].flows++;
		remote_ips[dst_ip].bytes += rx_b + tx_b;

		if (length(flows) < 120) {
			push(flows, {
				srcIp: src_ip,
				device: clients[src_ip]?.name ?? src_ip,
				band: clients[src_ip]?.band ?? 'lan',
				dstIp: dst_ip,
				proto,
				port,
				service: svc,
				category: cat,
				state,
				bytesDown: rx_b,
				bytesUp: tx_b
			});
		}
		}
		ct.close();
	}

	// Pick busiest unique public IPs for GeoIP/ASN lookup (share one cache read per poll)
	const geo_cache = read_json(GEO_CACHE_FILE) ?? {};
	const ip_list = sort(keys(remote_ips), function(a, b) {
		return (remote_ips[b].bytes - remote_ips[a].bytes) || (remote_ips[b].flows - remote_ips[a].flows);
	});
	const lookup_ips = slice(ip_list, 0, 80);
	if (wan.ip != '' && !is_private_ip(wan.ip) && index(lookup_ips, wan.ip) < 0)
		push(lookup_ips, wan.ip);
	const geo = resolve_geo(lookup_ips, gsrc, now, geo_cache);

	// Aggregate countries & ASNs
	const country_map = {};
	const asn_map = {};
	for (let ip in keys(remote_ips)) {
		const g = geo[ip];
		const st = remote_ips[ip];
		if (g && g.cc != '') {
			if (country_map[g.cc] == null)
				country_map[g.cc] = { cc: g.cc, country: g.country != '' ? g.country : g.cc, flows: 0, bytes: 0 };
			country_map[g.cc].flows += st.flows;
			country_map[g.cc].bytes += st.bytes;
		}
		if (g && g.org != '') {
			const ok = g.asn != '' ? `AS${g.asn}` : g.org;
			if (asn_map[ok] == null)
				asn_map[ok] = { asn: g.asn, org: g.org, flows: 0, bytes: 0, cc: g?.cc ?? '' };
			asn_map[ok].flows += st.flows;
			asn_map[ok].bytes += st.bytes;
		}
	}

	// Attach geo info to top flows
	const enriched = [];
	for (let f in flows) {
		const g = geo[f.dstIp];
		push(enriched, {
			...f,
			cc: g?.cc ?? '',
			country: g?.country ?? '',
			asn: g?.asn ?? '',
			org: g?.org ?? ''
		});
		if (length(enriched) >= MAX_FLOWS_OUT)
			break;
	}

	const top_countries = slice(sort(values(country_map), function(a, b) {
		return (b.bytes - a.bytes) || (b.flows - a.flows);
	}), 0, 14);
	const top_asns = slice(sort(values(asn_map), function(a, b) {
		return (b.bytes - a.bytes) || (b.flows - a.flows);
	}), 0, 10);
	const top_tcp = slice(sort(values(tcp_ports), function(a, b) {
		return (b.flows - a.flows) || (b.bytes - a.bytes);
	}), 0, 10);
	const top_udp = slice(sort(values(udp_ports), function(a, b) {
		return (b.flows - a.flows) || (b.bytes - a.bytes);
	}), 0, 10);
	const devices = slice(sort(values(dev_stats), function(a, b) {
		return ((b.rxBytes + b.txBytes) - (a.rxBytes + a.txBytes)) || (b.flows - a.flows);
	}), 0, 14);

	const wan_geo = (wan.ip != '' && geo[wan.ip] != null) ? geo[wan.ip] : null;
	const probes = read_blocked_probes(gsrc, now, geo_cache);
	const offload_on = cursor().get('firewall', '@defaults[0]', 'flow_offloading') == '1';

	return {
		ts: now,
		geoSource: gsrc.mode,
		homeCc: wan_geo?.cc ?? '',
		wan: {
			device: wan.dev,
			downMbps: round2((rx_bps * 8.0) / 1000000.0),
			upMbps: round2((tx_bps * 8.0) / 1000000.0),
			latencyMs: read_latency()
		},
		cpu: {
			total: cpu_total,
			cores: cpu_cores
		},
		sqm: read_sqm(wan.dev),
		offload: offload_on,
		totalFlows: total_flows,
		categories: cat_counts,
		countries: top_countries,
		asns: top_asns,
		tcpPorts: top_tcp,
		udpPorts: top_udp,
		devices,
		flows: enriched,
		probes
	};
}

return {
	'milkflint.trafficflow': {
		snapshot: {
			call: snapshot
		}
	}
};
