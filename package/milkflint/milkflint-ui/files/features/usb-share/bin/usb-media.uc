// Media libraries: folders that TVs can play with DLNA. The USB sharing page (rpcd.uc), the
// script that formats a disk and the hotplug script use this.
'use strict';

import { cursor } from 'uci';
import { mounted_fs } from '/usr/libexec/milkflint/usb-disk.uc';

// All media libraries, also the paused ones.
export function media_libraries() {
	const c = cursor();
	const out = [];
	c.foreach('milkflint', 'usb_media', function(s) {
		const disk = match(s.path, /^\/mnt\/usb-([^\/]+)$/);
		push(out, {
			section: s['.name'],
			// The last folder, or the name of the disk.
			name: disk ? c.get('fstab', 'mf_usb_' + disk[1], 'disk_name') || 'USB disk' : split(s.path, '/')[-1],
			path: s.path,
			paused: +(s.paused_at ?? 0),
		});
	});
	return out;
};

// MiniDLNA gets the folders that are not paused and whose disk is mounted. It looks for them
// only when it starts. Without a folder it does not run.
export function apply_media() {
	const dirs = map(filter(media_libraries(), (m) => !m.paused && mounted_fs(m.path) != ''), (m) => m.path);
	const c = cursor();
	c.set('minidlna', 'config', 'minidlna');
	c.set('minidlna', 'config', 'enabled', length(dirs) ? '1' : '0');
	if (length(dirs)) {
		c.set('minidlna', 'config', 'user', 'root');
		c.set('minidlna', 'config', 'friendly_name', 'MilkFlint');
		c.set('minidlna', 'config', 'interface', 'br-lan');
		c.set('minidlna', 'config', 'port', '8200');
		c.set('minidlna', 'config', 'inotify', '1');
		c.set('minidlna', 'config', 'media_dir', dirs);
	}
	c.commit('minidlna');
	for (let action in length(dirs) ? [ 'enable', 'restart' ] : [ 'stop', 'disable' ])
		system(`/etc/init.d/minidlna ${action} >/dev/null 2>&1`);
};
