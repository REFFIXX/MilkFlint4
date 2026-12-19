// USB disks, Samba shares, and MiniDLNA. Samba and NFS stay off until
// milkflint.usb.sharing is 1. MiniDLNA stays off until milkflint.usb.dlna
// is 1 and there is a folder under /mnt/. The two switches are independent.
'use strict';

import { cursor } from 'uci';
import { lsdir, popen, readfile, readlink } from 'fs';

function sh(cmd) {
	const p = popen(cmd, 'r');
	const v = trim(p?.read('all') ?? '');
	p?.close();
	return v;
}

function enabled() {
	return cursor().get('milkflint', 'usb', 'sharing') == '1';
}

function disks() {
	const out = [];
	for (let name in lsdir('/sys/block') ?? []) {
		if (!match(name, /^sd[a-z]+$/))
			continue;
		if (trim(readfile(`/sys/block/${name}/removable`) ?? '') != '1' && index(readlink(`/sys/block/${name}`) ?? '', '/usb') < 0)
			continue;
		const size = +trim(readfile(`/sys/block/${name}/size`) ?? '0') * 512;
		const parts = [];
		for (let part in lsdir(`/sys/block/${name}`) ?? []) {
			if (!match(part, /^sd[a-z]+[0-9]+$/) || substr(part, 0, length(name)) != name)
				continue;
			const psize = +trim(readfile(`/sys/block/${name}/${part}/size`) ?? '0') * 512;
			push(parts, { name: part, bytes: psize, mount: mount_of(part) });
		}
		push(out, { name, bytes: size, parts });
	}
	return out;
}

function mount_of(dev) {
	for (let line in split(readfile('/proc/mounts') ?? '', '\n')) {
		const f = split(line, ' ');
		if (f[0] == '/dev/' + dev)
			return f[1];
	}
	return '';
}

function shares() {
	const out = [];
	cursor().foreach('samba4', 'sambashare', function(s) {
		push(out, {
			name: s.name ?? '',
			path: s.path ?? '',
			readOnly: s.read_only != 'no',
			guest: s.guest_ok == 'yes',
		});
	});
	return out;
}

function service(on) {
	if (on) {
		system('/etc/init.d/samba4 enable >/dev/null 2>&1');
		system('/etc/init.d/samba4 restart >/dev/null 2>&1');
		write_exports();
		system('/etc/init.d/nfsd enable >/dev/null 2>&1');
		system('/etc/init.d/nfsd restart >/dev/null 2>&1');
		system('/etc/init.d/wsdd2 enable >/dev/null 2>&1');
		system('/etc/init.d/wsdd2 restart >/dev/null 2>&1');
	} else {
		system('/etc/init.d/wsdd2 stop >/dev/null 2>&1');
		system('/etc/init.d/wsdd2 disable >/dev/null 2>&1');
		system('/etc/init.d/samba4 stop >/dev/null 2>&1');
		system('/etc/init.d/samba4 disable >/dev/null 2>&1');
		system('/etc/init.d/nfsd stop >/dev/null 2>&1');
		system('/etc/init.d/nfsd disable >/dev/null 2>&1');
	}
}

function write_exports() {
	let text = '# MilkFlint USB shares. Rewritten when sharing is saved.\n';
	cursor().foreach('samba4', 'sambashare', function(s) {
		const path = s.path ?? '';
		if (substr(path, 0, 5) != '/mnt/')
			return;
		const mode = s.read_only == 'no' ? 'rw' : 'ro';
		const quoted = (index(path, ' ') >= 0 || index(path, '\t') >= 0) ? `"${path}"` : path;
		text += `${quoted} *(${mode},sync,no_subtree_check,insecure)\n`;
	});
	const fd = popen('cat > /etc/exports', 'w');
	fd?.write(text);
	fd?.close();
}

function safe_dev(name) {
	return match(name, /^sd[a-z]+[0-9]*$/);
}

function dlna_on() {
	return cursor().get('milkflint', 'usb', 'dlna') == '1';
}

function safe_media(path) {
	return substr(path, 0, 5) == '/mnt/' && index(path, '..') < 0 && index(path, "'") < 0;
}

function media_dirs() {
	const out = [];
	const seen = {};
	cursor().foreach('samba4', 'sambashare', function(s) {
		const path = s.path ?? '';
		if (!safe_media(path) || seen[path])
			return;
		seen[path] = true;
		push(out, path);
	});
	if (length(out))
		return out;
	for (let line in split(readfile('/proc/mounts') ?? '', '\n')) {
		const path = split(line, ' ')[1] ?? '';
		if (!safe_media(path) || seen[path])
			continue;
		seen[path] = true;
		push(out, path);
	}
	return out;
}

