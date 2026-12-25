// USB disks, Samba shares, and MiniDLNA. Samba runs while a share is active, and
// milkflint.usb.sharing is then 1. MiniDLNA runs while there is a media library.
// The NFS server is in the image too, but this page does not touch it.
'use strict';

import { cursor } from 'uci';
import { chmod, lsdir, popen, readfile, readlink, rename, stat, statvfs, unlink, writefile } from 'fs';
import { blkid_field, disk_folder, disk_key, disk_mark, disk_name, disk_serial, disk_ssd, ejected_mark, mount_disk, mounted_fs } from '/usr/libexec/milkflint/usb-disk.uc';
import { folder_list, share_folder } from '/usr/libexec/milkflint/usb-folders.uc';
import { apply_media, media_libraries } from '/usr/libexec/milkflint/usb-media.uc';
import { set_share, share_choices, share_uses } from '/usr/libexec/milkflint/usb-samba.uc';

function enabled() {
	return cursor().get('milkflint', 'usb', 'sharing') == '1';
}

// Tells one connected USB disk from the next one that gets the same name: its size in sectors,
// its serial number if it has one, and what is on it. Empty if this is not a USB disk.
function disk_id(name) {
	if (!match(name, /^sd[a-z]+$/))
		return '';
	if (trim(readfile(`/sys/block/${name}/removable`) ?? '') != '1' && index(readlink(`/sys/block/${name}`) ?? '', '/usb') < 0)
		return '';
	const size = trim(readfile(`/sys/block/${name}/size`) ?? '');
	return size == '' ? '' : join(' ', filter([ size, disk_serial(name), disk_mark(name) ], (word) => word != ''));
}

// Is there while the router makes a new file system on this disk, and stays if that failed. The size
// and the serial number stay the same when somebody unplugs the disk and connects it again.
function broken_mark(name) {
	const disk = trim(readfile(`/sys/block/${name}/size`) ?? '') + ' ' + disk_serial(name);
	return '/tmp/milkflint-usb-broken-' + replace(disk, /[^A-Za-z0-9]/g, '-');
}

function mount_of(dev) {
	for (let line in split(readfile('/proc/mounts') ?? '', '\n')) {
		const f = split(line, ' ');
		if (f[0] == '/dev/' + dev)
			return f[1];
	}
	return '';
}

// The router has one USB controller for each port. 0 if the port is not known.
function usb_port(name) {
	const path = readlink(`/sys/block/${name}`) ?? '';
	return index(path, '/11190000.usb/') >= 0 ? 1 : index(path, '/11200000.usb/') >= 0 ? 2 : 0;
}

// A part of a disk: a partition, or the disk itself if it has no partition table.
function part_of(dev, bytes) {
	const fstype = blkid_field(dev, 'TYPE');
	const mount = mount_of(dev);
	const space = mount == '' ? null : statvfs(mount);
	return {
		name: dev,
		bytes,
		mount,
		folder: mount || disk_folder(dev),
		// All are 0 if the disk is not mounted.
		used: space ? space.totalsize - space.freesize : 0,
		total: space?.totalsize ?? 0,
		// Less than total - used: ext4 keeps some blocks for root.
		free: space ? space.bavail * space.frsize : 0,
		uuid: blkid_field(dev, 'UUID'),
		// Only ext4 counts its errors. For the other kinds the router does not know.
		healthy: trim(readfile(`/sys/fs/ext4/${dev}/errors_count`) ?? '') == '0',
		fstype,
		label: blkid_field(dev, 'LABEL'),
		ready: fstype == '' ? 'unreadable' : 'ready',
	};
}

// The page shows one part of each disk: the largest that the kernel of the router can open.
function main_part(parts) {
	let best = null;
	for (let part in parts) {
		if (part.fstype in [ 'ext4', 'exfat', 'ntfs', 'vfat' ] && (!best || part.bytes > best.bytes))
			best = part;
	}
	return best?.name ?? '';
}

