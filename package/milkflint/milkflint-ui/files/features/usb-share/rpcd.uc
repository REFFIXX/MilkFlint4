// USB disks and Samba shares. Off until milkflint.usb.sharing is 1.
// NFS follows the same switch: the package is installed, exports match
// the Samba paths, and the daemon stays disabled while sharing is off.
'use strict';

import { cursor } from 'uci';
import { lsdir, popen, readfile } from 'fs';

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
		if (trim(readfile(`/sys/block/${name}/removable`) ?? '') != '1')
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
		text += `${path} *(${mode},sync,no_subtree_check,insecure)\n`;
	});
	const fd = popen('cat > /etc/exports', 'w');
	fd?.write(text);
	fd?.close();
}

function safe_dev(name) {
	return match(name, /^sd[a-z]+[0-9]*$/);
}

return {
	'milkflint.usb': {
		status: {
			call: function() {
				return { enabled: enabled(), disks: disks(), shares: shares() };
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
					return { ok: false };
				const point = '/mnt/' + dev;
				if (req.args.on) {
					system(`mkdir -p '${point}'`);
					system(`mount /dev/${dev} '${point}' >/dev/null 2>&1`);
				} else {
					system(`umount '${point}' >/dev/null 2>&1`);
				}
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
				return { ok: true, shares: shares() };
			}
		}
	}
};
