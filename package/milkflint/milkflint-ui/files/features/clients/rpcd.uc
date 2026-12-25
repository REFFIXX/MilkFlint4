// rpcd plugin for All devices: first-seen / last-seen per MAC, kept in one
// small JSON file that an upgrade and a backup keep (the package's conffiles).
// `sync` refreshes last-seen for devices that are online now, records first-seen
// the first time a MAC appears, and forgets anyone not seen for 30 days.
// `forget` hides offline devices until they connect again. The router can still
// have a lease or a neighbour entry for them, so the mark has to be kept here.
'use strict';

import { readfile, writefile, rename, mkdir, access } from 'fs';

const DIR = '/etc/milkflint';
const FILE = `${DIR}/devices.json`;
const RETAIN = 30 * 24 * 3600;
const MAX_DEVICES = 512;
const MAX_BYTES = 65536;

const read_json = (path) => {
	try {
		return json(readfile(path) ?? 'null');
	}
	catch (e) {
		return null;
	}
};

const mac_ok = (v) => type(v) == 'string' && match(lc(v), /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/) != null;

function load_store() {
	const data = read_json(FILE);
	const raw = (type(data) == 'object' && type(data.devices) == 'object') ? data.devices : {};
	const out = {};
	for (let mac in raw) {
		if (!mac_ok(mac))
			continue;
		const e = raw[mac];
		if (type(e) != 'object' || type(e.first_seen) != 'int' || type(e.last_seen) != 'int')
			continue;
		if (e.first_seen <= 0 || e.last_seen <= 0 || e.last_seen < e.first_seen)
			continue;
		out[lc(mac)] = { first_seen: e.first_seen, last_seen: e.last_seen, ...(e.hidden == true ? { hidden: true } : {}) };
	}
	return out;
}

function save_store(devices) {
	const text = sprintf('%J', { devices });
	if (length(text) > MAX_BYTES)
		return { error: 'size' };
	mkdir(DIR, 0o700);
	if (!writefile(`${FILE}.tmp`, text) || system([ 'fsync', `${FILE}.tmp` ]) != 0 || !rename(`${FILE}.tmp`, FILE))
		return { error: 'write' };
	return null;
}

function list_of(devices) {
	const out = [];
	for (let mac in devices)
		push(out, { mac, first_seen: devices[mac].first_seen, last_seen: devices[mac].last_seen, hidden: devices[mac].hidden == true });
	return out;
}

function sync(req) {
	const now = time();
	const seen = req.args?.seen;
	if (type(seen) != 'array' || length(seen) > MAX_DEVICES)
		return { error: 'seen' };
	const devices = load_store();
	let dirty = false;
	for (let mac in seen) {
		if (!mac_ok(mac))
			return { error: 'mac' };
		const key = lc(mac);
		const held = devices[key];
		if (held == null) {
			devices[key] = { first_seen: now, last_seen: now };
			dirty = true;
		}
		else if (held.hidden || now - held.last_seen >= 60) {
			devices[key] = { first_seen: held.first_seen, last_seen: now };
			dirty = true;
		}
	}
	const kept = {};
	for (let mac in devices) {
		if (now - devices[mac].last_seen <= RETAIN)
			kept[mac] = devices[mac];
		else
			dirty = true;
	}
	if (length(keys(kept)) > MAX_DEVICES)
		return { error: 'size' };
	if (dirty) {
		const err = save_store(kept);
		if (err != null)
			return err;
	}
	return { now, retain: RETAIN, devices: list_of(kept) };
}

function forget(req) {
	const now = time();
	const macs = req.args?.macs;
	if (type(macs) != 'array' || length(macs) > MAX_DEVICES)
		return { ok: false, error: 'macs' };
	const devices = load_store();
	for (let mac in macs) {
		if (!mac_ok(mac))
			return { ok: false, error: 'mac' };
		const held = devices[lc(mac)] ?? { first_seen: now, last_seen: now };
		devices[lc(mac)] = { ...held, hidden: true };
	}
	if (length(keys(devices)) > MAX_DEVICES)
		return { ok: false, error: 'size' };
	const err = save_store(devices);
	return err != null ? { ok: false, ...err } : { ok: true };
}

function get() {
	const now = time();
	const devices = load_store();
	const kept = {};
	let changed = false;
	for (let mac in devices) {
		if (now - devices[mac].last_seen <= RETAIN)
			kept[mac] = devices[mac];
		else
			changed = true;
	}
	if (changed || (access(FILE) && length(keys(kept)) != length(keys(devices)))) {
		const err = save_store(kept);
		if (err != null)
			return err;
	}
	return { now, retain: RETAIN, devices: list_of(kept) };
}

return {
	'milkflint.devices': {
		get: { call: get },
		sync: { args: { seen: [] }, call: sync },
		forget: { args: { macs: [] }, call: forget }
	}
};