function disks() {
	const out = [];
	for (let name in lsdir('/sys/block') ?? []) {
		const id = disk_id(name);
		if (id == '')
			continue;
		const size = +trim(readfile(`/sys/block/${name}/size`) ?? '0') * 512;
		const parts = [];
		for (let part in lsdir(`/sys/block/${name}`) ?? []) {
			if (!match(part, /^sd[a-z]+[0-9]+$/) || substr(part, 0, length(name)) != name)
				continue;
			push(parts, part_of(part, +trim(readfile(`/sys/block/${name}/${part}/size`) ?? '0') * 512));
		}
		// A file system can be on the disk itself, with no partition table.
		if (length(parts) == 0 && blkid_field(name, 'TYPE') != '')
			push(parts, part_of(name, size));
		const blank = length(parts) == 0;
		const part = main_part(parts);
		// The last format of this disk did not finish.
		const broken = part == '' && stat(broken_mark(name)) != null;
		push(out, { name, id, model: disk_name(name), ssd: disk_ssd(name), port: usb_port(name), serial: disk_serial(name), label: blkid_field(name, 'LABEL'), bytes: size, parts, part, blank, broken, ejected: trim(readfile(ejected_mark(name)) ?? '') == id });
	}
	return out;
}

function accounts() {
	const out = [];
	for (let line in split(readfile('/etc/samba/smbpasswd') ?? '', '\n')) {
		const name = split(line, ':')[0] ?? '';
		if (match(name, /^[a-z_][a-z0-9_-]{0,31}$/))
			push(out, { name: name });
	}
	return out;
}

// All shares, also the paused ones.
function each_share(fn) {
	cursor().foreach('samba4', null, function(s) {
		if (s['.type'] == 'sambashare' || s['.type'] == 'mf_paused')
			fn(s);
	});
}

function shares() {
	const out = [];
	const all_accounts = map(accounts(), (account) => account.name);
	each_share(function(s) {
		const path = s.path ?? '';
		push(out, {
			section: s['.name'] ?? '',
			name: s.name ?? '',
			path,
			...share_choices(s, all_accounts),
			// The disk is there, but the folder is not.
			missing: mounted_fs(path) != '' && stat(path)?.type != 'directory',
		});
	});
	return out;
}

// The shares of Samba and the media libraries.
function all_shares() {
	const media = map(media_libraries(), (m) => ({
		...m,
		type: 'media',
		access: 'guests',
		people: [],
		guestWrite: false,
		show: false,
		missing: mounted_fs(m.path) != '' && stat(m.path)?.type != 'directory',
	}));
	return [ ...shares(), ...media ];
}

function is_media(section) {
	return match(section, /^mf_media_[0-9]+$/) && cursor().get('milkflint', section) == 'usb_media';
}

// The settings file that has this share.
function file_of(section) {
	return is_media(section) ? 'milkflint' : 'samba4';
}

// Is this the section of a share, active or paused?
function is_share(section) {
	return match(section, /^[A-Za-z0-9_]+$/) && cursor().get('samba4', section) in [ 'sambashare', 'mf_paused' ];
}

// Is this folder on the disk? Also true for a disk that is not mounted now.
function on_disk(disk, path) {
	return length(filter(disk.parts, (part) => index(path + '/', part.folder + '/') == 0)) > 0;
}

function shares_on(disk) {
	return map(filter(all_shares(), (share) => on_disk(disk, share.path)), (share) => share.section);
}

// The disks that the router remembers and that are not connected now.
function absent(found) {
	const connected = {};
	for (let disk in found) {
		for (let part in disk.parts)
			connected['mf_usb_' + disk_key(part.name)] = true;
	}
	const out = [];
	cursor().foreach('fstab', 'mount', function(s) {
		if (index(s['.name'], 'mf_usb_') != 0 || connected[s['.name']])
			return;
		const folder = s.target ?? '';
		push(out, {
			key: substr(s['.name'], length('mf_usb_')),
			model: s.disk_name ?? '',
			bytes: +(s.disk_size ?? '0'),
			serial: s.disk_serial ?? '',
			ssd: s.disk_ssd != '0',
			folder,
			shares: shares_on({ parts: [ { folder } ] }),
		});
	});
	return out;
}

function reserved_account(name) {
	return name == 'root' || name == 'daemon' || name == 'admin' || name == 'nobody' ||
		name == 'ftp' || name == 'network' || name == 'dnsmasq' || name == 'ntp' || name == 'ubus';
}

function unix_user_exists(name) {
	for (let line in split(readfile('/etc/passwd') ?? '', '\n')) {
		if (split(line, ':')[0] == name)
			return true;
	}
	return false;
}

function uid_taken(want) {
	for (let line in split(readfile('/etc/passwd') ?? '', '\n')) {
		if (+(split(line, ':')[2] ?? '0') == want)
			return true;
	}
	return false;
}

function next_uid() {
	for (let uid = 1000; uid < 65534; uid++) {
		if (!uid_taken(uid))
			return uid;
	}
	return 0;
}

// The part of a line in /etc/passwd after the name, for a user that this page makes.
function user_line(uid) {
	return ':x:' + uid + ':' + uid + ':Share user:/mnt:/bin/false\n';
}

