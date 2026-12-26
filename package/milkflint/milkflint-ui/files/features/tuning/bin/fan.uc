// The fan of the router (the Performance Tuning page). The kernel runs the fan by the
// temperature of the CPU, in three speeds. Here only the temperatures at which it goes to
// each speed change, and only to lower ones. The kernel stays in charge: with this script gone,
// the fan still turns, and the router still switches off when it is much too hot.
'use strict';

import { lsdir, readfile, writefile } from 'fs';

// The board's own, in °C: low, medium, high (mt7988a-glinet-gl-be14000.dts).
export const DEFAULT = [ 60, 80, 110 ];
// Lower would keep the fan on for good, and higher than the board's own is never allowed.
const LOWEST = 45;
const APART = 5;

function text(path) {
	return trim(readfile(path) ?? '');
}

function number(path) {
	const v = text(path);
	return match(v, /^-?[0-9]+$/) ? +v : null;
}

// Three temperatures that go up, as numbers, or null.
export function parse(low, medium, high) {
	const out = [];
	for (let i, v in [ low, medium, high ]) {
		if (!match(`${v ?? ''}`, /^[0-9]{2,3}$/))
			return null;
		const n = +v;
		if (n < (i ? out[i - 1] + APART : LOWEST) || n > DEFAULT[i])
			return null;
		push(out, n);
	}
	return out;
};

// The fan and the files of its temperatures. null: this router has no fan that we know.
export function find(sys) {
	const base = `${sys ?? '/sys'}/class/thermal`;
	let fan = null, zone = null;
	for (let name in lsdir(base) ?? []) {
		if (match(name, /^cooling_device[0-9]+$/) && text(`${base}/${name}/type`) == 'pwm-fan')
			fan = `${base}/${name}`;
		if (match(name, /^thermal_zone[0-9]+$/) && text(`${base}/${name}/type`) == 'cpu-thermal')
			zone = `${base}/${name}`;
	}
	if (!fan || !zone)
		return null;
	const trips = [];
	for (let f in lsdir(zone) ?? []) {
		const m = match(f, /^trip_point_([0-9]+)_type$/);
		if (!m || text(`${zone}/${f}`) != 'active')
			continue;
		const path = `${zone}/trip_point_${m[1]}_temp`;
		push(trips, { path, temp: number(path) ?? 0 });
	}
	// the coolest one is for a fan that stands still
	if (length(trips) != 4)
		return null;
	sort(trips, (a, b) => a.temp - b.temp);
	return { fan, zone, trips: slice(trips, 1) };
};

// Gives the kernel the temperatures. False: it did not take them, and it has the board's own.
export function set(temps, sys) {
	const f = find(sys);
	if (!f)
		return false;
	const write = (list) => {
		let ok = true;
		for (let i, t in f.trips) {
			writefile(t.path, `${list[i] * 1000}\n`);
			ok = ok && number(t.path) == list[i] * 1000;
		}
		return ok;
	};
	if (write(temps))
		return true;
	write(DEFAULT);
	return false;
};

export function status(sys) {
	const f = find(sys);
	if (!f)
		return null;
	let rpm = null;
	const hwmon = `${sys ?? '/sys'}/class/hwmon`;
	for (let hw in lsdir(hwmon) ?? [])
		if (text(`${hwmon}/${hw}/name`) == 'pwmfan')
			rpm = number(`${hwmon}/${hw}/fan1_input`);
	return {
		temps: map(f.trips, (t) => int(t.temp / 1000)),
		level: number(`${f.fan}/cur_state`),
		rpm,
	};
};
