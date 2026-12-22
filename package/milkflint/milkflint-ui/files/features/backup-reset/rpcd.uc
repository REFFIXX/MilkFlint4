// rpcd plugin for the "backup-reset" feature: backup restore, factory reset,
// and lightweight on-router configuration snapshots (/etc/milkflint/snapshots,
// max 5 compressed /etc/config archives, root-only 0700/0600).
'use strict';

import { chmod, mkdir, popen, readfile, rename, stat, unlink, writefile } from 'fs';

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
		const parsed = raw ? json(raw) : [];
		return type(parsed) == 'array' ? parsed : [];
	}
	catch (e) {
		return [];
	}
}

function write_index(items) {
	ensure_snap_dir();
	const tmp = `${SNAP_INDEX}.tmp`;
	if (!writefile(tmp, sprintf('%J', items)))
		return false;
	chmod(tmp, 0o600);
	return rename(tmp, SNAP_INDEX);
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
	if (length(label) > 48)
		return { error: 'Use a label of 48 characters or fewer.' };
	const now = time();
	const id = `${now}-${rand_tag()}`;
	const target = snap_path(id);
	const rc = system(`tar -czf '${target}' -C / etc/config >/dev/null 2>&1`);
	if (rc != 0) {
		unlink(target);
		return { error: 'Could not create configuration snapshot.' };
	}
	chmod(target, 0o600);
	const items = [ { id, label: label != '' ? label : 'Manual checkpoint', created: now }, ...list_snapshots() ];
	while (length(items) > MAX_SNAPSHOTS) {
		const old = pop(items);
		if (old?.id && safe_id(old.id))
			unlink(snap_path(old.id));
	}
	write_index(items);
	return { ok: true, id, snapshots: list_snapshots() };
}

function restore_snapshot(id) {
	if (!safe_id(id))
		return { error: 'Invalid snapshot ID.' };
	const file = snap_path(id);
	const st = stat(file);
	if (!st || st.size <= 0)
		return { error: 'Snapshot file not found.' };
	const fd = popen(`tar -xzf '${file}' -C / 2>&1`, 'r');
	if (!fd)
		return { error: 'Could not extract snapshot archive.' };
	const out = fd.read('all');
	const code = fd.close();
	if (code != 0)
		return { error: trim(out) || 'Failed to restore snapshot.' };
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

function restore() {
	const st = stat(BACKUP);
	if (!st || st.size <= 0)
		return { error: 'Choose a configuration backup before restoring.' };
	if (st.size > MAX_BACKUP_SIZE)
		return { error: 'The backup is larger than 32 MB. Choose a smaller configuration backup.' };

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