// Replace /etc/passwd and /etc/group.
function write_users(passwd, group) {
	const passwd_tmp = '/etc/passwd.milkflint-usb';
	const group_tmp = '/etc/group.milkflint-usb';
	if (!writefile(passwd_tmp, passwd) || !writefile(group_tmp, group))
		return false;
	// writefile creates 0600 files. ubusd runs as ubus and must keep reading these.
	if (!chmod(passwd_tmp, 0o644) || !chmod(group_tmp, 0o644))
		return false;
	system([ 'fsync', passwd_tmp, group_tmp ]);
	return rename(passwd_tmp, '/etc/passwd') && rename(group_tmp, '/etc/group');
}

function ensure_unix_user(name) {
	if (unix_user_exists(name))
		return true;
	const uid = next_uid();
	let passwd = readfile('/etc/passwd');
	let group = readfile('/etc/group');
	if (passwd == null || group == null)
		return false;
	if (passwd != '' && substr(passwd, length(passwd) - 1, 1) != '\n')
		passwd += '\n';
	if (group != '' && substr(group, length(group) - 1, 1) != '\n')
		group += '\n';
	if (uid < 1000)
		return false;
	return write_users(passwd + name + user_line(uid), group + name + ':x:' + uid + ':\n') && unix_user_exists(name);
}

// The id of a user that ensure_unix_user made, or '' for each other user.
function share_uid(name) {
	const line = filter(split(readfile('/etc/passwd') ?? '', '\n'), (l) => split(l, ':')[0] == name)[0];
	const uid = split(line ?? '', ':')[2] ?? '';
	return line + '\n' == name + user_line(uid) ? uid : '';
}

// Remove a user that ensure_unix_user made, and no other user.
function remove_unix_user(name) {
	const uid = share_uid(name);
	if (uid == '')
		return;
	const without = (file, gone) => join('\n', filter(split(readfile(file) ?? '', '\n'), (l) => l != gone));
	write_users(without('/etc/passwd', trim(name + user_line(uid))), without('/etc/group', name + ':x:' + uid + ':'));
}

// Samba makes its settings file when it starts. An account can be made before
// that, so smbpasswd gets a settings file with the one line that it needs.
function smbpasswd(args, input) {
	const conf = '/tmp/milkflint-smbpasswd.conf';
	writefile(conf, '[global]\npassdb backend = smbpasswd\n');
	const p = popen(`smbpasswd -c ${conf} ${args} >/dev/null 2>&1`, 'w');
	if (!p)
		return false;
	p.write(input);
	return p.close() == 0;
}

function account_name(name) {
	return type(name) == 'string' && match(name, /^[a-z_][a-z0-9_-]{0,31}$/) && !reserved_account(name);
}

function account_password(password) {
	return type(password) == 'string' && length(password) >= 8 && index(password, '\n') < 0;
}

function make_account(name, password) {
	return ensure_unix_user(name) && smbpasswd('-a -s ' + name, password + '\n' + password + '\n');
}

function remove_account(name) {
	smbpasswd('-x ' + name, '');
	remove_unix_user(name);
}

function account_used(name) {
	let used = false;
	each_share((s) => {
		if (share_uses(s, name))
			used = true;
	});
	return used;
}

const FORMAT_STATUS = '/tmp/milkflint-usb-format.status';

// Seconds since the router started. The time of day can change during a format.
function uptime() {
	return int(split(readfile('/proc/uptime') ?? '0', '.')[0]);
}

// What a format that stopped at this step means for the files on the disk.
const FORMAT_ERRORS = { check: 'check', stop: 'check', unmount: 'check', part: 'pulled', format: 'pulled', mount: 'mount' };

// The last format: its disk, its steps, and the step where it is now. error is check if nothing
// was erased, busy if something still used the disk, pulled if the files are gone, and mount if
// only the last step failed.
function format_status() {
	const none = { state: 'idle', dev: '', steps: [], at: 0, seconds: 0, error: '' };
	let job;
	try {
		job = json(readfile(FORMAT_STATUS) ?? '');
	} catch (e) {
		return none;
	}
	// The script did not get the chance to say that it stopped.
	const gone = job.state == 'running' && job.pid && !stat('/proc/' + job.pid);
	const state = gone ? 'error' : job.state;
	const seconds = job.start == null ? 0 : uptime() - job.start;
	const error = state != 'error' ? '' : job.error == 'busy' ? 'busy' : FORMAT_ERRORS[job.steps[job.at]] ?? 'check';
	return { ...none, dev: job.dev ?? '', steps: job.steps, at: job.at, disk: job.disk, state, seconds, error };
}

