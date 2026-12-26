// What mesh11sd says about the mesh, for the Mesh and Wi-Fi Health plugins.
// mesh11sd has no ubus object: "mesh11sd status" prints JSON, with every
// number as text. Under each of "mesh_interfaces" it lists "peers" (the other
// mesh routers, by address) and "stations" (phones and laptops, on any of the
// routers). Only the peers are mesh routers.
'use strict';

import { popen, readfile } from 'fs';
import * as nl80211 from 'nl80211';

function number(v) {
	if (type(v) == 'int' || type(v) == 'double')
		return v;
	return (type(v) == 'string' && match(v, /^-?[0-9]+(\.[0-9]+)?$/)) ? +v : null;
}

/** Whether procd runs mesh11sd. */
export function running(bus) {
	const svc = bus?.call('service', 'list', { name: 'mesh11sd' });
	for (let _, inst in svc?.mesh11sd?.instances ?? {})
		if (inst?.running)
			return true;
	return false;
};

/** "mesh11sd status", read; null when there is no answer or it isn't JSON. */
export function read() {
	const p = popen('timeout 10 mesh11sd status 2>/dev/null', 'r');
	if (!p)
		return null;
	const text = trim(p.read('all') ?? '');
	p.close();
	try {
		const st = json(text);
		return type(st) == 'object' ? st : null;
	}
	catch (e) {
		return null;
	}
};

/**
 * How well this router hears each router it links to directly: address to dBm.
 * Read from the kernel: the ubus object iwinfo is in rpcd, which can't answer
 * while it waits for one of its own plugins. And mesh11sd's own report is no
 * JSON for a mesh interface without a name in /etc/config/wireless.
 */
export function signals() {
	const c = nl80211.const, dump = (cmd, args) => nl80211.request(cmd, c.NLM_F_DUMP, args) ?? [];
	const out = {};
	for (let i in dump(c.NL80211_CMD_GET_INTERFACE, {}))
		if (i?.iftype == c.NL80211_IFTYPE_MESH_POINT && i.ifname)
			for (let s in dump(c.NL80211_CMD_GET_STATION, { dev: i.ifname }))
				if (type(s?.mac) == 'string')
					out[lc(s.mac)] = type(s.sta_info?.signal) == 'int' ? s.sta_info.signal : null;
	return out;
};

// what the kernel says for a cost it does not know
const NO_METRIC = 4294967295;

function metric(p) {
	const airtime = number(p?.airtime_metric);
	return airtime == null || airtime == NO_METRIC ? number(p?.mpath_metric) : airtime;
}

/** The other mesh routers, up to 24: those of mesh11sd, then those only the kernel lists. */
export function peers(st, heard) {
	const out = [], listed = {};
	for (let _, info in st?.mesh_interfaces ?? {})
		for (let mac, p in type(info?.peers) == 'object' ? info.peers : {}) {
			// this router itself, or one it has no way to
			if (number(p?.hop_count) == 0)
				continue;
			listed[lc(mac)] = true;
			push(out, {
				id: mac,
				hostname: null,
				mac,
				signal: heard?.[lc(mac)] ?? null,
				metric: metric(p),
				hops: number(p?.hop_count)
			});
		}
	for (let mac, signal in heard ?? {})
		if (!listed[mac])
			push(out, { id: mac, hostname: null, mac, signal, metric: null, hops: 1 });
	return slice(out, 0, 24);
};

const ADDRESS = /^[0-9]{1,3}(\.[0-9]{1,3}){3}$/;

/** The mesh as the kernel has it: links, paths, and who is behind each router. And how many devices are on the Wi-Fi of this one. */
function kernel_mesh() {
	const c = nl80211.const, dump = (cmd, args) => nl80211.request(cmd, c.NLM_F_DUMP, args) ?? [];
	const out = { links: {}, paths: {}, behind: {}, devices: null };
	for (let i in dump(c.NL80211_CMD_GET_INTERFACE, {})) {
		if (i?.iftype == c.NL80211_IFTYPE_AP && i.ifname)
			out.devices = (out.devices ?? 0) + length(dump(c.NL80211_CMD_GET_STATION, { dev: i.ifname }));
		if (i?.iftype != c.NL80211_IFTYPE_MESH_POINT || !i.ifname)
			continue;
		for (let s in dump(c.NL80211_CMD_GET_STATION, { dev: i.ifname })) {
			const info = s?.sta_info;
			out.links[lc(s.mac)] = {
				signal: type(info?.signal) == 'int' ? info.signal : null,
				// Mbit/s; the kernel counts in 100 kbit/s
				rate: type(info?.tx_bitrate?.bitrate32) == 'int' ? info.tx_bitrate.bitrate32 / 10 : null,
				rx: info?.rx_bytes64 ?? null,
				tx: info?.tx_bytes64 ?? null
			};
		}
		for (let p in dump(c.NL80211_CMD_GET_MPATH, { dev: i.ifname }))
			out.paths[lc(p.mac)] = { via: lc(p.mpath_next_hop ?? ''), hops: p.mpath_info?.hop_count ?? null };
		for (let p in dump(c.NL80211_CMD_GET_MPP, { dev: i.ifname }))
			out.behind[lc(p.mac)] = lc(p.mpath_next_hop ?? '');
	}
	return out;
}

