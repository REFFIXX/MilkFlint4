// The packages someone added to this router, and what became of them after an
// upgrade. An upgrade replaces the whole system, so the names go along with
// the settings, and packages-restore installs them again.
'use strict';

import { basename, glob, readfile, rename, stat, unlink, writefile } from 'fs';

const DIR = '/etc/milkflint';
export const LIST = `${DIR}/packages-added`;
export const PENDING = `${DIR}/packages-pending`;
export const FAILED = `${DIR}/packages-failed`;

const NAME = /^([A-Za-z0-9][A-Za-z0-9._+-]*)(@[A-Za-z0-9._-]+)?(.*)$/;

function lines(path) {
	return filter(split(readfile(path) ?? '', '\n'), (l) => l != '');
}

export function names(db) {
	const out = {};
	for (let line in lines(db))
		if (substr(line, 0, 2) == 'P:')
			out[substr(line, 2)] = true;
	return out;
};

// apk's world is what was asked for, without the packages those pulled in.
// What the firmware has is not added. `file` is a package installed from a
// file: apk then writes its checksum (name><Q1...), and no source has it.
export function added(root) {
	const shipped = names(`${root ?? ''}/rom/lib/apk/db/installed`);
	const out = [];
	if (!length(shipped))
		return out;
	for (let line in lines(`${root ?? ''}/etc/apk/world`)) {
		const m = match(line, NAME);
		if (m && !shipped[m[1]])
			push(out, { name: m[1], tag: m[2] ?? '', file: index(m[3], '><') == 0 });
	}
	return out;
};

export function pending() {
	return map(filter(lines(PENDING), (l) => index(l, 'package ') == 0), (l) => split(substr(l, 8), '@')[0]);
};

export function failed() {
	const here = names('/lib/apk/db/installed');
	const out = [];
	for (let line in lines(FAILED)) {
		const at = index(line, '\t');
		const name = at < 0 ? line : substr(line, 0, at);
		if (!here[name])
			push(out, { name, reason: at < 0 ? '' : substr(line, at + 1) });
	}
	return out;
};

function save(path, rows) {
	if (!length(rows)) {
		unlink(path);
		return true;
	}
	const tmp = `${path}.new`;
	return writefile(tmp, join('\n', rows) + '\n') != null && rename(tmp, path) == true;
}

// Run by sysupgrade, before an upgrade and for every backup. Returns the files
// that have to go along.
export function keep(root) {
	const at = root ?? '';
	const rows = {};
	for (let p in added(root))
		rows[p.file ? `file ${p.name}` : `package ${p.name}${p.tag}`] = true;
	// an upgrade before the last one had put everything back
	for (let l in lines(`${at}${PENDING}`))
		rows[l] = true;
	if (length(rows))
		for (let path in glob(`${at}/etc/init.d/[!.]*`)) {
			const name = basename(path);
			// one that came with a package, and was turned off
			if (!stat(`${at}/rom/etc/init.d/${name}`) && !length(glob(`${at}/etc/rc.d/S??${name}`)))
				rows[`off ${name}`] = true;
		}
	if (!save(`${at}${LIST}`, keys(rows)) || !length(rows))
		return [];
	const files = [ LIST ];
	// where the packages came from, and the keys that vouch for it
	for (let path in [ ...glob(`${at}/etc/apk/keys/[!.]*`), ...glob(`${at}/etc/apk/repositories.d/[!.]*.list`) ]) {
		const file = substr(path, length(at));
		if (!stat(`${at}/rom${file}`))
			push(files, file);
	}
	return files;
};

// After an upgrade, or a backup that was put back: the list becomes work to do.
export function begin() {
	return stat(LIST) != null && rename(LIST, PENDING) == true;
};

export function retry() {
	const rows = lines(PENDING);
	for (let f in failed())
		if (f.reason != 'file' && index(rows, `package ${f.name}`) < 0)
			push(rows, `package ${f.name}`);
	return save(PENDING, rows) && (unlink(FAILED), true);
};

export function forget() {
	unlink(PENDING);
	unlink(FAILED);
};
