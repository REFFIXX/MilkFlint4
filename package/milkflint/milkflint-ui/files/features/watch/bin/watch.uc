// What the router remembers of a week, and what it tells a phone about:
// shared by the watch service, the notification hooks, and the pages' plugin.
'use strict';

import { chmod, mkdir, open, readfile, rename, unlink } from 'fs';
import { cursor } from 'uci';

export const RAM = '/tmp/milkflint/watch.json';
export const SAVED = '/etc/milkflint/watch.json';
export const EVENTS = '/tmp/milkflint/watch-events';
export const MAX_KNOWN = 1024;
export const MAX_REPORTS = 12;
export const DAY = 86400;

export function enabled() {
	return cursor().get('milkflint', 'watch', 'enabled') != '0';
};

// The Monday that a time is in, at 0:00 by the router's clock.
export function monday(t) {
	const l = localtime(t);
	return timelocal({ year: l.year, mon: l.mon, mday: l.mday - ((l.wday || 7) - 1), hour: 0, min: 0, sec: 0, isdst: -1 });
};

export function new_week(t) {
	return { start: monday(t), since: t, usage: {}, outages: [], new_devices: [], firewall: 0, attackers: 0,
		dns: 0, dns_blocked: 0, radar: 0, signal: {} };
};

export function fresh(t) {
	return { version: 1, week: new_week(t), last: {}, known: {}, learn_until: t + DAY, firmware: {}, reports: [] };
};

export function load(path, t) {
	let s;
	try { s = json(readfile(path) ?? 'null'); }
	catch (e) { s = null; }
	if (type(s) != 'object' || s.version != 1 || type(s.week) != 'object')
		return null;
	return { ...fresh(t), ...s, week: { ...new_week(s.week.start ?? t), ...s.week } };
};

// complete, or not there: these survive a power cut and a full disk
export function save(path, state) {
	const dir = replace(path, /\/[^\/]*$/, '');
	mkdir(dir, 0o700);
	const text = sprintf('%J', state);
	const f = open(`${path}.new`, 'w', 0o600);
	if (!f)
		return false;
	const all = f.write(text) == length(text);
	if (f.close() != true || !all || (path == SAVED && system([ 'fsync', `${path}.new` ]) != 0) || !rename(`${path}.new`, path)) {
		unlink(`${path}.new`);
		return false;
	}
	return true;
};

// What a counter grew by. A counter that is smaller than before began again.
export function grown(before, now) {
	if (before == null)
		return 0;
	return now >= before ? now - before : now;
};

// Adds the growth of { mac: [ down, up ] } to the week.
export function add_usage(week, before, now) {
	if (before == null)
		return;
	for (let mac, n in now) {
		const old = before[mac] ?? [ 0, 0 ];
		const down = grown(old[0], n[0]), up = grown(old[1], n[1]);
		if (down + up > 0)
			week.usage[mac] = [ (week.usage[mac]?.[0] ?? 0) + down, (week.usage[mac]?.[1] ?? 0) + up ];
	}
};

// What banIP's five-minute slots have since the last look.
export function slots_since(series, end) {
	const step = series?.step ?? 300, last = series?.end ?? 0;
	const list = length(series?.counted) ? series.counted : (series?.logged ?? []);
	if (!last || end == null || last <= end)
		return 0;
	let n = 0;
	for (let v in slice(list, -min(int((last - end) / step), length(list) || 1)))
		n += v ?? 0;
	return n;
};

export function duration(s) {
	if (s < 60)
		return `${s} seconds`;
	const m = int((s + 30) / 60);
	if (m < 60)
		return m == 1 ? '1 minute' : `${m} minutes`;
	const h = int(m / 60), rest = m % 60;
	return (h == 1 ? '1 hour' : `${h} hours`) + (rest ? ` ${rest} min` : '');
};

export function clock_text(t) {
	const l = localtime(t);
	return sprintf('%02d:%02d', l.hour, l.min);
};

export function size_text(bytes) {
	const units = [ 'B', 'KB', 'MB', 'GB', 'TB' ];
	let n = bytes * 1.0, i = 0;
	while (n >= 1000 && i < 4) {
		n /= 1000;
		i++;
	}
	return sprintf(n < 10 && i > 0 ? '%.1f %s' : '%.0f %s', n, units[i]);
};

// "3.2.10" is newer than "3.2.9"; anything that is not a plain version is not.
export function newer(a, b) {
	const x = match(a ?? '', /^v?([0-9]+)\.([0-9]+)\.([0-9]+)$/), y = match(b ?? '', /^v?([0-9]+)\.([0-9]+)\.([0-9]+)$/);
	if (!x || !y)
		return false;
	for (let i = 1; i <= 3; i++)
		if (+x[i] != +y[i])
			return +x[i] > +y[i];
	return false;
};

export function mac_ok(mac) {
	return type(mac) == 'string' && match(mac, /^[0-9a-f]{2}(:[0-9a-f]{2}){5}$/) != null;
};

// A device that connects: true if it is new and the router knows its people by
// now. In the first day it only learns, or an upgrade would report every device.
export function meet(state, mac, t) {
	const is_new = state.known[mac] == null;
	state.known[mac] = t;
	const macs = keys(state.known);
	if (length(macs) > MAX_KNOWN) {
		sort(macs, (a, b) => state.known[a] - state.known[b]);
		for (let old in slice(macs, 0, length(macs) - MAX_KNOWN))
			delete state.known[old];
	}
	return is_new && t >= state.learn_until;
};

// The week as the page and the message show it.
export function summary(week, end) {
	let down = 0, up = 0, off = 0;
	const devices = [];
	for (let mac, n in week.usage) {
		down += n[0];
		up += n[1];
		push(devices, { mac, down: n[0], up: n[1] });
	}
	sort(devices, (a, b) => (b.down + b.up) - (a.down + a.up));
	for (let o in week.outages)
		off += (o.end ?? end) - o.start;
	const weak = [];
	for (let mac, n in week.signal)
		if (n[1] >= 4 && n[0] / n[1] <= -75)
			push(weak, { mac, signal: int(n[0] / n[1]) });
	sort(weak, (a, b) => a.signal - b.signal);
	return {
		start: week.start, since: week.since, end, down, up, devices: slice(devices, 0, 10),
		outages: week.outages, offline: off, new_devices: week.new_devices, firewall: week.firewall,
		attackers: week.attackers, dns: week.dns, dns_blocked: week.dns_blocked, radar: week.radar,
		weak: slice(weak, 0, 5), quality: week.quality ?? null
	};
};

// The report as one message. name: a device's name from its MAC.
export function report_text(r, name) {
	const out = [ `Used: ${size_text(r.down)} down, ${size_text(r.up)} up` + (length(r.devices) ? `. Most: ${name(r.devices[0].mac)}` : '') ];
	push(out, length(r.outages) ? `Internet down: ${length(r.outages)} ${length(r.outages) == 1 ? 'time' : 'times'}, ${duration(r.offline)} in total` : 'Internet: no outages');
	if (r.firewall + r.dns_blocked + r.attackers > 0)
		push(out, `Blocked: ${r.firewall} connections, ${r.dns_blocked} DNS lookups, ${r.attackers} ${r.attackers == 1 ? 'attacker' : 'attackers'}`);
	if (length(r.new_devices))
		push(out, `New devices: ${length(r.new_devices)}`);
	if (length(r.weak))
		push(out, `Weakest Wi-Fi: ${name(r.weak[0].mac)} (${r.weak[0].signal} dBm)`);
	return join('\n', out);
};
