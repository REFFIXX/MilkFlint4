// rpcd plugin for the "backup-reset" feature: backup restore, factory reset,
// and lightweight on-router configuration snapshots (/etc/milkflint/snapshots,
// max 5 compressed /etc/config archives, root-only 0700/0600).
'use strict';

import { chmod, lsdir, mkdir, popen, readfile, rename, stat, unlink, writefile } from 'fs';
import * as packages from '/usr/libexec/milkflint/packages-keep.uc';
import * as undo from '/usr/libexec/milkflint/undo.uc';

const BACKUP = '/tmp/milkflint-restore.tar.gz';
const MAX_BACKUP_SIZE = 33554432;
const SNAP_DIR = '/etc/milkflint/snapshots';
const SNAP_INDEX = `${SNAP_DIR}/index.json`;
const MAX_SNAPSHOTS = 5;

function ensure_snap_dir() {
	mkdir('/etc/milkflint', 0o700);
	chmod('/etc/milkflint', 0o700);
	mkdir(SNAP_DIR, 0o700);
	chmod(SNAP_DIR, 0o700);
}

function read_index() {
	try {
		const raw = readfile(SNAP_INDEX);
		if (raw != null) {
			const parsed = json(raw);
			if (type(parsed) == 'array')
				return parsed;
		}
	}
	catch (e) {
		// Fall through to rebuild from existing archives on disk rather than orphaning them.
	}
	const rebuilt = [];
	for (let name in lsdir(SNAP_DIR) ?? []) {
		const m = match(name, /^([0-9]{10,14}-[a-z0-9]{4})\.tar\.gz$/);
		if (!m)
			continue;
		const ts = +split(m[1], '-')[0];
		push(rebuilt, { id: m[1], label: 'Recovered snapshot', created: ts > 0 ? ts : 0 });
	}
	return sort(rebuilt, (a, b) => (b.created ?? 0) - (a.created ?? 0));
}

function write_index(items) {
	ensure_snap_dir();
	const tmp = `${SNAP_INDEX}.tmp`;
	if (!writefile(tmp, sprintf('%J', items))) {
		unlink(tmp);
		return false;
	}
	chmod(tmp, 0o600);
	system([ 'fsync', tmp ]);
	if (!rename(tmp, SNAP_INDEX)) {
		unlink(tmp);
		return false;
	}
	return true;
}

function safe_id(id) {
	return type(id) == 'string' && match(id, /^[0-9]{10,14}-[a-z0-9]{4}$/) != null;
}

function snap_path(id) {
	return `${SNAP_DIR}/${id}.tar.gz`;
}

function rand_tag() {
	const hex = readfile('/dev/urandom', 2);
	if (hex && length(hex) == 2)
		return sprintf('%02x%02x', ord(hex, 0), ord(hex, 1));
	return sprintf('%04x', time() & 0xffff);
}

function list_snapshots() {
	const out = [];
	for (let s in read_index()) {
		if (!safe_id(s.id))
			continue;
		const st = stat(snap_path(s.id));
		if (!st)
			continue;
		push(out, { id: s.id, label: s.label ?? 'Snapshot', created: s.created ?? 0, size: st.size ?? 0 });
	}
	return out;
}

function save_snapshot(raw_label) {
	ensure_snap_dir();
	const label = trim(type(raw_label) == 'string' ? raw_label : '');
	if (length(label) > 192)
		return { error: 'Label is too long (max 48 characters).' };
	const now = time();
	const id = `${now}-${rand_tag()}`;
	const target = snap_path(id);
	const tfd = popen(`tar -czf '${target}' -C / etc/config 2>&1`, 'r');
	if (!tfd)
		return { error: 'Could not start tar to create snapshot.' };
	const tout = trim(tfd.read('all') ?? '');
	const rc = tfd.close();
	if (rc != 0) {
		unlink(target);
		return { error: tout != '' ? tout : 'Could not create configuration snapshot.' };
	}
	chmod(target, 0o600);
	// without an index yet, the list comes from the files: the new one is there already
	const prev = map(filter(list_snapshots(), (s) => s.id != id), (s) => ({ id: s.id, label: s.label, created: s.created }));
	const items = [ { id, label: label != '' ? label : 'Manual checkpoint', created: now }, ...prev ];
	const evicted = [];
	while (length(items) > MAX_SNAPSHOTS)
		push(evicted, pop(items));
	if (!write_index(items)) {
		unlink(target);
		return { error: 'Could not update snapshot index (flash full or read-only).' };
	}
	for (let old in evicted)
		if (old?.id && safe_id(old.id))
			unlink(snap_path(old.id));
	return { ok: true, id, snapshots: list_snapshots() };
}

