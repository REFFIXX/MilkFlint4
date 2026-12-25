// Automatic undo: before a save that can lock a person out, the page asks
// for a copy of the settings files that it changes. If no page confirms in
// time that the router still answers, the copies go back. The copy is on
// the router's storage, so pulling the plug undoes the change too.
'use strict';

import { access, chmod, mkdir, open, readfile, rename, unlink, lsdir, rmdir } from 'fs';

const PARENT = '/etc/milkflint';
const DIR = PARENT + '/undo';
const STATE = DIR + '/state.json';
export const UNDONE = '/tmp/milkflint-undone.json';
export const NAME = /^[A-Za-z0-9_-]{1,40}$/;

function uptime() {
	return int(+(split(readfile('/proc/uptime') ?? '0', ' ')[0]));
}

function release() {
	return match(readfile('/etc/openwrt_release') ?? '', /DISTRIB_REVISION='([^']*)'/)?.[1] ?? '';
}

function boot() {
	return trim(readfile('/proc/sys/kernel/random/boot_id') ?? '');
}

// The file is complete or it is not there, also after a power cut.
function put(path, text) {
	const tmp = `${path}.undo-new`;
	const f = open(tmp, 'w', 0o600);
	if (!f)
		return false;
	const all = f.write(text) == length(text);
	if (f.close() != true || !all || system([ 'fsync', tmp ]) != 0 || !rename(tmp, path)) {
		unlink(tmp);
		return false;
	}
	return true;
}

export function load() {
	try {
		const s = json(readfile(STATE) ?? 'null');
		return type(s) == 'object' && type(s.configs) == 'array' ? s : null;
	}
	catch (e) {
		return null;
	}
};

// Seconds until the change is undone, or null if none waits.
export function left() {
	const s = load();
	return s && s.boot == boot() ? max(0, s.until - uptime()) : null;
};

export function clear() {
	unlink(STATE);
	for (let name in lsdir(DIR) ?? [])
		unlink(`${DIR}/${name}`);
	rmdir(DIR);
};

export function arm(configs, seconds) {
	clear();
	mkdir(PARENT, 0o700);
	if (!access(DIR) && !mkdir(DIR, 0o700))
		return null;
	chmod(DIR, 0o700);
	for (let name in configs)
		if (!put(`${DIR}/${name}`, readfile(`/etc/config/${name}`) ?? '')) {
			clear();
			return null;
		}
	const id = `${boot()}-${uptime()}-${time()}`;
	// last: without this file there is nothing to undo
	if (!put(STATE, sprintf('%J', { id, configs, until: uptime() + seconds, boot: boot(), release: release() }))) {
		clear();
		return null;
	}
	return id;
};

// The old files back. Only what differs is written, so an undo of nothing changes nothing.
export function undo() {
	const s = load();
	if (!s)
		return false;
	const back = [];
	for (let name in s.configs) {
		const text = match(name, NAME) ? readfile(`${DIR}/${name}`) : null;
		if (text == null || text == (readfile(`/etc/config/${name}`) ?? ''))
			continue;
		if (put(`/etc/config/${name}`, text))
			push(back, name);
	}
	clear();
	if (length(back))
		put(UNDONE, sprintf('%J', { at: time(), configs: back }));
	return length(back) > 0;
};

// At boot: the plug was pulled before anyone confirmed. An upgrade in that
// time brings settings of its own, so then the copy is only thrown away.
export function after_boot() {
	const s = load();
	if (!s || s.release != release()) {
		clear();
		return false;
	}
	return undo();
};
