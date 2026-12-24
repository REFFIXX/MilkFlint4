// USB disks, Samba shares, and MiniDLNA. Samba stays off until
// milkflint.usb.sharing is 1. MiniDLNA stays off until milkflint.usb.dlna
// is 1 and there is a folder under /mnt/. The two switches are independent.
// The NFS server is in the image too, but this page does not touch it.
'use strict';

import { cursor } from 'uci';
import { chmod, lsdir, popen, readfile, readlink, rename, stat, statvfs, writefile } from 'fs';
import { blkid_field, disk_folder, disk_key, disk_name, disk_serial, disk_ssd, ejected_mark, mount_disk } from '/usr/libexec/milkflint/usb-disk.uc';
import { folder_list } from '/usr/libexec/milkflint/usb-folders.uc';

function enabled() {
	return cursor().get('milkflint', 'usb', 'sharing') == '1';
}

// Tells one connected USB disk from the next one that gets the same name: its
// size in sectors, and its serial number if it has one. Empty if this is not a USB disk.
function disk_id(name) {
	if (!match(name, /^sd[a-z]+$/))
		return '';
	if (trim(readfile(`/sys/block/${name}/removable`) ?? '') != '1' && index(readlink(`/sys/block/${name}`) ?? '', '/usb') < 0)
		return '';
	const size = trim(readfile(`/sys/block/${name}/size`) ?? '');
	return size == '' ? '' : trim(size + ' ' + disk_serial(name));
}

// The file system of the mounted USB disk that has this folder.
function mounted_fs(path) {
	for (let line in split(readfile('/proc/mounts') ?? '', '\n')) {
		const f = split(line, ' ');
		if (index(f[0], '/dev/sd') == 0 && index(path + '/', f[1] + '/') == 0)
			return f[2];
	}
	return '';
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
		push(out, { name, id, model: disk_name(name), ssd: disk_ssd(name), port: usb_port(name), serial: disk_serial(name), label: blkid_field(name, 'LABEL'), bytes: size, parts, part: main_part(parts), blank, ejected: trim(readfile(ejected_mark(name)) ?? '') == id });
	}
	return out;
}

function shares() {
	const out = [];
	cursor().foreach('samba4', 'sambashare', function(s) {
		const users = [];
		for (let name in split(s.users ?? '', ' ')) {
			if (name != '')
				push(users, name);
		}
		push(out, {
			section: s['.name'] ?? '',
			name: s.name ?? '',
			path: s.path ?? '',
			readOnly: s.read_only != 'no',
			guest: s.guest_ok == 'yes',
			users: users,
			kind: s.timemachine == '1' ? 'timemachine' : 'share',
		});
	});
	return out;
}

// Is this folder on the disk? Also true for a disk that is not mounted now.
function on_disk(disk, path) {
	return length(filter(disk.parts, (part) => index(path + '/', part.folder + '/') == 0)) > 0;
}

function shares_on(disk) {
	return map(filter(shares(), (share) => on_disk(disk, share.path)), (share) => share.section);
}