function restore_snapshot(id) {
	if (!safe_id(id))
		return { error: 'Invalid snapshot ID.' };
	const file = snap_path(id);
	const st = stat(file);
	if (!st || st.type != 'file' || st.size <= 0)
		return { error: 'Snapshot file not found.' };

	// Validate archive contents and reject symlinks/hardlinks before touching live /etc/config.
	const lfd = popen(`tar -tvzf '${file}' 2>&1`, 'r');
	if (!lfd)
		return { error: 'Could not inspect snapshot archive.' };
	const listing = lfd.read('all') ?? '';
	const lrc = lfd.close();
	if (lrc != 0)
		return { error: trim(listing) || 'Snapshot archive is corrupt.' };
	let has_cfg = false;
	for (let line in split(listing, '\n')) {
		const t = trim(line);
		if (t == '')
			continue;
		const ftype = substr(t, 0, 1);
		if (ftype == 'l' || ftype == 'h')
			return { error: 'Snapshot archive contains links and was rejected.' };
		const parts = split(t, /[ \t]+/);
		const e = parts[length(parts) - 1] ?? '';
		if ((e != 'etc/config' && e != 'etc/config/' && index(e, 'etc/config/') != 0) || index(e, '..') >= 0)
			return { error: 'Snapshot archive contains unexpected paths and was rejected.' };
		if (match(e, /^etc\/config\/.+$/))
			has_cfg = true;
	}
	if (!has_cfg)
		return { error: 'Snapshot archive does not contain any /etc/config files.' };

	// Stage on the same filesystem (/etc) so the final mv swap is an atomic rename.
	const stage = '/etc/.milkflint-snap-stage';
	if (system(`rm -rf '${stage}' && mkdir -p '${stage}'`) != 0)
		return { error: 'Could not prepare snapshot staging directory.' };
	const xfd = popen(`tar -xzf '${file}' -C '${stage}' 2>&1`, 'r');
	if (!xfd) {
		system(`rm -rf '${stage}'`);
		return { error: 'Could not extract snapshot archive.' };
	}
	const xout = xfd.read('all') ?? '';
	const xrc = xfd.close();
	if (xrc != 0 || length(lsdir(`${stage}/etc/config`) ?? []) == 0) {
		system(`rm -rf '${stage}'`);
		return { error: trim(xout) || 'Failed to unpack snapshot archive.' };
	}

	// Replace /etc/config atomically on overlayfs with full rollback if swap fails.
	const swrc = system(`rm -rf /etc/config.mf_old && mv /etc/config /etc/config.mf_old && mv '${stage}/etc/config' /etc/config && rm -rf /etc/config.mf_old '${stage}'`);
	if (swrc != 0) {
		system(`[ -d /etc/config.mf_old ] && { rm -rf /etc/config; mv /etc/config.mf_old /etc/config; }; rm -rf '${stage}'`);
		return { error: 'Failed to swap restored /etc/config directory.' };
	}
	// a change that waits for its automatic undo must not come over the restored settings
	undo.clear();
	packages.begin();
	system('(sleep 2; /sbin/reboot) > /dev/null 2>&1 &');
	return { scheduled: true };
}

function delete_snapshot(id) {
	if (!safe_id(id))
		return { error: 'Invalid snapshot ID.' };
	unlink(snap_path(id));
	const next = filter(list_snapshots(), (s) => s.id != id);
	write_index(next);
	return { ok: true, snapshots: next };
}

// what's wrong with an uploaded backup, or null. Read to its end first:
// sysupgrade unpacks straight over the live settings, so a file that was cut
// off would leave half of them changed.
function backup_error(file) {
	if (system(`gzip -t '${file}' > /dev/null 2>&1`) != 0)
		return 'This file is damaged or is not a backup. Nothing was changed.';
	const fd = popen(`tar -tzf '${file}' 2>/dev/null`, 'r');
	const names = split(fd?.read('all') ?? '', '\n');
	if (fd?.close() !== 0)
		return 'This file is damaged or is not a backup. Nothing was changed.';
	if (!length(filter(names, (n) => match(n, /^(\.?\/)?etc\/config\/[^\/]+$/) != null)))
		return 'This file is not a router backup: it has no settings in it. Nothing was changed.';
	return null;
}

function restore() {
	const st = stat(BACKUP);
	if (!st || st.size <= 0)
		return { error: 'Choose a configuration backup before restoring.' };
	if (st.size > MAX_BACKUP_SIZE)
		return { error: 'The backup is larger than 32 MB. Choose a smaller configuration backup.' };
	const wrong = backup_error(BACKUP);
	if (wrong != null) {
		unlink(BACKUP);
		return { error: wrong };
	}

	// the list of an earlier backup is not that of this one
	unlink(packages.LIST);
	const fd = popen(`/sbin/sysupgrade -r ${BACKUP} 2>&1`, 'r');
	if (!fd)
		return { error: 'Could not start OpenWrt’s configuration restore command.' };
	const output = fd.read('all');
	const code = fd.close();
	if (code != 0) {
		unlink(BACKUP);
		return { error: trim(output) || 'OpenWrt could not restore this archive.' };
	}

	unlink(BACKUP);
	// a change that waits for its automatic undo must not come over the restored settings
	undo.clear();
	system('(sleep 2; /sbin/reboot) > /dev/null 2>&1 &');
	return { scheduled: true };
}

return {
	'milkflint.maintenance': {
		restore: {
			call: function() {
				return restore();
			}
		},
		factory_reset: {
			call: function() {
				system('(sleep 2; /sbin/firstboot -r -y) > /dev/null 2>&1 &');
				return { scheduled: true };
			}
		},
		snapshots: {
			call: function() {
				return { snapshots: list_snapshots() };
			}
		},
		snapshot_save: {
			args: { label: '' },
			call: function(req) {
				return save_snapshot(req.args.label);
			}
		},
		snapshot_restore: {
			args: { id: '' },
			call: function(req) {
				return restore_snapshot(req.args.id);
			}
		},
		snapshot_delete: {
			args: { id: '' },
			call: function(req) {
				return delete_snapshot(req.args.id);
			}
		}
	}
};
