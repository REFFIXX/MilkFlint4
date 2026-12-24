// Share names and paths the USB page will write into samba4. Kept pure so
// the rules can be tested without a router.

import { formatBytes } from '@/lib/format';

export interface UsbShare {
  name: string;
  path: string;
  readOnly: boolean;
  guest: boolean;
  users?: string[];
  kind?: 'share' | 'timemachine';
}

const NAME = /^[A-Za-z0-9._-]{1,32}$/;
/** A disk under /mnt/, or a folder on it, but not /mnt/ itself. */
const ONE_DISK = /^\/mnt\/[^/.]/;
const ACCOUNT = /^[a-z_][a-z0-9_-]{0,31}$/;
const RESERVED_ACCOUNTS = new Set(['root', 'daemon', 'admin', 'nobody', 'ftp', 'network', 'dnsmasq', 'ntp', 'ubus']);

export type DiskReady = 'blank' | 'ready' | 'unreadable';

/** What the USB page says about a disk or partition. */
export function diskState(
  part: { fstype?: string | undefined; ready?: string | undefined } | undefined,
  blank = false,
): DiskReady {
  if (blank || part === undefined) return 'blank';
  if (part.ready === 'blank' || part.ready === 'ready' || part.ready === 'unreadable') return part.ready;
  if ((part.fstype ?? '') === '') return 'unreadable';
  return 'ready';
}

export function formatError(dev: string, fs: string, confirm: string): string | undefined {
  if (!/^sd[a-z]+$/.test(dev)) return 'Only a USB disk can be formatted.';
  if (fs !== 'ext4' && fs !== 'exfat') return 'Choose ext4 for the router, or exFAT for a disk you also plug into a PC.';
  if (confirm !== dev) return `Type ${dev} to confirm. Formatting deletes everything on that disk.`;
  return undefined;
}

/** The disk in words that help a person recognize it. */
export function diskSummary(disk: {
  name: string;
  bytes: number;
  serial: string;
  label: string;
  parts: readonly { label?: string | undefined }[];
}): string {
  const labels = [disk.label, ...disk.parts.map((part) => part.label ?? '')];
  const serial = disk.serial === '' ? '' : `serial number ${disk.serial}`;
  return [disk.name, formatBytes(disk.bytes), ...labels, serial].filter((word) => word !== '').join(' · ');
}

/** What the page says when the router does not start a format. */
export function formatRefusal(dev: string, error: string | undefined): string {
  if (error === 'changed')
    return `Nothing was erased. ${dev} is no longer the disk that this page showed. Look at the list of disks again.`;
  return `Could not format ${dev}.`;
}

/** Why a format that started has stopped, from the word that the router saved. */
export function formatFailure(message: string): string {
  if (message === 'busy')
    return 'Something still uses the disk, for example an open SSH session. Nothing was erased. Close it and try again.';
  if (message === 'changed') return 'Nothing more was written, because another disk took its place.';
  return message === '' ? 'Format failed.' : `Format failed: ${message}.`;
}

/** What the page says when the router cannot mount or unmount a partition. */
export function mountRefusal(part: string, mounting: boolean, error: string | undefined): string {
  if (error === 'ntfs')
    return `Could not mount ${part}. Windows did not close this disk. Connect it to a Windows PC, eject it there, and try again.`;
  if (!mounting) return `Could not unmount ${part}. Something still uses it. Close open files and try again.`;
  return `Could not mount ${part}.`;
}

/** What the page says when the router refuses to save a share. */
export function shareRefusal(name: string, error: string | undefined): string {
  if (error === 'name') return `Another share already has the name “${name}”, or Samba needs that name. Choose a different one.`;
  return `Could not save share “${name}”.`;
}

/** The folders that DLNA can use. The saved one stays in the list if its disk or share is gone. */
export function tvFolders(
  saved: string,
  mounts: readonly string[],
  shares: readonly { name: string; path: string }[],
): { path: string; label: string }[] {
  const found = [
    ...mounts.map((path) => ({ path, label: path })),
    ...shares.filter((share) => ONE_DISK.test(share.path)).map(({ name, path }) => ({ path, label: `${name} · ${path}` })),
  ];
  const list = found.filter((item, at) => found.findIndex((other) => other.path === item.path) === at);
  if (saved !== '' && !list.some((item) => item.path === saved)) list.push({ path: saved, label: `${saved} · not connected` });
  return list;
}

export function diskStateLabel(state: DiskReady): string {
  if (state === 'blank') return 'Empty — format it before you use it';
  if (state === 'unreadable') return 'The router cannot read this format';
  return 'Ready';
}

/** What the page says next to the disk itself. Empty when its partitions tell the rest. */
export function diskNote(disk: { blank?: boolean | undefined; parts: readonly unknown[] }): string {
  if (disk.blank === true) return diskStateLabel('blank');
  if (disk.parts.length === 0) return 'Not empty — it may have files, but it has no partition to mount';
  return '';
}

export function accountError(name: string, password: string): string | undefined {
  if (!ACCOUNT.test(name) || RESERVED_ACCOUNTS.has(name))
    return 'Use a short lowercase name: letters, numbers, dash or underscore.';
  if (password.length < 8) return 'Use at least 8 characters. Do not use the router admin password.';
  if (password.includes('\n') || password.includes('\r')) return 'The password cannot contain a line break.';
  return undefined;
}

/** Why a share cannot be saved, or undefined when it is fine. */
export function shareError(share: UsbShare): string | undefined {
  if (!NAME.test(share.name)) return 'Use a short name: letters, numbers, dot, dash or underscore.';
  if (!share.path.startsWith('/mnt/')) return 'The folder has to be on a USB disk, under /mnt/.';
  if (!ONE_DISK.test(share.path)) return 'This covers every disk. Choose one disk, or a folder on it.';
  if (share.path.includes('..')) return 'The folder cannot step out of /mnt/.';
  if (/['"]/.test(share.path)) return 'The folder name cannot have a quote or an apostrophe.';
  if (share.kind === 'timemachine' && (share.users === undefined || share.users.length === 0))
    return 'Time Machine needs at least one share account.';
  if (share.kind === 'timemachine' && share.guest) return 'Time Machine cannot allow guests.';
  return undefined;
}

/** A folder name the share picker may offer. */
export function folderNameOk(name: string): boolean {
  if (name === '' || name === '.' || name.includes('..') || /['"]/.test(name)) return false;
  if (name.includes('/') || name.includes('\\') || name.includes('\0')) return false;
  return true;
}

export function joinSharePath(mount: string, folder: string): string {
  if (folder === '' || folder === '.') return mount;
  return `${mount.replace(/\/$/, '')}/${folder}`;
}

/** OpenWrt samba4 options for one share. */
export function sambaValues(share: UsbShare): Record<string, string> {
  const tm = share.kind === 'timemachine';
  const users = (share.users ?? []).filter((name) => ACCOUNT.test(name));
  return {
    name: share.name,
    path: share.path,
    read_only: tm ? 'no' : share.readOnly ? 'yes' : 'no',
    guest_ok: tm ? 'no' : share.guest ? 'yes' : 'no',
    create_mask: '0664',
    dir_mask: '0775',
    force_root: '1',
    ...(users.length > 0 ? { users: users.join(' ') } : {}),
    ...(users.length > 0 && (tm || !share.readOnly) ? { write_list: users.join(' ') } : {}),
    ...(tm ? { timemachine: '1' } : {}),
  };
}