// The disks that the router remembers and that are not connected now.
function absent() {
	const connected = {};
	for (let disk in disks()) {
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

function accounts() {
	const out = [];
	for (let line in split(readfile('/etc/samba/smbpasswd') ?? '', '\n')) {
		const name = split(line, ':')[0] ?? '';
		if (match(name, /^[a-z_][a-z0-9_-]{0,31}$/))
			push(out, { name: name });
	}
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
	const passwd_tmp = '/etc/passwd.milkflint-usb';
	const group_tmp = '/etc/group.milkflint-usb';
	if (uid < 1000)
		return false;
	if (!writefile(passwd_tmp, passwd + name + ':x:' + uid + ':' + uid + ':Share user:/mnt:/bin/false\n'))
		return false;
	if (!writefile(group_tmp, group + name + ':x:' + uid + ':\n'))
		return false;
	// writefile creates 0600 files. ubusd runs as ubus and must keep reading these.
	if (!chmod(passwd_tmp, 0o644) || !chmod(group_tmp, 0o644))
		return false;
	if (!rename(passwd_tmp, '/etc/passwd') || !rename(group_tmp, '/etc/group'))
		return false;
	return unix_user_exists(name);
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

function format_status() {
	const raw = trim(readfile('/tmp/milkflint-usb-format.status') ?? '');
	if (raw == '')
		return { state: 'idle', message: '', mount: '' };
	try {
		const obj = json(raw);
		if (type(obj) == 'object')
			return {
				state: type(obj.state) == 'string' ? obj.state : 'idle',
				message: type(obj.message) == 'string' ? obj.message : '',
				mount: type(obj.mount) == 'string' ? obj.mount : '',
			};
	} catch (e) {
	}
	return { state: 'idle', message: '', mount: '' };
}

function format_busy() {
	return format_status().state == 'running';
}

function restore_share_services() {
	if (enabled())
		service(true);
	apply_dlna();
}

// wsdd2 shows the router to Windows. It does not know the shares and has no file open on a
// disk, so it only starts and stops with sharing. Its start script sleeps 5 seconds, and
// rpcd answers nobody while it waits, so this runs in the background. Each job waits for
// the one before it, and then reads the saved switch. So the last change wins.
function follow_wsdd2() {
	system(`(
		flock 9
		if [ "$(uci -q get milkflint.usb.sharing)" = 1 ]; then
			/etc/init.d/wsdd2 enable
			/etc/init.d/wsdd2 running || /etc/init.d/wsdd2 start
		else
			/etc/init.d/wsdd2 stop
			/etc/init.d/wsdd2 disable
		fi
	) 9>/tmp/milkflint-usb-wsdd2.lock >/dev/null 2>&1 &`);
}

function service(on) {
	if (on) {
		system('/etc/init.d/samba4 enable >/dev/null 2>&1');
		system('/etc/init.d/samba4 restart >/dev/null 2>&1');
	} else {
		system('/etc/init.d/samba4 stop >/dev/null 2>&1');
		system('/etc/init.d/samba4 disable >/dev/null 2>&1');
	}
	follow_wsdd2();
}

// A disk under /mnt/, or a folder on it. /mnt/ itself is every disk, so it is refused.
function safe_path(path) {
	return type(path) == 'string' &&
		match(path, /^\/mnt\/[^\/.]/) &&
		index(path, '..') < 0 &&
		index(path, "'") < 0 &&
		index(path, '"') < 0 &&
		index(path, '\n') < 0 &&
		index(path, '\r') < 0 &&
		index(path, '\0') < 0;
}

// DLNA asks for no account. It gets only shares that Samba opens without one.
function for_guests(share) {
	return share.guest_ok == 'yes' && (share.users ?? '') == '';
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

function dlna_on() {
	return cursor().get('milkflint', 'usb', 'dlna') == '1';
}

function safe_media(path) {
	return safe_path(path);
}

function media_dirs() {
	const chosen = cursor().get('milkflint', 'usb', 'dlna_path') ?? '';
	if (safe_media(chosen))
		return [ chosen ];
	const out = [];
	const seen = {};
	cursor().foreach('samba4', 'sambashare', function(s) {
		const path = s.path ?? '';
		if (!for_guests(s) || !safe_media(path) || seen[path])
			return;
		seen[path] = true;
		push(out, path);
	});
	return out;
}

function apply_dlna() {
	const c = cursor();
	c.set('minidlna', 'config', 'minidlna');
	const dirs = media_dirs();
	if (!dlna_on() || !length(dirs)) {
		c.set('minidlna', 'config', 'enabled', '0');
		c.commit('minidlna');
		system('/etc/init.d/minidlna stop >/dev/null 2>&1');
		system('/etc/init.d/minidlna disable >/dev/null 2>&1');
		return false;
	}
	c.set('minidlna', 'config', 'enabled', '1');
	c.set('minidlna', 'config', 'user', 'root');
	c.set('minidlna', 'config', 'friendly_name', 'MilkFlint');
	c.set('minidlna', 'config', 'interface', 'br-lan');
	c.set('minidlna', 'config', 'port', '8200');
	c.set('minidlna', 'config', 'inotify', '1');
	c.set('minidlna', 'config', 'media_dir', dirs);
	c.commit('minidlna');
	system('/etc/init.d/minidlna enable >/dev/null 2>&1');
	system('/etc/init.d/minidlna restart >/dev/null 2>&1');
	return true;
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
		apply_dlna();
	}
	return { root: mount_of(part) };
}

return {
	'milkflint.usb': {
		status: {
			call: function() {
				return {
					host: cursor().get_first('system', 'system', 'hostname') ?? '',
					enabled: enabled(),
					dlna: dlna_on(),
					folders: length(media_dirs()) > 0,
					disks: map(disks(), (disk) => ({ ...disk, shares: shares_on(disk) })),
					absent: absent(),
					shares: shares(),
					accounts: accounts(),
					dlna_path: cursor().get('milkflint', 'usb', 'dlna_path') ?? '',
					format: format_status(),
				};
			}
		},
		folders: {
			args: { path: '' },
			call: function(req) {
				const path = req.args.path;
				const out = [];
				if (!safe_path(path))
					return { folders: out };
				for (let name in lsdir(path) ?? []) {
					if (name == '.' || name == '..' || index(name, '/') >= 0)
						continue;
					const st = stat(path + '/' + name);
					if (st?.type != 'directory')
						continue;
					push(out, name);
				}
				return { folders: out };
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
		set_enabled: {
			args: { enabled: false },
			call: function(req) {
				if (format_busy())
					return { enabled: enabled(), error: 'busy' };
				const c = cursor();
				c.set('milkflint', 'usb', 'usb');
				c.set('milkflint', 'usb', 'sharing', req.args.enabled ? '1' : '0');
				c.commit('milkflint');
				service(req.args.enabled);
				return { enabled: enabled() };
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
					ok = system(`umount '${point}' >/dev/null 2>&1`) == 0;
					// If the empty folder stays, Samba saves files in it, on the router itself.
					if (ok)
						system(`rmdir '${point}' >/dev/null 2>&1`);
					if (enabled())
						service(true);
				}
				apply_dlna();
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
					if (point == '')
						continue;
					// If the empty folder stays, Samba saves files in it, on the router itself.
					if (system(`umount '${point}' >/dev/null 2>&1`) == 0)
						system(`rmdir '${point}' >/dev/null 2>&1`);
					else
						ok = false;
				}
				if (ok)
					writefile(ejected_mark(dev), id);
				if (enabled())
					service(true);
				apply_dlna();
				return ok ? { ok } : { ok, error: 'in_use' };
			}
		},
		// Remove an absent disk and its shares from the settings. The files stay on the disk.
		forget: {
			args: { key: '' },
			call: function(req) {
				if (format_busy())
					return { ok: false, error: 'busy' };
				const disk = filter(absent(), (d) => d.key == req.args.key)[0];
				if (!disk)
					return { ok: false, error: 'changed' };
				const c = cursor();
				c.delete('fstab', 'mf_usb_' + disk.key);
				c.commit('fstab');
				for (let section in disk.shares)
					c.delete('samba4', section);
				c.commit('samba4');
				if (on_disk({ parts: [ disk ] }, c.get('milkflint', 'usb', 'dlna_path') ?? '')) {
					c.delete('milkflint', 'usb', 'dlna_path');
					c.commit('milkflint');
				}
				if (enabled())
					service(true);
				apply_dlna();
				return { ok: true };
			}
		},
		save_share: {
			args: { section: '', name: '', path: '', readOnly: true, guest: true, remove: false, users: '', kind: 'share' },
			call: function(req) {
				if (format_busy())
					return { ok: false, error: 'busy' };
				const name = req.args.name;
				const path = req.args.path;
				const c = cursor();
				c.load('samba4');
				if (req.args.remove) {
					if (!match(req.args.section, /^[A-Za-z0-9_]+$/))
						return { ok: false };
					if (c.get('samba4', req.args.section) != 'sambashare')
						return { ok: false };
					c.delete('samba4', req.args.section);
				} else {
					if (!match(name, /^[A-Za-z0-9._-]{1,32}$/) || !safe_path(path))
						return { ok: false };
					let section = req.args.section;
					if (match(section, /^[A-Za-z0-9_]+$/)) {
						const existing = c.get('samba4', section);
						if (existing != null && existing != 'sambashare')
							return { ok: false };
					} else {
						// OpenWrt can change an automatic name after an edit. This one stays.
						let n = 1;
						while (c.get('samba4', 'mf_' + n) != null)
							n++;
						section = 'mf_' + n;
					}
					const tm = req.args.kind == 'timemachine';
					const users = [];
					for (let user in split(req.args.users ?? '', ' ')) {
						if (match(user, /^[a-z_][a-z0-9_-]{0,31}$/) && !reserved_account(user))
							push(users, user);
					}
					if (tm && length(users) == 0)
						return { ok: false };
					if (tm && mounted_fs(path) != 'ext4')
						return { ok: false };
					c.set('samba4', section, 'sambashare');
					c.set('samba4', section, 'name', name);
					c.set('samba4', section, 'path', path);
					c.set('samba4', section, 'read_only', tm ? 'no' : (req.args.readOnly ? 'yes' : 'no'));
					c.set('samba4', section, 'guest_ok', tm ? 'no' : (req.args.guest ? 'yes' : 'no'));
					c.set('samba4', section, 'create_mask', '0664');
					c.set('samba4', section, 'dir_mask', '0775');
					// Samba checks the person, and then works on the disk as root. A new disk belongs to root.
					c.set('samba4', section, 'force_root', '1');
					if (length(users))
						c.set('samba4', section, 'users', join(' ', users));
					else
						c.delete('samba4', section, 'users');
					// write_list wins over read_only.
					if (length(users) && (tm || !req.args.readOnly))
						c.set('samba4', section, 'write_list', join(' ', users));
					else
						c.delete('samba4', section, 'write_list');
					if (tm) {
						c.set('samba4', section, 'timemachine', '1');
						c.foreach('samba4', 'samba', function(s) {
							c.set('samba4', s['.name'], 'macos', '1');
						});
					} else {
						c.delete('samba4', section, 'timemachine');
					}
				}
				c.commit('samba4');
				if (enabled())
					service(true);
				apply_dlna();
				return { ok: true, shares: shares() };
			}
		},
		set_dlna: {
			args: { enabled: false, path: '' },
			call: function(req) {
				if (format_busy())
					return { dlna: dlna_on(), ready: false, error: 'busy' };
				const c = cursor();
				c.set('milkflint', 'usb', 'usb');
				c.set('milkflint', 'usb', 'dlna', req.args.enabled ? '1' : '0');
				if (req.args.path == '')
					c.delete('milkflint', 'usb', 'dlna_path');
				else if (safe_path(req.args.path))
					c.set('milkflint', 'usb', 'dlna_path', req.args.path);
				c.commit('milkflint');
				const running = apply_dlna();
				return { dlna: dlna_on(), ready: running };
			}
		},
		format_status: {
			call: function() {
				return format_status();
			}
		},
		format: {
			args: { dev: '', fs: 'ext4', confirm: '', id: '' },
			call: function(req) {
				const dev = req.args.dev;
				const fs = req.args.fs;
				if (!usb_disk_name(dev) || req.args.confirm != dev)
					return { ok: false, error: 'confirm' };
				if (fs != 'ext4' && fs != 'exfat')
					return { ok: false, error: 'fs' };
				if (format_busy())
					return { ok: false, error: 'busy' };
				const id = disk_id(dev);
				if (id == '' || req.args.id != id)
					return { ok: false, error: 'changed' };
				const gpt = fs == 'ext4' ? '0FC63DAF-8483-4772-8E79-3D69D8477DE4' : 'EBD0A0A2-B9E5-4433-87C0-68B6B72699C7';
				const mkfs = fs == 'ext4' ? 'mkfs.ext4 -F -L DATA' : 'mkfs.exfat -L DATA';
				const sharing = enabled() ? '1' : '0';
				const dlna = dlna_on() ? '1' : '0';
				// The new file system gets a new UUID, so the old entry and the old shares cannot work.
				const disk = filter(disks(), (d) => d.name == dev)[0];
				let forget = '';
				for (let part in disk.parts)
					forget += `uci -q delete fstab.mf_usb_${disk_key(part.name)}\n`;
				for (let section in shares_on(disk))
					forget += `uci -q delete samba4.${section}\n`;
				if (on_disk(disk, cursor().get('milkflint', 'usb', 'dlna_path') ?? ''))
					forget += 'uci -q delete milkflint.usb.dlna_path\n';
				forget += 'for file in fstab samba4 milkflint; do uci -q commit $file; done\n';
				writefile('/tmp/milkflint-usb-format.status', '{"state":"running","message":"Formatting","mount":""}\n');
				const script = '/tmp/milkflint-usb-format.sh';
				writefile(script,
					'#!/bin/sh\n' +
					'status=/tmp/milkflint-usb-format.status\n' +
					'dev=' + dev + '\n' +
					'want=\'' + replace(id, "'", "'\\''") + '\'\n' +
					'finished=0\n' +
					'fail() { finished=1; printf \'{"state":"error","message":"%s","mount":""}\\n\' "$1" > "$status"; ' +
					(sharing == '1' ? '/etc/init.d/samba4 restart >/dev/null 2>&1;' : '') +
					(dlna == '1' ? '/etc/init.d/minidlna restart >/dev/null 2>&1; ' : '') +
					'exit 1; }\n' +
					'trap \'[ "$finished" = 1 ] || fail interrupted\' EXIT\n' +
					'check_id() {\n' +
					'  size=\n' +
					'  serial=\n' +
					'  [ -r /sys/block/$dev/size ] && read size < /sys/block/$dev/size\n' +
					'  [ -r /sys/block/$dev/device/../../../../serial ] && read serial < /sys/block/$dev/device/../../../../serial\n' +
					'  now=$size\n' +
					'  [ -n "$serial" ] && now="$size $serial"\n' +
					'  [ "$now" = "$want" ] || fail changed\n' +
					'}\n' +
					'check_id\n' +
					'/etc/init.d/minidlna stop >/dev/null 2>&1\n' +
					'/etc/init.d/samba4 stop >/dev/null 2>&1\n' +
					'for part in /sys/block/$dev/${dev}[0-9]*; do\n' +
					'  [ -e "$part" ] || continue\n' +
					'  name=${part##*/}\n' +
					'  umount "/dev/$name" >/dev/null 2>&1 || umount "/mnt/$name" >/dev/null 2>&1 || true\n' +
					'done\n' +
					// A disk without a partition table is mounted itself.
					'umount /dev/$dev >/dev/null 2>&1 || true\n' +
					'check_id\n' +
					forget +
					'printf "label: gpt\\n, , ' + gpt + '\\n" > /tmp/milkflint-usb-$dev.sfdisk\n' +
					'sfdisk --wipe always --wipe-partitions always /dev/$dev < /tmp/milkflint-usb-$dev.sfdisk >/dev/null 2>&1 || fail partition\n' +
					'rm -f /tmp/milkflint-usb-$dev.sfdisk\n' +
					'blockdev --rereadpt /dev/$dev >/dev/null 2>&1 || true\n' +
					'i=0; while [ ! -b /dev/${dev}1 ] && [ "$i" -lt 20 ]; do i=$((i+1)); sleep 1; done\n' +
					'[ -b /dev/${dev}1 ] || fail partition\n' +
					'check_id\n' +
					mkfs + ' /dev/${dev}1 >/dev/null 2>&1 || fail format\n' +
					// After a new partition table, OpenWrt unmounts the old partition, often late. It starts one
					// hotplug-call for each event, so wait until there is none two times in sequence.
					'i=0; n=0; while [ "$n" -lt 2 ] && [ "$i" -lt 20 ]; do pgrep hotplug-call >/dev/null && n=0 || n=$((n+1)); i=$((i+1)); sleep 1; done\n' +
					`ucode -e 'import { mount_disk } from "/usr/libexec/milkflint/usb-disk.uc"; exit(mount_disk("${dev}1") ? 0 : 1);' || fail mount\n` +
					(sharing == '1' ? '/etc/init.d/samba4 restart >/dev/null 2>&1\n' : '') +
					(dlna == '1' ? '/etc/init.d/minidlna restart >/dev/null 2>&1\n' : '') +
					'finished=1\n' +
					'trap - EXIT\n' +
					'printf \'{"state":"complete","message":"Formatted","mount":""}\\n\' > "$status"\n'
				);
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
				if (!match(name, /^[a-z_][a-z0-9_-]{0,31}$/) || reserved_account(name))
					return { ok: false };
				if (type(password) != 'string' || length(password) < 8 || index(password, '\n') >= 0)
					return { ok: false };
				if (!ensure_unix_user(name) || !smbpasswd('-a -s ' + name, password + '\n' + password + '\n'))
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
				if (!match(name, /^[a-z_][a-z0-9_-]{0,31}$/) || reserved_account(name))
					return { ok: false };
				smbpasswd('-x ' + name, '');
				return { ok: true, accounts: accounts() };
			}
		}
	}
};
