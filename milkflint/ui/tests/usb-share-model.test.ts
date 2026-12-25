import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  conditionOf,
  diskName,
  diskSummary,
  formatError,
  formatFailure,
  formatRefusal,
  freeText,
  gb,
  shareState,
  spaceOf,
} from '@/features/usb-share/model';

test('format needs a USB disk name typed back, and ext4 or exFAT', () => {
  assert.equal(formatError('sda', 'ext4', 'sda'), undefined);
  assert.equal(formatError('sda1', 'ext4', 'sda1') !== undefined, true);
  assert.equal(formatError('sda', 'ntfs', 'sda') !== undefined, true);
  assert.equal(formatError('sda', 'ext4', 'yes') !== undefined, true);
});

test('the format dialog names the disk by size, label and serial number', () => {
  const disk = { name: 'sda', bytes: 64 * 1024 ** 3, serial: 'A1B2', label: '', parts: [{ label: 'PHOTOS' }, { label: '' }] };
  assert.equal(diskSummary(disk), 'sda · 64 GB · PHOTOS · serial number A1B2');
  assert.equal(diskSummary({ ...disk, serial: '', label: 'STICK', parts: [] }), 'sda · 64 GB · STICK');
});

test('a refused format says when another disk took the name', () => {
  assert.match(formatRefusal('sda', 'changed'), /Nothing was erased.*Look at the list of disks again/);
  assert.equal(formatRefusal('sda', 'busy'), 'Could not format sda.');
});

test('a format that stopped says why', () => {
  assert.match(formatFailure('busy'), /still uses the disk.*Nothing was erased/);
  assert.match(formatFailure('changed'), /another disk took its place/);
  assert.match(formatFailure('interrupted'), /Format the disk again/);
  assert.equal(formatFailure('partition'), 'Format failed: partition.');
  assert.equal(formatFailure(''), 'Format failed.');
});

test('the size of a disk is in GB or TB of 1000, as on its box', () => {
  assert.equal(gb(388e9), '388 GB');
  assert.equal(gb(1_000_204_886_016), '1.0 TB');
  assert.equal(gb(4e12), '4.0 TB');
});

test('the free space is never more than there is', () => {
  assert.equal(freeText(5e8), 'Less than 1 GB');
  assert.equal(freeText(9.99e9), '9.9 GB');
  assert.equal(freeText(597e9), '597 GB');
  assert.equal(freeText(999.9e9), '999 GB');
  assert.equal(freeText(2.55e12), '2.5 TB');
  assert.equal(freeText(12.7e12), '12 TB');
});

test('a disk is empty, ready, unknown, ejected or absent', () => {
  const disk = { blank: false, part: 'sda1', ejected: false };
  assert.equal(conditionOf(disk), 'ready');
  assert.equal(conditionOf({ ...disk, part: '' }), 'unknown');
  assert.equal(conditionOf({ ...disk, part: '', blank: true }), 'blank');
  assert.equal(conditionOf({ ...disk, ejected: true }), 'ejected');
  assert.equal(conditionOf({ key: '3f2a91c0' }), 'absent');
});

test('a disk with no model is a USB disk', () => {
  assert.equal(diskName({ model: 'Samsung T7' }), 'Samsung T7');
  assert.equal(diskName({ model: '' }), 'USB disk');
});

test('the space bar warns when the disk is almost full, but not if only backups fill it', () => {
  const part = (free: number): { bytes: number; free: number } => ({ bytes: 1000e9, free });
  assert.deepEqual(spaceOf(part(597e9), ['shared']), { percent: 40.3, warning: '', note: '' });
  assert.deepEqual(spaceOf(part(40e9), ['shared']), {
    percent: 96,
    warning: 'Almost full',
    note: 'Delete files, or use another disk for new files.',
  });
  assert.equal(spaceOf(part(40e9), ['shared', 'tm']).note, 'Backups and files share this disk.');
  assert.deepEqual(spaceOf(part(5e8), ['shared']), {
    percent: 100,
    warning: 'Full',
    note: 'Devices cannot save more files.',
  });
  assert.deepEqual(spaceOf(part(5e8), ['tm']), {
    percent: 100,
    warning: '',
    note: 'This is normal. Time Machine deletes its oldest backups when it needs space.',
  });
});

const family = {
  path: '/mnt/usb-3f2a/Family',
  type: 'shared' as const,
  access: 'accounts' as const,
  people: [{ name: 'anna' }, { name: 'ben' }],
  paused: 0,
  missing: false,
};
const state = (more: Partial<Parameters<typeof shareState>[0]>, plugged = true): string[] => {
  const { tone, badge, text } = shareState({ ...family, ...more }, { name: 'Samsung T7', folder: '/mnt/usb-3f2a', plugged });
  return [tone, badge, text];
};

test('a share says what it is and who can open it', () => {
  assert.deepEqual(state({}), ['success', 'On', 'Shared folder · anna, ben']);
  assert.equal(state({ access: 'both', people: [{ name: 'anna' }] })[2], 'Shared folder · anna and guests');
  assert.equal(state({ access: 'guests', people: [] })[2], 'Shared folder · guests only');
  assert.equal(state({ type: 'tm', people: [{ name: 'backup' }] })[2], 'Time Machine · backup');
  assert.equal(state({ path: '/mnt/usb-3f2a/' })[2], 'All of Samsung T7 · anna, ben');
});

test('a share says why nobody can open it', () => {
  const paused = new Date(2026, 11, 24, 12).getTime() / 1000;
  assert.deepEqual(state({ paused }), ['secondary', 'Paused', 'Paused since 24 December. Settings and files are safe.']);
  assert.deepEqual(state({ paused: 1 }), ['secondary', 'Paused', 'Paused. Settings and files are safe.']);
  assert.deepEqual(state({ paused }, false), ['warning', 'Not connected', 'Shared folder · anna, ben']);
  assert.deepEqual(state({ missing: true }), ['warning', 'Folder not found', 'The folder Family is not on the disk.']);
});
