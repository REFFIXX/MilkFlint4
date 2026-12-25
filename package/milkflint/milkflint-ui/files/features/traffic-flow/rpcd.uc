// Live Traffic Flow telemetry for MilkFlint4.
// Returns a single lightweight snapshot per poll combining:
//   - every active conntrack flow, counted by country, ASN, TCP/UDP port and device,
//     and the busiest of them (all, or those of one country, network, device or port)
//   - cached GeoIP + ASN lookups (prefers user's MaxMind DB in /usr/share/GeoIP,
//     falls back to bundled DB-IP Lite CC BY 4.0 DB in /usr/share/milkflint/geoip)
//   - live WAN Mbps delta (/proc/net/dev), per-core CPU % (/proc/stat)
//   - live SQM / CAKE delay & drops (tc -s qdisc) and WAN latency (/tmp/milkflint/quality.json)
//   - recent blocked inbound probes from Firewall Log (/tmp/log-viewer/events.json if present)
'use strict';

import { access, open, popen, readfile } from 'fs';
import { cursor } from 'uci';
import { connect } from 'ubus';

// rpcd runs one call at a time, so this stays short: one pass over the table with
// split() (a regex for each line took 50 times as long), and what is known from the
// call before (counters, places, names) stays in this plugin's memory.
const SAMPLE_MIN = 0.9;
const SAMPLE_MAX = 30;
const CLIENTS_TTL = 10;
const PROBES_TTL = 10;

let nl80211 = null;
try {
	nl80211 = require('nl80211');
}
catch (e) {
	// Without ucode-mod-nl80211, Wi-Fi band attribution falls back to 5g.
}
const MAX_CT_LINES = 16000;
const MAX_GEO_BATCH = 200;
const MAX_GEO_CACHE = 6000;
const GEO_TTL = 6 * 3600;
const GEO_MISS_TTL = 300;
const MAX_FLOWS_OUT = 80;

let last = null;
let geo_cache = {};
let geo_mode = '';
let clients_cache = null;
let probes_cache = null;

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

