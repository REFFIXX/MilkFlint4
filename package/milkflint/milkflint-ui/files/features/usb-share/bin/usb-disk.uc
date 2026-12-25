// Mounts a USB disk and remembers it. The USB sharing page (rpcd.uc) and the
// script that formats a disk both use this.
'use strict';

import { cursor } from 'uci';
import { popen, readfile, unlink } from 'fs';

function sh(cmd) {
	const p = popen(cmd, 'r');
	if (!p)
		return '';
	const v = p.read('all') ?? '';
	p.close();
	return v;
}

export function blkid_field(dev, field) {
	if (!match(dev, /^sd[a-z]+[0-9]*$/))
		return '';
	return trim(sh('blkid -o value -s ' + field + ' /dev/' + dev + ' 2>/dev/null'));
};

export function disk_serial(name) {
	// device is the SCSI disk. Above it are the target, the host, the USB interface and the USB device.
	return trim(readfile(`/sys/block/${name}/device/../../../../serial`) ?? '');
};

// What is on the disk: the UUID of its partition table, or of its file system. The serial
// number of a dock stays the same when somebody puts another disk in it, and this does not.
export function disk_mark(name) {
	return trim(replace(sh(`blkid -p -o value -s PTUUID -s UUID /dev/${name} 2>/dev/null`), /[ \t\r\n]+/g, ' '));
};

// The maker and the model, for example "Samsung SSD T7".
export function disk_name(name) {
	const word = (file) => trim(readfile(`/sys/block/${name}/device/${file}`) ?? '');
	return trim(word('vendor') + ' ' + word('model'));
};

// Which drawing the page shows: a small disk with no moving parts, or a hard disk. Many
// USB sticks say that they rotate, but they also say that they are removable.
export function disk_ssd(name) {
	const word = (file) => trim(readfile(`/sys/block/${name}/${file}`) ?? '');
	return word('queue/rotational') != '1' || word('removable') == '1';
};

// The file system of the mounted USB disk that has this folder.
export function mounted_fs(path) {
	for (let line in split(readfile('/proc/mounts') ?? '', '\n')) {
		const f = split(line, ' ');
		if (index(f[0], '/dev/sd') == 0 && index(path + '/', f[1] + '/') == 0)
			return f[2];
	}
	return '';
};

// The part of the UUID that names the folder of a disk and its entry in fstab.
export function disk_key(dev) {
	return substr(replace(blkid_field(dev, 'UUID'), /[^A-Za-z0-9]/g, ''), 0, 16);
};

// The folder comes from the file system, so a disk has the same one in each USB port.
export function disk_folder(dev) {
	return '/mnt/usb-' + disk_key(dev);
};

// Holds the id of a disk that a person ejected, so the page can say that it can be
// unplugged. The hotplug script removes it when the disk is removed.
export function ejected_mark(name) {
	return '/tmp/milkflint-usb-ejected-' + name;
};

// Samba uses UTF-8. Without these options the kernel reads the names on a disk from a PC as Latin-1.
function mount_options(fstype) {
	return { vfat: 'utf8', ntfs: 'iocharset=utf8' }[fstype] ?? '';
}

// Mount a partition. With its entry in fstab, OpenWrt mounts it again each time it
// appears. OpenWrt ignores the disk_ options: they name a disk that is not connected.
export function mount_disk(dev) {
	const key = disk_key(dev);
	const folder = disk_folder(dev);
	const options = mount_options(blkid_field(dev, 'TYPE'));
	if (key == '')
		return false;
	if (system(`mkdir -p '${folder}' && mount ${options ? '-o ' + options : ''} /dev/${dev} '${folder}' >/dev/null 2>&1`) != 0) {
		// If the empty folder stays, Samba saves files in it, on the router itself.
		system(`rmdir '${folder}' >/dev/null 2>&1`);
		return false;
	}
	const name = replace(dev, /[0-9]+$/, '');
	unlink(ejected_mark(name));
	const sectors = +trim(readfile(`/sys/block/${name}/size`) ?? '0');
	const entry = 'mf_usb_' + key;
	const c = cursor();
	c.load('fstab');
	c.set('fstab', entry, 'mount');
	c.set('fstab', entry, 'enabled', '1');
	c.set('fstab', entry, 'uuid', blkid_field(dev, 'UUID'));
	c.set('fstab', entry, 'target', folder);
	if (options)
		c.set('fstab', entry, 'options', options);
	c.set('fstab', entry, 'disk_name', disk_name(name));
	c.set('fstab', entry, 'disk_size', '' + sectors * 512);
	c.set('fstab', entry, 'disk_serial', substr(disk_serial(name), -4));
	c.set('fstab', entry, 'disk_ssd', disk_ssd(name) ? '1' : '0');
	c.commit('fstab');
	return true;
};
