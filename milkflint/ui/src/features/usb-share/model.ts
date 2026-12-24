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

/** Folders MiniDLNA should publish: Samba paths under /mnt/ when any are valid, otherwise mounted paths under /mnt/. */
export function dlnaDirs(shares: readonly { path: string }[], mounts: readonly string[]): string[] {
  const ok = (path: string): boolean => path.startsWith('/mnt/') && !path.includes('..') && !path.includes("'");
  const fromShares = [...new Set(shares.map((share) => share.path).filter(ok))];
  if (fromShares.length > 0) return fromShares;
  return [...new Set(mounts.filter(ok))];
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
    ...(users.length > 0 ? { users: users.join(' '), write_list: users.join(' ') } : {}),
    ...(tm ? { timemachine: '1' } : {}),
  };
}
