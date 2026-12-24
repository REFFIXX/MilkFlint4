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
const ACCOUNT = /^[a-z_][a-z0-9_-]{0,31}$/;
const RESERVED_ACCOUNTS = new Set(['root', 'daemon', 'admin', 'nobody', 'ftp', 'network', 'dnsmasq', 'ntp', 'ubus']);

export type DiskCondition = 'blank' | 'ready' | 'unknown' | 'ejected' | 'absent';

/** Which card a disk gets. Only a disk that is not connected has a key. */
export function conditionOf(
  disk: { blank?: boolean | undefined; part: string; ejected: boolean } | { key: string },
): DiskCondition {
  if ('key' in disk) return 'absent';
  if (disk.ejected) return 'ejected';
  if (disk.blank === true) return 'blank';
  return disk.part === '' ? 'unknown' : 'ready';
}

export function diskName(disk: { model: string }): string {
  return disk.model === '' ? 'USB disk' : disk.model;
}

const GB = 1e9;

/** A size as on the box of a disk: 1000 GB is 1.0 TB. */
export function gb(bytes: number): string {
  const n = bytes / GB;
  return n >= 1000 ? `${(n / 1000).toFixed(1)} TB` : `${Math.round(n)} GB`;
}

/** Free space, always rounded down. */
export function freeText(bytes: number): string {
  const n = bytes / GB;
  const tenths = (value: number): string => (Math.floor(value * 10 + 1e-6) / 10).toFixed(1);
  if (n < 1) return 'Less than 1 GB';
  if (n < 10) return `${tenths(n)} GB`;
  if (n < 1000) return `${Math.floor(n + 1e-6)} GB`;
  if (n < 10_000) return `${tenths(n / 1000)} TB`;
  return `${Math.floor(n / 1000)} TB`;
}

/** What the space bar shows, for a disk with shares of these kinds. */
export function spaceOf(
  part: { bytes: number; free: number },
  kinds: readonly UsbShare['kind'][],
): { percent: number; warning: '' | 'Almost full' | 'Full'; note: string } {
  const full = part.free < GB;
  const low = full || part.free < part.bytes * 0.05;
  const used = 100 - (part.free / part.bytes) * 100;
  const percent = Math.round(Math.min(100, Math.max(0, used)) * 10) / 10;
  if (!low) return { percent, warning: '', note: '' };
  if (kinds.every((kind) => kind === 'timemachine'))
    return { percent, warning: '', note: 'This is normal. Time Machine deletes its oldest backups when it needs space.' };
  if (full) return { percent, warning: 'Full', note: 'Devices cannot save more files.' };
  return {
    percent,
    warning: 'Almost full',
    note: kinds.includes('timemachine')
      ? 'Backups and files share this disk.'
      : 'Delete files, or use another disk for new files.',
  };
}

/** What a share is, and who can open it. Samba refuses guests if the share has accounts. */
export function shareLine(
  share: Pick<UsbShare, 'path' | 'guest'> & { users?: string[] | undefined; kind?: UsbShare['kind'] | undefined },
  disk: string,
  folder: string,
): string {
  const all = share.path.replace(/\/+$/, '') === folder;
  const what = all ? `All of ${disk}` : share.kind === 'timemachine' ? 'Time Machine' : 'Shared folder';
  const users = share.users ?? [];
  const who = users.length > 0 ? users.join(', ') : share.guest ? 'guests only' : 'People with accounts';
  return `${what} · ${who}`;
}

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
  if (!/^\/mnt\/[^/.]/.test(share.path)) return 'This covers every disk. Choose one disk, or a folder on it.';
  if (share.path.includes('..')) return 'The folder cannot step out of /mnt/.';
  if (share.kind === 'timemachine' && (share.users === undefined || share.users.length === 0))
    return 'Time Machine needs at least one share account.';
  if (share.kind === 'timemachine' && share.guest) return 'Time Machine cannot allow guests.';
  return undefined;
}

/** A folder name the share picker may offer. */
export function folderNameOk(name: string): boolean {
  if (name === '' || name === '.' || name === '..') return false;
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
