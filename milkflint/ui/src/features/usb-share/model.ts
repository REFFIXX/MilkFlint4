// The rules and texts of the cards. Kept pure, so that they can be tested without a router.

import { formatBytes } from '@/lib/format';
import type { SavedShare } from './schema';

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

/** The headings that get the focus after a change. */
export const diskTitleId = (disk: { name: string } | { key: string }): string =>
  `usb-disk-${'key' in disk ? disk.key : disk.name}`;
export const shareTitleId = (section: string): string => `usb-share-${section}`;
export const ACCOUNTS_TITLE = 'usb-accounts';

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
  kinds: readonly SavedShare['type'][],
): { percent: number; warning: '' | 'Almost full' | 'Full'; note: string } {
  const full = part.free < GB;
  const low = full || part.free < part.bytes * 0.05;
  const used = 100 - (part.free / part.bytes) * 100;
  const percent = Math.round(Math.min(100, Math.max(0, used)) * 10) / 10;
  if (!low) return { percent, warning: '', note: '' };
  if (kinds.every((kind) => kind === 'tm'))
    return { percent, warning: '', note: 'This is normal. Time Machine deletes its oldest backups when it needs space.' };
  if (full) return { percent, warning: 'Full', note: 'Devices cannot save more files.' };
  return {
    percent,
    warning: 'Almost full',
    note: kinds.includes('tm') ? 'Backups and files share this disk.' : 'Delete files, or use another disk for new files.',
  };
}

/** The folder of a share, relative to the folder of its disk. '' is the complete disk. */
export function folderOf(share: { path: string }, root: string): string {
  return share.path.replace(/\/+$/, '').slice(root.length + 1);
}

/** Where a share is: a disk that is connected, or one that the router remembers. */
export interface SharePlace {
  name: string;
  /** The folder of the disk on the router. */
  folder: string;
  plugged: boolean;
}

/** What a person can know of a share at a glance. */
export function shareState(
  share: Pick<SavedShare, 'path' | 'type' | 'access' | 'paused' | 'missing'> & { people: readonly { name: string }[] },
  disk: SharePlace,
): { tone: 'success' | 'warning' | 'secondary'; badge: string; text: string } {
  const folder = folderOf(share, disk.folder);
  const people = share.people.map((person) => person.name).join(', ');
  const who = share.access === 'guests' ? 'guests only' : share.access === 'both' ? `${people} and guests` : people;
  const what = folder === '' ? `All of ${disk.name}` : share.type === 'tm' ? 'Time Machine' : 'Shared folder';
  const text =
    share.type === 'media' ? `Media library${folder === '' ? `, all of ${disk.name}` : ''} · No password` : `${what} · ${who}`;
  if (!disk.plugged) return { tone: 'warning', badge: 'Not connected', text };
  if (share.paused !== 0)
    return { tone: 'secondary', badge: 'Paused', text: `Paused${sinceText(share.paused)}. Settings and files are safe.` };
  if (share.missing) return { tone: 'warning', badge: 'Folder not found', text: `The folder ${folder} is not on the disk.` };
  return { tone: 'success', badge: 'On', text };
}

/** 1 is a pause with no known time. */
function sinceText(paused: number): string {
  if (paused === 1) return '';
  return ` since ${new Date(paused * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}`;
}

export function listed(names: readonly string[]): string {
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}`;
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
  if (message === 'interrupted') return 'The format stopped before it was complete. Format the disk again.';
  return message === '' ? 'Format failed.' : `Format failed: ${message}.`;
}

/** The shares that an account is for. */
export function usersOf<T extends Pick<SavedShare, 'people'>>(shares: readonly T[], account: string): T[] {
  return shares.filter((share) => share.people.some((person) => person.name === account));
}
