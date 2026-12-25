// A share as the USB sharing page knows it, and its settings in samba4. rpcd.uc uses this.
//
// The type of the section is sambashare, or mf_paused for a paused share: the start script
// of Samba reads only sambashare. It also ignores the options that start with mf_.
'use strict';

function words(list) {
	return filter(split(list ?? '', ' '), (word) => word != '');
}

// The choices of a person, from the settings of a share. all_accounts are the names of all
// accounts: Samba lets each of them open an old share that has no users and no guests.
export function share_choices(s, all_accounts) {
	const tm = s.timemachine == '1';
	const writers = words(s.write_list);
	const all_write = s.read_only == 'no';
	let access = s.mf_access;
	let people = map(words(s.mf_people), (word) => {
		const p = split(word, ':');
		return { name: p[0], write: p[1] == '1' };
	});
	// A share from version 3.2.5 or LuCI. With users, Samba refuses guests.
	if (!access) {
		const users = words(s.users);
		access = length(users) == 0 && s.guest_ok == 'yes' ? 'guests' : 'accounts';
		if (access == 'accounts')
			people = map(length(users) ? users : all_accounts, (name) => ({ name, write: all_write || name in writers }));
	}
	return {
		type: tm ? 'tm' : 'shared',
		access,
		people,
		guestWrite: access != 'accounts' && all_write,
		show: s.browseable != 'no',
		// 1 if the time is not known: 0 is a share that is on.
		paused: s['.type'] == 'mf_paused' ? +(s.mf_paused_at ?? 0) || 1 : 0,
	};
};

// Does this share name the account?
export function share_uses(s, name) {
	return name in words(s.users) || length(filter(words(s.mf_people), (word) => split(word, ':')[0] == name)) > 0;
};

// Write the choices of a person to the section of a share. The caller commits them.
export function set_share(c, section, share) {
	const tm = share.type == 'tm';
	const access = tm ? 'accounts' : share.access;
	const names = map(share.people, (p) => p.name);
	const writers = tm ? names : map(filter(share.people, (p) => p.write), (p) => p.name);
	const all_write = access != 'accounts' && share.guestWrite;
	const options = {
		name: share.name,
		path: share.path,
		// With users, Samba refuses guests.
		users: access == 'accounts' ? join(' ', names) : '',
		// write_list wins over read_only.
		write_list: access == 'guests' || all_write ? '' : join(' ', writers),
		read_only: all_write ? 'no' : 'yes',
		guest_ok: access == 'accounts' ? 'no' : 'yes',
		guest_only: access == 'guests' ? 'yes' : '',
		browseable: share.show ? 'yes' : 'no',
		create_mask: '0664',
		dir_mask: '0775',
		// Samba checks the person, and then works on the disk as root. A new disk belongs to root.
		force_root: '1',
		timemachine: tm ? '1' : '',
		mf_access: access,
		mf_people: join(' ', map(share.people, (p) => p.name + ':' + (tm || p.write ? '1' : '0'))),
	};
	for (let option, value in options) {
		if (value == '')
			c.delete('samba4', section, option);
		else
			c.set('samba4', section, option, value);
	}
	if (tm)
		c.foreach('samba4', 'samba', (s) => c.set('samba4', s['.name'], 'macos', '1'));
};
