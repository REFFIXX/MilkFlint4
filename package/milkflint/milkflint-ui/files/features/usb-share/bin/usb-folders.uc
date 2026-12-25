// Which folders of a USB disk can be shared. The USB sharing page (rpcd.uc) uses this.
'use strict';

import { lsdir, lstat, mkdir, realpath } from 'fs';

// A larger disk gives one level at a time.
const TREE_FOLDERS = 40;
const TREE_LEVELS = 3;
const LEVEL_FOLDERS = 200;

// Folders that a person does not expect in the list.
function hidden(name) {
	return substr(name, 0, 1) == '.' || name in [ '', 'System Volume Information', '$RECYCLE.BIN', 'lost+found' ];
}

// Samba changes a % in a path, and its settings file cannot keep the other names as they are.
function bad_name(name) {
	return match(name, /  |^ | $|\\|%[^ ]|[[:cntrl:]]/);
}

// The folders in a folder, A to Z. lstat does not follow a link, so a link is not a folder.
// seen.skipped becomes true if a folder is left out because of its name.
function names(folder, seen) {
	const found = filter(lsdir(folder) ?? [], function(name) {
		if (hidden(name) || lstat(folder + '/' + name)?.type != 'directory')
			return false;
		if (!bad_name(name))
			return true;
		seen.skipped = true;
		return false;
	});
	return sort(found, (a, b) => lc(a) < lc(b) ? -1 : lc(a) > lc(b) ? 1 : 0);
}

// Add all folders below root to out. False if there are too many of them, or too many levels.
function walk(root, rel, level, out, seen) {
	for (let name in names(root + '/' + rel, seen)) {
		if (level > TREE_LEVELS || length(out) == TREE_FOLDERS)
			return false;
		push(out, rel + name);
		if (!walk(root, rel + name + '/', level + 1, out, seen))
			return false;
	}
	return true;
}

// The full path of a folder on the disk that is mounted at root, or '' if it cannot be
// shared. rel is relative to root, and '' is the complete disk. With make, the last folder
// is made if it is not there.
export function share_folder(root, rel, make) {
	if (rel == '')
		return make ? '' : root;
	const parts = split(rel, '/');
	if (length(filter(parts, (name) => hidden(name) || bad_name(name))) > 0)
		return '';
	const path = root + '/' + rel;
	if (make && !lstat(path)) {
		const parent = join('/', [ root, ...slice(parts, 0, -1) ]);
		if (match(parts[-1], /[:*?"<>|%]/) || realpath(parent) != parent || !mkdir(path))
			return '';
	}
	// With a link in the path, the real path is different.
	return realpath(path) == path && lstat(path)?.type == 'directory' ? path : '';
};

// The folders below a folder of the disk that is mounted at root. Null if it cannot be shared.
// skipped says that some folders are not in the list, because Samba cannot use their names.
export function folder_list(root, rel) {
	const folder = share_folder(root, rel, false);
	if (folder == '')
		return null;
	if (rel == '') {
		const tree = [];
		const seen = { skipped: false };
		if (walk(root, '', 1, tree, seen))
			return { mode: length(tree) ? 'tree' : 'empty', folders: tree, more: false, ...seen };
	}
	const seen = { skipped: false };
	const all = names(folder, seen);
	return { mode: 'levels', folders: slice(all, 0, LEVEL_FOLDERS), more: length(all) > LEVEL_FOLDERS, ...seen };
};