function format_busy() {
	return format_status().state == 'running';
}

// wsdd2 shows the router to Windows. It does not know the shares and has no file open on a
// disk, so it only starts and stops with sharing. Its start script sleeps 5 seconds, and
// rpcd answers nobody while it waits, so this runs in the background. Each job waits for
// the one before it, and then reads the saved switch. So the last change wins.
const FOLLOW_WSDD2 = `(
		flock 9
		if [ "$(uci -q get milkflint.usb.sharing)" = 1 ]; then
			/etc/init.d/wsdd2 enable
			/etc/init.d/wsdd2 running || /etc/init.d/wsdd2 start
		else
			/etc/init.d/wsdd2 stop
			/etc/init.d/wsdd2 disable
		fi
	) 9>/tmp/milkflint-usb-wsdd2.lock >/dev/null 2>&1 &`;

function service(on) {
	if (on) {
		system('/etc/init.d/samba4 enable >/dev/null 2>&1');
		system('/etc/init.d/samba4 restart >/dev/null 2>&1');
	} else {
		system('/etc/init.d/samba4 stop >/dev/null 2>&1');
		system('/etc/init.d/samba4 disable >/dev/null 2>&1');
	}
	system(FOLLOW_WSDD2);
}

function safe_dev(name) {
	return match(name, /^sd[a-z]+[0-9]*$/);
}

function usb_disk_name(name) {
	return match(name, /^sd[a-z]+$/);
}

function stop_share_daemons() {
	system('/etc/init.d/minidlna stop >/dev/null 2>&1');
	system('/etc/init.d/samba4 stop >/dev/null 2>&1');
}

// Unmount a folder and remove it. procd does not wait until Samba has closed its files, so
// this tries for 3 seconds. If the empty folder stays, Samba saves files in it, on the router itself.
function unmount(point) {
	return point != '' && system(`for i in 1 2 3 4; do umount '${point}' && { rmdir '${point}'; exit 0; }; [ $i = 4 ] || sleep 1; done >/dev/null 2>&1; exit 1`) == 0;
}

function unmount_disk(name) {
	for (let part in lsdir('/sys/block/' + name) ?? []) {
		if (!match(part, /^sd[a-z]+[0-9]+$/) || substr(part, 0, length(name)) != name)
			continue;
		const point = mount_of(part);
		if (point != '')
			system(`umount '${point}' >/dev/null 2>&1`);
	}
}

function wait_part(disk, part) {
	for (let i = 0; i < 20; i++) {
		if (readfile('/sys/block/' + disk + '/' + part + '/size') != null)
			return true;
		system('sleep 1');
	}
	return false;
}

// The folder where the page's part of a disk is mounted. This mounts it if necessary.
// The id must be the one that the page showed.
function mounted_disk(dev, id) {
	if (id == '' || disk_id(dev) != id)
		return { error: 'changed' };
	const part = filter(disks(), (d) => d.name == dev)[0].part;
	if (part == '')
		return { error: 'mount' };
	if (mount_of(part) == '') {
		if (!mount_disk(part))
			return { error: 'mount' };
		apply_media();
	}
	return { root: mount_of(part) };
}

// After a change of a share: sharing is on while a share is active, and the servers follow it.
function follow_shares() {
	const active = length(filter(shares(), (share) => !share.paused)) > 0;
	const c = cursor();
	c.set('milkflint', 'usb', 'usb');
	c.set('milkflint', 'usb', 'sharing', active ? '1' : '0');
	c.commit('milkflint');
	service(active);
}

// OpenWrt can change an automatic name after an edit. This one stays.
function new_section(c, file, prefix) {
	let n = 1;
	while (c.get(file, prefix + n) != null)
		n++;
	return prefix + n;
}

// Make a media library. Samba does not know it.
function save_media(a) {
	const found = mounted_disk(a.dev, a.id);
	if (found.error)
		return { ok: false, error: found.error };
	const path = share_folder(found.root, a.path, a.make);
	if (path == '')
		return { ok: false, error: 'path' };
	const c = cursor();
	c.load('milkflint');
	const section = new_section(c, 'milkflint', 'mf_media_');
	c.set('milkflint', section, 'usb_media');
	c.set('milkflint', section, 'path', path);
	c.commit('milkflint');
	apply_media();
	return { ok: true, section };
}

