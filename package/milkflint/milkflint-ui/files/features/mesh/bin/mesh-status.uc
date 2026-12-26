// What mesh11sd says about the mesh, for the Mesh and Wi-Fi Health plugins.
// mesh11sd has no ubus object: "mesh11sd status" prints JSON, with every
// number as text. Under each of "mesh_interfaces" it lists "peers" (the other
// mesh routers, by address) and "stations" (phones and laptops, on any of the
// routers). Only the peers are mesh routers.
'use strict';

import { popen } from 'fs';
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
 * while it waits for one of its own plugins.
 */
export function signals(st) {
	const out = {};
	for (let ifname in keys(st?.mesh_interfaces ?? {}))
		for (let s in nl80211.request(nl80211.const.NL80211_CMD_GET_STATION, nl80211.const.NLM_F_DUMP, { dev: ifname }) ?? [])
			if (type(s?.mac) == 'string' && type(s.sta_info?.signal) == 'int')
				out[lc(s.mac)] = s.sta_info.signal;
	return out;
};

/** The other mesh routers, up to 24. */
export function peers(st, heard) {
	const out = [];
	for (let _, info in st?.mesh_interfaces ?? {}) {
		if (type(info?.peers) != 'object')
			continue;
		for (let mac, p in info.peers) {
			if (length(out) >= 24)
				return out;
			push(out, {
				id: mac,
				hostname: null,
				mac,
				signal: heard?.[lc(mac)] ?? null,
				metric: number(p?.airtime_metric) ?? number(p?.mpath_metric),
				hops: number(p?.hop_count)
			});
		}
	}
	return out;
};