function monotonic() {
	const c = clock(true);
	return c[0] + c[1] / 1000000000.0;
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
		// the kernel's table has the long form
		if (low == '::1' || low == '::' || substr(low, 0, 10) == '0000:0000:')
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

// where these addresses are: from memory, and for up to MAX_GEO_BATCH new ones from the database
function resolve_geo(ips, src, now) {
	if (src.mode != geo_mode) {
		geo_cache = {};
		geo_mode = src.mode;
	}
	if (src.mode == 'none')
		return;
	const todo = [];
	for (let ip in ips) {
		const hit = geo_cache[ip];
		if (hit && now - hit.ts < (hit.miss ? GEO_MISS_TTL : GEO_TTL))
			continue;
		if (!is_valid_ip(ip))
			continue;
		push(todo, ip);
		if (length(todo) >= MAX_GEO_BATCH)
			break;
	}
	if (!length(todo) || access('/usr/bin/flint4-geoip', 'x') != true)
		return;
	if (length(geo_cache) > MAX_GEO_CACHE)
		geo_cache = {};
	const res = sh_rc(`timeout 2 env GEOIP_DB_DIR='${src.dir}' /usr/bin/flint4-geoip --batch '${join("' '", todo)}' 2>/dev/null`);
	// what the database does not know, and for a short time only if it did not answer
	for (let ip in todo)
		geo_cache[ip] = { cc: '', country: '', asn: '', org: '', ts: now, miss: res.rc != 0 };
	for (let line in split(res.out, '\n')) {
		let obj = null;
		try {
			obj = json(line);
		}
		catch (e) {
			continue;
		}
		if (type(obj) != 'object' || type(obj.ip) != 'string')
			continue;
		geo_cache[obj.ip] = {
			cc: type(obj.country_code) == 'string' ? uc(obj.country_code) : '',
			country: type(obj.country_name) == 'string' ? obj.country_name : '',
			asn: obj.asn != null ? `${obj.asn}` : '',
			org: type(obj.asn_organization) == 'string' ? obj.asn_organization : '',
			ts: now
		};
	}
}

// IPv6 as the kernel's table writes it, and as people do
function long_ip(ip) {
	const a = iptoarr(ip);
	if (length(a) != 16)
		return ip;
	return sprintf('%02x%02x:%02x%02x:%02x%02x:%02x%02x:%02x%02x:%02x%02x:%02x%02x:%02x%02x', ...a);
}

function short_ip(ip) {
	return index(ip, ':') < 0 ? ip : (arrtoip(iptoarr(ip) ?? []) ?? ip);
}

// The internet connections (each interface that has a default route in the main table: a
// second WAN or a USB modem too), the router's own addresses, and the home's IPv6 networks.
function networks(bus) {
	const devs = [], own = {}, lan6 = {};
	let first = '';
	for (let i in bus?.call('network.interface', 'dump', {})?.interface ?? []) {
		for (let p in i['ipv6-prefix-assignment'] ?? [])
			if (p.address)
				lan6[substr(long_ip(p.address), 0, 19)] = true;
		for (let a in [ ...(i['ipv4-address'] ?? []), ...(i['ipv6-address'] ?? []) ])
			own[long_ip(a.address)] = true;
		const dev = i.l3_device ?? i.device;
		if (!i.up || !dev || i.proto in [ 'wireguard', 'amneziawg' ])
			continue;
		if (!length(filter(i.route ?? [], (r) => r.mask == 0 && r.table == null)))
			continue;
		if (index(devs, dev) < 0)
			push(devs, dev);
		if (first == '')
			first = i['ipv4-address']?.[0]?.address ?? '';
	}
	return { devs, own, lan6, ip: first };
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

function read_dev_bytes(devs) {
	const sum = [ 0, 0 ];
	for (let line in split(readfile('/proc/net/dev') ?? '', '\n')) {
		const at = index(line, ':');
		if (at < 0 || index(devs, trim(substr(line, 0, at))) < 0)
			continue;
		const f = split(replace(trim(substr(line, at + 1)), / +/g, ' '), ' ');
		sum[0] += num(f[0]);
		sum[1] += num(f[8]);
	}
	return sum;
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

// every device by address (IPv4 and IPv6 of the same device: the same object)
function read_clients(bus) {
	const now = monotonic();
	if (clients_cache && now - clients_cache.at < CLIENTS_TTL)
		return clients_cache.by_ip;
	const by_ip = {}, by_mac = {}, mac_band = {}, names = {};
	// Read band frequencies via nl80211 (never call ubus 'iwinfo' from inside
	// rpcd: rpcd-mod-iwinfo shares the single-threaded rpcd event loop and a
	// synchronous self-call deadlocks the entire admin panel).
	const if_bands = read_wifi_bands();
	// Wi-Fi stations via hostapd.* get_clients (separate daemon from rpcd).
	for (let obj in bus?.list('hostapd.*') ?? []) {
		const band = if_bands[substr(obj, 8)] ?? '5g';
		for (let mac in bus?.call(obj, 'get_clients', {})?.clients ?? {})
			mac_band[lc(mac)] = band;
	}

	const add = (ip, mac) => {
		by_mac[mac] ??= { id: mac, ip: short_ip(ip), mac, name: names[mac] ?? short_ip(ip), band: mac_band[mac] ?? 'lan' };
		by_ip[ip] = by_mac[mac];
	};
	const leases = [];
	for (let line in split(readfile('/tmp/dhcp.leases') ?? '', '\n')) {
		const f = split(line, ' ');
		if (length(f) < 4 || !match(f[1], /^[0-9A-Fa-f:]{17}$/))
			continue;
		if (f[3] != '*' && f[3] != '')
			names[lc(f[1])] = f[3];
		push(leases, [ f[2], lc(f[1]) ]);
	}
	// a name from the DHCP page wins
	cursor().foreach('dhcp', 'host', (h) => {
		if (h.name)
			for (let mac in type(h.mac) == 'array' ? h.mac : split(h.mac ?? '', ' '))
				if (mac != '')
					names[lc(mac)] = h.name;
	});
	for (let l in leases)
		add(l[0], l[1]);
	for (let line in split(readfile('/proc/net/arp') ?? '', '\n')) {
		const f = split(replace(trim(line), / +/g, ' '), ' ');
		if (length(f) >= 6 && f[0] != 'IP' && f[3] != '00:00:00:00:00:00')
			add(f[0], lc(f[3]));
	}
	for (let line in split(sh('ip -6 neigh show 2>/dev/null'), '\n')) {
		const m = match(line, /^([0-9a-f:]+) dev [^ ]+ lladdr ([0-9a-f:]{17})/);
		if (m && substr(m[1], 0, 4) != 'fe80')
			add(long_ip(m[1]), m[2]);
	}
	clients_cache = { at: now, by_ip };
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

function read_blocked_probes(geo_src, now) {
	if (probes_cache && now >= probes_cache.ts && now - probes_cache.ts < PROBES_TTL)
		return probes_cache.rows;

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
	resolve_geo(ips, geo_src, now);
	for (let p in picked) {
		const g = geo_cache[p.ip];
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
	probes_cache = { ts: now, rows: out };
	return out;
}

// the home's country: where its internet address is, or else the one Wi-Fi is set to
function home_country(net) {
	const cc = is_private_ip(net.ip) ? '' : (geo_cache[net.ip]?.cc ?? '');
	if (cc != '')
		return cc;
	let set = '';
	cursor().foreach('wireless', 'wifi-device', (r) => {
		if (set == '' && match(r.country ?? '', /^[A-Z]{2}$/))
			set = r.country;
	});
	return set;
}

function top(map_, n, by) {
	return slice(sort(values(map_), by), 0, n);
}
const by_speed = (a, b) => (b.downBps + b.upBps - a.downBps - a.upBps) || (b.bytes - a.bytes) || (b.flows - a.flows);
const by_traffic = (a, b) => (b.downBps + b.upBps - a.downBps - a.upBps) || (b.rxBytes + b.txBytes - a.rxBytes - a.txBytes) || (b.flows - a.flows);
const by_flows = (a, b) => (b.flows - a.flows) || (b.bytes - a.bytes);

function snapshot(req) {
	const want = req?.args ?? {};
	const now = time();
	const at = monotonic();
	const bus = connect();
	const net = networks(bus);
	const clients = read_clients(bus);
	bus?.disconnect();
	const gsrc = geo_source();

	// Speeds are the counters' change since the sample before. Two open pages share one: a call
	// soon after another gets that one's speeds.
	const dt = last ? at - last.at : 0;
	const fresh = !last || dt >= SAMPLE_MIN;
	const usable = last != null && fresh && dt <= SAMPLE_MAX;
	const next = fresh ? { at, bytes: {}, speeds: {}, cpu: read_cpu(), wan: read_dev_bytes(net.devs), devs: join(' ', net.devs), cores: [], total: 0, down: 0, up: 0 } : last;
	if (usable) {
		for (let k in sort(keys(next.cpu))) {
			const cur = next.cpu[k], old = last.cpu[k];
			const all = old ? cur[0] - old[0] : 0;
			const pct = all > 0 ? clamp_int((all - cur[1] + old[1]) * 100.0 / all, 0, 100) : 0;
			if (k == 'cpu')
				next.total = pct;
			else
				push(next.cores, pct);
		}
		if (next.devs == last.devs) {
			next.down = max(0, next.wan[0] - last.wan[0]) / dt;
			next.up = max(0, next.wan[1] - last.wan[1]) / dt;
		}
	}

	const router = { id: 'router', ip: net.ip, mac: '', name: 'This router', band: '' };
	// home: a home device's address. own: the router's. else: out on the internet.
	const kinds = {};
	const kind_of = (ip) => kinds[ip] = net.own[ip] ? 'own' :
		(clients[ip] || is_private_ip(ip) || (net.lan6[substr(ip, 0, 19)] && index(ip, ':') > 0)) ? 'home' : 'away';
	const device_of = (ip) => net.own[ip] ? router : clients[ip] ?? { id: ip, ip: short_ip(ip), mac: '', name: short_ip(ip), band: 'lan' };
	const services = {}, remotes = {}, devices = {}, ports = {};
	const categories = { web: 0, quic: 0, dns: 0, gaming: 0, vpn: 0, other: 0 };
	let total = 0, matched = 0, read = 0;
	const filtered = want.cc || want.asn || want.device || want.port;
	const bytes_now = next.bytes, bytes_was = usable ? last.bytes : {}, speeds_now = next.speeds;
	const track = fresh, per = dt;

	// The busiest connections: only one that beats the slowest of them is kept.
	let picked = [], floor = -1;
	const trim_picked = () => {
		picked = slice(sort(picked, (a, b) => b.score - a.score), 0, MAX_FLOWS_OUT);
		floor = length(picked) < MAX_FLOWS_OUT ? -1 : picked[-1].score;
	};

	// Each connection comes by here, so this makes as few objects and calls as it can.
	const ct = open('/proc/net/nf_conntrack', 'r');
	// ucode's file.read('line') returns "" at the end, not null.
	for (let line = ct?.read('line'); line && read < MAX_CT_LINES; line = ct.read('line')) {
		read++;
		// "… src=A dst=B sport=C dport=D packets=E bytes=F [UNREPLIED] src=G dst=H …
		// packets=K bytes=L …", split at the "=": each part has a value and the next name.
		// Without counting (nf_conntrack_acct), packets and bytes are not there.
		const f = split(line, '=');
		const proto = index(f[0], ' tcp ') > 0 ? 'tcp' : index(f[0], ' udp ') > 0 ? 'udp' : null;
		if (!proto)
			continue;
		const src = substr(f[1], 0, -4), dst = substr(f[2], 0, -6);
		const from = kinds[src] ?? kind_of(src), to = kinds[dst] ?? kind_of(dst);
		const counted = length(f) > 14;
		let up_b = 0, down_b = 0, home, remote, inbound = false;
		if (to == 'away' && from != 'away') {
			home = src;
			remote = dst;
			if (counted) {
				up_b = int(f[6]);
				down_b = int(f[12]);
			}
		}
		// from the internet: the answer says which device it went to. Without an answer it is a probe.
		else if (from == 'away' && to != 'away' && index(line, '[UNREPLIED]') < 0) {
			home = substr(f[counted ? 7 : 5], 0, -4);
			remote = src;
			inbound = true;
			if (counted) {
				down_b = int(f[6]);
				up_b = int(f[12]);
			}
		}
		else
			continue;

		total++;
		const port = int(f[4]), bytes = up_b + down_b;
		let down = 0, up = 0;
		if (counted) {
			const key = proto + f[1] + f[2] + f[3] + port;
			if (track) {
				bytes_now[key] = [ down_b, up_b ];
				if (usable) {
					// one that is new since the last sample: all of it came in that time
					const old = bytes_was[key];
					if (!old) {
						down = down_b / per;
						up = up_b / per;
					}
					else {
						if (down_b > old[0])
							down = (down_b - old[0]) / per;
						if (up_b > old[1])
							up = (up_b - old[1]) / per;
					}
					if (down || up)
						speeds_now[key] = [ down, up ];
				}
			}
			else {
				const s = speeds_now[key];
				if (s) {
					down = s[0];
					up = s[1];
				}
			}
		}
		const score = (down + up) * 1000000 + bytes;

		const pk = proto + port;
		let s = services[pk];
		if (!s) {
			s = services[pk] = { service: service_of(proto, port), category: category_of(proto, port) };
			ports[pk] = { port, proto, service: s.service, flows: 0, bytes: 0, downBps: 0, upBps: 0 };
		}
		categories[s.category]++;
		const p = ports[pk];
		p.flows++;
		p.bytes += bytes;

		const who = devices[home] ??= { ...device_of(home), flows: 0, rxBytes: 0, txBytes: 0, downBps: 0, upBps: 0, topService: s.service || s.category };
		who.flows++;
		who.rxBytes += down_b;
		who.txBytes += up_b;
		const r = remotes[remote] ??= { ip: remote, flows: 0, bytes: 0, downBps: 0, upBps: 0, score: -1, best: null };
		r.flows++;
		r.bytes += bytes;
		if (down || up) {
			p.downBps += down;
			p.upBps += up;
			who.downBps += down;
			who.upBps += up;
			r.downBps += down;
			r.upBps += up;
		}

		const best = score > r.score;
		let wanted = true;
		if (filtered) {
			const g = geo_cache[remote];
			wanted = (!want.device || who.id == want.device) && (!want.port || port == want.port && proto == want.proto) &&
				(!want.cc || g?.cc == want.cc) && (!want.asn || g?.asn == want.asn);
		}
		if (wanted)
			matched++;
		if (!best && (!wanted || score <= floor))
			continue;
		const flow = { score, down, up, down_b, up_b, who, remote, inbound, proto, port, s, line };
		if (best) {
			r.score = score;
			r.best = flow;
		}
		if (wanted && score > floor) {
			push(picked, flow);
			if (length(picked) >= 4 * MAX_FLOWS_OUT)
				trim_picked();
		}
	}
	ct?.close();
	trim_picked();
	if (fresh)
		last = next;

	// one device can have more addresses (IPv4 and IPv6)
	const homes = {};
	for (let ip, d in devices) {
		if (d.id == 'router')
			continue;
		const e = homes[d.id];
		if (!e)
			homes[d.id] = d;
		else
			for (let n in [ 'flows', 'rxBytes', 'txBytes', 'downBps', 'upBps' ])
				e[n] += d[n];
	}
	const ports_of = (proto) => slice(sort(filter(values(ports), (p) => p.proto == proto && p.port > 0), by_flows), 0, 10);

	// the places of the busiest new addresses first; the others follow in the next calls
	const ips = map(sort(filter(values(remotes), (r) => !geo_cache[r.ip] || geo_cache[r.ip].miss || now - geo_cache[r.ip].ts >= GEO_TTL), by_speed), (r) => r.ip);
	if (net.ip != '' && !is_private_ip(net.ip))
		unshift(ips, net.ip);
	resolve_geo(ips, gsrc, now);

	const countries = {}, asns = {};
	for (let ip, r in remotes) {
		const g = geo_cache[ip];
		const sum = (m, k, make) => {
			const e = m[k] ??= { ...make, flows: 0, bytes: 0, downBps: 0, upBps: 0, best: r.best };
			for (let n in [ 'flows', 'bytes', 'downBps', 'upBps' ])
				e[n] += r[n];
			if (r.best.score > e.best.score)
				e.best = r.best;
		};
		if (g?.cc)
			sum(countries, g.cc, { cc: g.cc, country: g.country || g.cc });
		if (g?.org)
			sum(asns, g.asn || g.org, { asn: g.asn, org: g.org, cc: g.cc });
	}
	const top_countries = top(countries, 14, by_speed);
	// the globe has a line to each of these, also when others are busier
	if (!filtered) {
		const shown = {};
		for (let f in picked)
			shown[geo_cache[f.remote]?.cc ?? ''] = true;
		for (let c in top_countries)
			if (!shown[c.cc])
				push(picked, c.best);
	}

	const speeds = (e) => {
		e.downBps = int(e.downBps * 8);
		e.upBps = int(e.upBps * 8);
		delete e.best;
		return e;
	};
	return {
		ts: now,
		geoSource: gsrc.mode,
		homeCc: home_country(net),
		wan: {
			device: join(', ', net.devs),
			downMbps: round2(last.down * 8.0 / 1000000.0),
			upMbps: round2(last.up * 8.0 / 1000000.0),
			latencyMs: read_latency()
		},
		cpu: { total: last.total, cores: last.cores },
		sqm: read_sqm(net.devs[0] ?? ''),
		offload: cursor().get('firewall', '@defaults[0]', 'flow_offloading') == '1',
		totalFlows: total,
		matchedFlows: matched,
		truncated: read >= MAX_CT_LINES,
		totalCountries: length(countries),
		categories,
		countries: map(top_countries, speeds),
		asns: map(top(asns, 10, by_speed), speeds),
		tcpPorts: map(ports_of('tcp'), speeds),
		udpPorts: map(ports_of('udp'), speeds),
		devices: map(top(homes, 14, by_traffic), speeds),
		flows: map(picked, (f) => {
			const g = geo_cache[f.remote];
			return {
				srcIp: f.who.ip,
				deviceId: f.who.id,
				device: f.who.name,
				band: f.who.band,
				dstIp: short_ip(f.remote),
				inbound: f.inbound,
				proto: f.proto,
				port: f.port,
				service: f.s.service,
				category: f.s.category,
				state: match(f.line, / (ESTABLISHED|SYN_SENT|SYN_RECV|FIN_WAIT|TIME_WAIT|CLOSE_WAIT|LAST_ACK) /)?.[1] ?? '',
				bytesDown: f.down_b,
				bytesUp: f.up_b,
				downBps: int(f.down * 8),
				upBps: int(f.up * 8),
				cc: g?.cc ?? '',
				country: g?.country ?? '',
				asn: g?.asn ?? '',
				org: g?.org ?? ''
			};
		}),
		probes: read_blocked_probes(gsrc, now)
	};
}

return {
	'milkflint.trafficflow': {
		// Without arguments: the busiest of all. port goes with proto.
		snapshot: {
			args: { cc: '', asn: '', device: '', proto: '', port: 0 },
			call: snapshot
		}
	}
};