// Why the router refuses these choices for a share, or ''. This changes nothing.
function share_error(a) {
	const old = a.section == '' ? null : filter(shares(), (share) => share.section == a.section)[0];
	if (a.section != '' && !old)
		return 'changed';
	const same_name = (share) => share.section != a.section && lc(share.name) == lc(a.name);
	if (!match(a.name, /^[A-Za-z0-9._-]{1,32}$/) || lc(a.name) in [ 'global', 'homes', 'printers' ] || length(filter(shares(), same_name)))
		return 'name';
	if (!(a.type in [ 'shared', 'tm' ]) || !(a.access in [ 'accounts', 'both', 'guests' ]))
		return 'people';
	const known = map(accounts(), (account) => account.name);
	const seen = {};
	for (let p in a.people) {
		if (type(p) != 'object' || seen[p.name])
			return 'people';
		seen[p.name] = true;
		if (!account_name(p.name))
			return 'account';
		// An empty password keeps the present one. A new account must not take over a user of the router.
		if (p.password ? !account_password(p.password) : !(p.name in known))
			return 'account';
		if (!(p.name in known) && unix_user_exists(p.name) && share_uid(p.name) == '')
			return 'account';
	}
	return length(a.people) || a.access == 'guests' ? '' : 'people';
}

return {
	'milkflint.usb': {
		status: {
			call: function() {
				// Finding the disks takes the most time here, so it is done once.
				const found = disks();
				return {
					host: cursor().get_first('system', 'system', 'hostname') ?? '',
					disks: map(found, (disk) => ({ ...disk, shares: shares_on(disk) })),
					absent: absent(found),
					shares: all_shares(),
					accounts: accounts(),
					format: format_status(),
				};
			}
		},
		// The folders of a disk that can be shared. This mounts the disk if necessary.
		folder_list: {
			args: { dev: '', id: '', path: '' },
			call: function(req) {
				if (format_busy())
					return { ok: false, error: 'busy' };
				const found = mounted_disk(req.args.dev, req.args.id);
				if (found.error)
					return { ok: false, error: found.error };
				const list = folder_list(found.root, req.args.path);
				return list ? { ok: true, ...list } : { ok: false, error: 'path' };
			}
		},
		mount: {
			args: { dev: '', on: true },
			call: function(req) {
				const dev = req.args.dev;
				if (format_busy())
					return { ok: false, mount: '', error: 'busy' };
				if (!safe_dev(dev))
					return { ok: false, mount: '' };
				const point = mount_of(dev);
				let ok = false;
				if (req.args.on) {
					ok = mount_disk(dev);
				} else {
					system('/etc/init.d/minidlna stop >/dev/null 2>&1');
					system('/etc/init.d/samba4 stop >/dev/null 2>&1');
					ok = unmount(point);
					if (enabled())
						service(true);
				}
				apply_media();
				return { ok, mount: mount_of(dev) };
			}
		},
		// Unmount all of a disk, so that a person can unplug it. The entries in fstab stay.
		eject: {
			args: { dev: '', id: '' },
			call: function(req) {
				if (format_busy())
					return { ok: false, error: 'busy' };
				const dev = req.args.dev;
				const id = disk_id(dev);
				if (id == '' || req.args.id != id)
					return { ok: false, error: 'changed' };
				const disk = filter(disks(), (d) => d.name == dev)[0];
				stop_share_daemons();
				let ok = true;
				for (let part in disk.parts) {
					const point = mount_of(part.name);
					if (point != '' && !unmount(point))
						ok = false;
				}
				if (ok)
					writefile(ejected_mark(dev), id);
				if (enabled())
					service(true);
				apply_media();
				return ok ? { ok } : { ok, error: 'in_use' };
			}
		},
		// Remove an absent disk and its shares from the settings. The files stay on the disk.
		forget: {
			args: { key: '' },
			call: function(req) {
				if (format_busy())
					return { ok: false, error: 'busy' };
				const disk = filter(absent(disks()), (d) => d.key == req.args.key)[0];
				if (!disk)
					return { ok: false, error: 'changed' };
				const c = cursor();
				c.delete('fstab', 'mf_usb_' + disk.key);
				c.commit('fstab');
				for (let section in disk.shares)
					c.delete(file_of(section), section);
				c.commit('samba4');
				c.commit('milkflint');
				follow_shares();
				apply_media();
				return { ok: true };
			}
		},
		// Make a share, or change one. An empty section is a new share. With a section, an empty
		// dev keeps the folder.
		share_save: {
			args: { section: '', dev: '', id: '', path: '', make: false, type: 'shared', name: '', access: '', people: [], guestWrite: false, show: true },
			call: function(req) {
				if (format_busy())
					return { ok: false, error: 'busy' };
				const a = { path: '', make: false, dev: '', id: '', guestWrite: false, ...req.args };
				if (a.type == 'media')
					return save_media(a);
				a.section ??= '';
				a.show ??= true;
				// Guests need no account, and backups are never for guests.
				a.people = a.access == 'guests' && a.type != 'tm' ? [] : a.people ?? [];
				a.access = a.type == 'tm' ? 'accounts' : a.access;
				const error = share_error(a);
				if (error)
					return { ok: false, error };
				const old = filter(shares(), (share) => share.section == a.section)[0];
				const keep = old && a.dev == '';
				const found = keep ? { root: old.path } : mounted_disk(a.dev, a.id);
				if (found.error)
					return { ok: false, error: found.error };
				// The disk of a present backup share can be absent.
				if (a.type == 'tm' && mounted_fs(found.root) != 'ext4' && !(keep && old.type == 'tm'))
					return { ok: false, error: 'format' };
				const path = keep ? old.path : share_folder(found.root, a.path, a.make);
				if (path == '')
					return { ok: false, error: 'path' };
				for (let p in a.people) {
					if (p.password && !make_account(p.name, p.password))
						return { ok: false, error: 'account' };
				}
				const c = cursor();
				c.load('samba4');
				const section = old ? a.section : new_section(c, 'samba4', 'mf_');
				if (!old)
					c.set('samba4', section, 'sambashare');
				set_share(c, section, { ...a, path });
				c.commit('samba4');
				follow_shares();
				return { ok: true, section };
			}
		},
		// A paused share keeps its settings, and nobody can open it.
		share_pause: {
			args: { section: '', paused: true },
			call: function(req) {
				if (format_busy())
					return { ok: false, error: 'busy' };
				const section = req.args.section;
				if (is_media(section)) {
					const c = cursor();
					if (req.args.paused)
						c.set('milkflint', section, 'paused_at', '' + time());
					else
						c.delete('milkflint', section, 'paused_at');
					c.commit('milkflint');
					apply_media();
					return { ok: true };
				}
				if (!is_share(section))
					return { ok: false };
				const c = cursor();
				c.load('samba4');
				c.set('samba4', section, req.args.paused ? 'mf_paused' : 'sambashare');
				if (req.args.paused)
					c.set('samba4', section, 'mf_paused_at', '' + time());
				else
					c.delete('samba4', section, 'mf_paused_at');
				c.commit('samba4');
				follow_shares();
				return { ok: true };
			}
		},
		// Delete a share, and those of the accounts that no other share uses. The files stay.
		share_delete: {
			args: { section: '', accounts: [] },
			call: function(req) {
				if (format_busy())
					return { ok: false, error: 'busy' };
				if (is_media(req.args.section)) {
					const c = cursor();
					c.delete('milkflint', req.args.section);
					c.commit('milkflint');
					apply_media();
					return { ok: true };
				}
				if (!is_share(req.args.section))
					return { ok: false };
				const c = cursor();
				c.load('samba4');
				c.delete('samba4', req.args.section);
				c.commit('samba4');
				for (let name in req.args.accounts ?? []) {
					if (account_name(name) && !account_used(name))
						remove_account(name);
				}
				follow_shares();
				return { ok: true };
			}
		},
		format_status: {
			call: function() {
				return format_status();
			}
		},
		// Forget how the last format ended.
		format_close: {
			call: function() {
				if (format_busy())
					return { ok: false, error: 'busy' };
				unlink(FORMAT_STATUS);
				return { ok: true };
			}
		},
		// Erase a disk. confirm is the word erase, or empty for a disk with nothing on it.
		format: {
			args: { dev: '', id: '', fs: 'ext4', label: '', confirm: '' },
			call: function(req) {
				const dev = req.args.dev;
				const fs = req.args.fs;
				const label = req.args.label ?? '';
				if (fs != 'ext4' && fs != 'exfat')
					return { ok: false, error: 'fs' };
				if (!match(label, /^[A-Za-z0-9-]{1,11}$/))
					return { ok: false, error: 'label' };
				if (format_busy())
					return { ok: false, error: 'busy' };
				const id = disk_id(dev);
				if (id == '' || req.args.id != id)
					return { ok: false, error: 'changed' };
				const disk = filter(disks(), (d) => d.name == dev)[0];
				if (req.args.confirm != 'erase' && !(disk.blank && !req.args.confirm))
					return { ok: false, error: 'confirm' };
				const gpt = fs == 'ext4' ? '0FC63DAF-8483-4772-8E79-3D69D8477DE4' : 'EBD0A0A2-B9E5-4433-87C0-68B6B72699C7';
				const mkfs = fs == 'ext4' ? 'mkfs.ext4 -F -L ' + label : 'mkfs.exfat -L ' + label;
				const sharing = enabled() ? '1' : '0';
				const media = `ucode -e 'import { apply_media } from "/usr/libexec/milkflint/usb-media.uc"; apply_media();'`;
				// The new file system gets a new UUID, so the old entry and the old shares cannot work.
				let unplan = '';
				for (let part in disk.parts)
					unplan += `uci -q delete fstab.mf_usb_${disk_key(part.name)}\n`;
				unplan += 'uci -q commit fstab\n';
				let forget = '';
				const its_shares = shares_on(disk);
				for (let section in its_shares)
					forget += `uci -q delete ${file_of(section)}.${section}\n`;
				forget += 'for file in samba4 milkflint; do uci -q commit $file; done\n';
				// Only the steps that this disk needs.
				const mounted = length(filter(disk.parts, (part) => part.mount != '')) > 0;
				const steps = [ 'check', ...(length(its_shares) ? [ 'stop' ] : []), ...(mounted ? [ 'unmount' ] : []), 'part', 'format', 'mount' ];
				// The page must also know the disk when somebody unplugs it.
				const shown = { model: disk.model, bytes: disk.bytes, serial: substr(disk.serial, -4), ssd: disk.ssd };
				const job = { dev, steps, start: uptime(), disk: shown };
				writefile(FORMAT_STATUS, sprintf('%J\n', { ...job, state: 'running', at: 0 }));
				const script = '/tmp/milkflint-usb-format.sh';
				const quote = (word) => "'" + replace(word, /'/g, "'\\''") + "'";
				const written = writefile(script,
					'#!/bin/sh\n' +
					'status=' + FORMAT_STATUS + '\n' +
					'job=' + quote(replace(sprintf('%J', job), /\}$/, '')) + '\n' +
					'steps="' + join(' ', steps) + '"\n' +
					'broken=' + quote(broken_mark(dev)) + '\n' +
					'at=0\n' +
					// Replace the file in one step, so that the page never reads a part of it.
					'save() { printf \'%s,"state":"%s","at":%d,"error":"%s","pid":%d}\\n\' "$job" "$1" "$at" "$2" $$ > "$status.new" && mv "$status.new" "$status"; }\n' +
					'step() {\n' +
					'  n=0\n' +
					'  for s in $steps; do [ "$s" = "$1" ] && at=$n; n=$((n+1)); done\n' +
					'  save running\n' +
					'}\n' +
					// After the shares of this disk are gone: sharing stays on only while a share is active.
					'follow() {\n' +
					(sharing == '1' ?
						'  if uci -q show samba4 | grep -q "=sambashare$"; then\n' +
						'    /etc/init.d/samba4 restart >/dev/null 2>&1\n' +
						'  else\n' +
						'    uci set milkflint.usb.sharing=0; uci commit milkflint\n' +
						'    /etc/init.d/samba4 stop >/dev/null 2>&1; /etc/init.d/samba4 disable >/dev/null 2>&1\n' +
						FOLLOW_WSDD2 + '\n' +
						'  fi\n' : '') +
					'  ' + media + '\n' +
					'}\n' +
					'save running\n' +
					'dev=' + dev + '\n' +
					'want=' + quote(trim(trim(readfile(`/sys/block/${dev}/size`) ?? '') + ' ' + disk_serial(dev))) + '\n' +
					'want_mark=' + quote(disk_mark(dev)) + '\n' +
					'finished=0\n' +
					'fail() { finished=1; follow; save error "$1"; exit 1; }\n' +
					'trap \'[ "$finished" = 1 ] || fail interrupted\' EXIT\n' +
					'trap \'exit 1\' TERM INT HUP\n' +
					'check_id() {\n' +
					'  size=\n' +
					'  serial=\n' +
					'  [ -r /sys/block/$dev/size ] && read size < /sys/block/$dev/size\n' +
					'  [ -r /sys/block/$dev/device/../../../../serial ] && read serial < /sys/block/$dev/device/../../../../serial\n' +
					'  now=$size\n' +
					'  [ -n "$serial" ] && now="$size $serial"\n' +
					'  [ "$now" = "$want" ] || fail changed\n' +
					'}\n' +
					// Only before the erase: a new partition table is a new mark.
					'check_mark() {\n' +
					'  mark=$(blkid -p -o value -s PTUUID -s UUID /dev/$dev 2>/dev/null | tr -s "\\n" " " | sed "s/ *$//")\n' +
					'  [ "$mark" = "$want_mark" ] || fail changed\n' +
					'}\n' +
					'check_id\n' +
					'check_mark\n' +
					'step stop\n' +
					'/etc/init.d/minidlna stop >/dev/null 2>&1\n' +
					'/etc/init.d/samba4 stop >/dev/null 2>&1\n' +
					'step unmount\n' +
					// The partitions, or the disk itself if it has no partition table. procd does not wait
					// until Samba has closed its files, so try for 10 seconds.
					'mounts() { sed -n "s|^/dev/$dev[0-9]* \\([^ ]*\\) .*|\\1|p" /proc/mounts; }\n' +
					'i=0; while [ -n "$(mounts)" ] && [ "$i" -lt 10 ]; do\n' +
					'  [ "$i" = 0 ] || sleep 1\n' +
					'  i=$((i+1))\n' +
					'  for point in $(mounts); do umount "$point" >/dev/null 2>&1 && rmdir "$point" >/dev/null 2>&1; done\n' +
					'done\n' +
					'[ -z "$(mounts)" ] || fail busy\n' +
					'check_id\n' +
					'check_mark\n' +
					'step part\n' +
					': > "$broken"\n' +
					// sfdisk wipes only what it sees, and the memory of the router can still have the old start of the disk.
					'blockdev --flushbufs /dev/$dev >/dev/null 2>&1\n' +
					'printf "label: gpt\\n, , ' + gpt + '\\n" > /tmp/milkflint-usb-$dev.sfdisk\n' +
					'sfdisk --wipe always --wipe-partitions always /dev/$dev < /tmp/milkflint-usb-$dev.sfdisk >/dev/null 2>&1 || fail partition\n' +
					// The old files are gone only now. A format that stops earlier keeps the shares and remembers
					// the disk, or the page could not show the shares of a disk that somebody pulled out.
					unplan +
					forget +
					'rm -f /tmp/milkflint-usb-$dev.sfdisk\n' +
					'blockdev --rereadpt /dev/$dev >/dev/null 2>&1 || true\n' +
					'i=0; while [ ! -b /dev/${dev}1 ] && [ "$i" -lt 20 ]; do i=$((i+1)); sleep 1; done\n' +
					'[ -b /dev/${dev}1 ] || fail partition\n' +
					'check_id\n' +
					'step format\n' +
					mkfs + ' /dev/${dev}1 >/dev/null 2>&1 || fail format\n' +
					'rm -f "$broken"\n' +
					'step mount\n' +
					// After a new partition table, OpenWrt unmounts the old partition, often late. It starts one
					// hotplug-call for each event, so wait until there is none two times in sequence.
					'i=0; n=0; while [ "$n" -lt 2 ] && [ "$i" -lt 20 ]; do pgrep hotplug-call >/dev/null && n=0 || n=$((n+1)); i=$((i+1)); sleep 1; done\n' +
					`ucode -e 'import { mount_disk } from "/usr/libexec/milkflint/usb-disk.uc"; exit(mount_disk("${dev}1") ? 0 : 1);' || fail mount\n` +
					'follow\n' +
					'finished=1\n' +
					'trap - EXIT\n' +
					'at=' + length(steps) + '\n' +
					'save complete\n'
				);
				if (!written) {
					unlink(FORMAT_STATUS);
					return { ok: false, error: 'start' };
				}
				system('chmod 700 /tmp/milkflint-usb-format.sh; /tmp/milkflint-usb-format.sh >/tmp/milkflint-usb-format.out 2>&1 &');
				return { ok: true, started: true };
			}
		},
		save_account: {
			args: { name: '', password: '' },
			call: function(req) {
				if (format_busy())
					return { ok: false, error: 'busy' };
				const name = req.args.name;
				const password = req.args.password;
				if (!account_name(name) || !account_password(password) || !make_account(name, password))
					return { ok: false };
				return { ok: true, accounts: accounts() };
			}
		},
		delete_account: {
			args: { name: '' },
			call: function(req) {
				if (format_busy())
					return { ok: false, error: 'busy' };
				const name = req.args.name;
				if (!account_name(name))
					return { ok: false };
				if (account_used(name))
					return { ok: false, error: 'in_use' };
				remove_account(name);
				return { ok: true, accounts: accounts() };
			}
		}
	}
};