/** IPv4 address to MAC address, of the devices this router talked to. */
function neighbours() {
	const out = {};
	for (let line in split(readfile('/proc/net/arp') ?? '', '\n')) {
		const f = split(trim(line), /[ \t]+/);
		// flags 0x0: it did not answer
		if (match(f[0], ADDRESS) && f[2] != '0x0')
			out[f[0]] = lc(f[3]);
	}
	return out;
}

/** The address each device got from this router and the name it gave itself, by MAC address. */
function lease_names() {
	const out = {};
	for (let line in split(readfile('/tmp/dhcp.leases') ?? '', '\n')) {
		const f = split(line, ' ');
		if (length(f) >= 4)
			out[lc(f[1])] = { ip: f[2], name: f[3] == '*' ? null : f[3] };
	}
	return out;
}

/** mesh11sd gives the parts of one router addresses that differ in the fourth byte only. */
function same_router(a, b) {
	const x = split(a, ':'), y = split(b, ':');
	return length(x) == 6 && length(y) == 6 && join(':', [ ...slice(x, 0, 3), ...slice(x, 4) ]) == join(':', [ ...slice(y, 0, 3), ...slice(y, 4) ]);
}

/**
 * The routers around this one, for the map. "seen" has what map() gathers:
 *   mesh: kernel_mesh(), roaming: usteer's remote_info, arp: neighbours(),
 *   names: lease_names(), gateway: the address this router gets internet from
 *   over its own LAN (it is an access point then), portal: the mesh address of
 *   the main router, as mesh11sd has it.
 */
export function chart(seen) {
	const nodes = {}, order = [];
	const add = (id, node) => {
		if (!nodes[id] && length(order) < 24) {
			nodes[id] = { id, name: null, ip: null, link: null, signal: null, rate: null, rx: null, tx: null, hops: null, via: null, devices: null, ...node };
			push(order, id);
		}
		return nodes[id];
	};

	const mesh = seen.mesh ?? {};
	for (let mac, l in mesh.links ?? {})
		add(mac, { link: 'mesh', hops: 1, ...l });
	for (let mac, p in mesh.paths ?? {})
		if (!nodes[mac] && p.hops > 1)
			add(mac, { link: 'mesh', hops: p.hops, via: p.via });
	for (let on in order)
		for (let mac, lease in seen.names ?? {})
			if (same_router(mac, on)) {
				nodes[on].name ??= lease.name;
				// its other addresses are in the network of mesh11sd's own tunnel
				if (mesh.behind?.[mac] == on)
					nodes[on].ip ??= lease.ip;
			}

	// usteer hears from every router in the network that runs it: "<address>#<interface>"
	const radios = {};
	for (let key, info in seen.roaming ?? {}) {
		const ip = split(key, '#')[0];
		radios[ip] ??= { devices: 0 };
		radios[ip].devices += type(info?.n_assoc) == 'int' ? info.n_assoc : 0;
	}
	if (seen.gateway)
		radios[seen.gateway] ??= { devices: null };
	const taken = {}, address = {};
	for (let ip, r in radios) {
		const mac = seen.arp?.[ip];
		const on = mac ? (nodes[mac] ? mac : mesh.behind?.[mac]) : null;
		let node;
		if (on && nodes[on] && !taken[on]) {
			node = nodes[on];
			taken[on] = true;
		}
		else
			// with no address in the table, how it is connected is not known
			node = add(mac ?? ip, { link: mac ? 'wire' : null, via: on && nodes[on] ? on : null });
		if (!node)
			continue;
		node.ip = ip;
		node.devices = r.devices;
		node.name ??= seen.names?.[mac]?.name;
		address[ip] = node.id;
	}

	let main = seen.gateway ? address[seen.gateway] : null;
	if (!main && seen.portal && nodes[seen.portal])
		main = seen.portal;
	return { main: main ?? null, nodes: map(order, (id) => nodes[id]) };
};

/** Everything the map of the Mesh page draws. */
export function map_of(bus) {
	const roaming = bus?.call('usteer', 'remote_info') ?? {};
	const here = bus?.call('usteer', 'local_info');
	let gateway = null, address = null, online = false;
	for (let i in bus?.call('network.interface', 'dump')?.interface ?? []) {
		if (!i?.up)
			continue;
		const next = filter(i.route ?? [], (r) => r?.target == '0.0.0.0' && r.mask == 0)[0]?.nexthop;
		online ||= next != null;
		if (i.interface == 'lan') {
			address = i['ipv4-address']?.[0]?.address ?? null;
			gateway = match(next ?? '', ADDRESS) && next != '0.0.0.0' ? next : null;
		}
	}

	// a router that only broadcasts is not in the table of addresses until it is asked
	let arp = neighbours();
	const ask = [];
	for (let key in keys(roaming)) {
		const ip = split(key, '#')[0];
		if (match(ip, ADDRESS) && !arp[ip] && !(ip in ask) && length(ask) < 16)
			push(ask, ip);
	}
	if (length(ask)) {
		system(`for ip in ${join(' ', ask)}; do ping -c1 -W1 $ip >/dev/null 2>&1 & done; wait`);
		arp = neighbours();
	}

	const portal = match(readfile('/tmp/mesh11sd/active_portal') ?? '', /portal_mac="([0-9a-fA-F:]{17})"/);
	const radio = kernel_mesh();
	const out = chart({
		mesh: radio, roaming, arp, names: lease_names(), gateway, portal: portal ? lc(portal[1]) : null
	});
	return {
		self: { name: trim(readfile('/proc/sys/kernel/hostname') ?? '') || null, ip: address, devices: radio.devices },
		online, ...out, roaming: here != null
	};
};