function apply_dlna() {
	system('uci -q set minidlna.config=minidlna');
	const dirs = media_dirs();
	if (!dlna_on() || !length(dirs)) {
		system("uci -q set minidlna.config.enabled='0'");
		system('uci -q commit minidlna');
		system('/etc/init.d/minidlna stop >/dev/null 2>&1');
		system('/etc/init.d/minidlna disable >/dev/null 2>&1');
		return false;
	}
	system("uci -q set minidlna.config.enabled='1'");
	system("uci -q set minidlna.config.user='root'");
	system("uci -q set minidlna.config.friendly_name='MilkFlint'");
	system("uci -q set minidlna.config.interface='br-lan'");
	system("uci -q set minidlna.config.port='8200'");
	system("uci -q set minidlna.config.inotify='1'");
	system('uci -q delete minidlna.config.media_dir');
	for (let dir in dirs)
		system(`uci -q add_list minidlna.config.media_dir='${dir}'`);
	system('uci -q commit minidlna');
	system('/etc/init.d/minidlna enable >/dev/null 2>&1');
	system('/etc/init.d/minidlna restart >/dev/null 2>&1');
	return true;
}

return {
	'milkflint.usb': {
		status: {
			call: function() {
				return { enabled: enabled(), dlna: dlna_on(), folders: length(media_dirs()) > 0, disks: disks(), shares: shares() };
			}
		},
		set_enabled: {
			args: { enabled: false },
			call: function(req) {
				system('uci -q set milkflint.usb=usb');
				system(`uci -q set milkflint.usb.sharing='${req.args.enabled ? '1' : '0'}'`);
				system('uci -q commit milkflint');
				service(req.args.enabled);
				return { enabled: enabled() };
			}
		},
		mount: {
			args: { dev: '', on: true },
			call: function(req) {
				const dev = req.args.dev;
				if (!safe_dev(dev))
					return { ok: false, mount: '' };
				const point = '/mnt/' + dev;
				if (req.args.on) {
					system(`mkdir -p '${point}'`);
					system(`mount /dev/${dev} '${point}' >/dev/null 2>&1`);
				} else {
					system('/etc/init.d/minidlna stop >/dev/null 2>&1');
					system(`umount '${point}' >/dev/null 2>&1`);
				}
				apply_dlna();
				return { ok: true, mount: mount_of(dev) };
			}
		},
		save_share: {
			args: { section: '', name: '', path: '', readOnly: true, guest: true, remove: false },
			call: function(req) {
				const name = req.args.name;
				const path = req.args.path;
				if (req.args.remove) {
					if (match(req.args.section, /^[A-Za-z0-9_]+$/))
						system(`uci -q delete samba4.${req.args.section}`);
				} else {
					if (!match(name, /^[A-Za-z0-9._-]{1,32}$/) || substr(path, 0, 5) != '/mnt/' || index(path, '..') >= 0 || index(path, "'") >= 0)
						return { ok: false };
					let section = req.args.section;
					if (!match(section, /^[A-Za-z0-9_]+$/))
						section = trim(sh('uci add samba4 sambashare'));
					if (!match(section, /^[A-Za-z0-9_]+$/))
						return { ok: false };
					system(`uci -q set samba4.${section}=sambashare`);
					system(`uci -q set samba4.${section}.name='${name}'`);
					system(`uci -q set samba4.${section}.path='${path}'`);
					system(`uci -q set samba4.${section}.read_only='${req.args.readOnly ? 'yes' : 'no'}'`);
					system(`uci -q set samba4.${section}.guest_ok='${req.args.guest ? 'yes' : 'no'}'`);
					system(`uci -q set samba4.${section}.create_mask='0664'`);
					system(`uci -q set samba4.${section}.dir_mask='0775'`);
				}
				system('uci -q commit samba4');
				if (enabled())
					service(true);
				apply_dlna();
				return { ok: true, shares: shares() };
			}
		},
		set_dlna: {
			args: { enabled: false },
			call: function(req) {
				system('uci -q set milkflint.usb=usb');
				system(`uci -q set milkflint.usb.dlna='${req.args.enabled ? '1' : '0'}'`);
				system('uci -q commit milkflint');
				const running = apply_dlna();
				return { dlna: dlna_on(), ready: running };
			}
		}
	}
};
