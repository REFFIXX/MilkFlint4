import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  conditionOf,
  diskName,
  formatMistakes,
  freeText,
  gb,
  isFormatted,
  shareState,
  spaceOf,
} from '@/features/usb-share/model';

test('the format dialog asks only for what this disk needs', () => {
  const draft = { label: 'DATA', sure: false, word: '' };
  assert.deepEqual(formatMistakes(draft, { word: false, sure: false }), {});
  assert.deepEqual(Object.keys(formatMistakes(draft, { word: true, sure: true })), ['sure', 'word']);
  assert.deepEqual(formatMistakes({ ...draft, sure: true, word: ' Erase ' }, { word: true, sure: true }), {});
  for (const label of ['', 'two words', 'ABCDEFGHIJKL'])
    assert.deepEqual(Object.keys(formatMistakes({ ...draft, label }, { word: false, sure: false })), ['label']);
});

test('the disk of a format is found by its size and serial number, also under another name', () => {
  const format = {
    state: 'error' as const,
    dev: 'sda',
    steps: [],
    at: 0,
    seconds: 0,
    error: 'pulled' as const,
    disk: { model: 'Samsung T7', bytes: 1e12, serial: '4F2A', ssd: true },
  };
  const disk = { name: 'sdb', model: 'Samsung T7', bytes: 1e12, serial: 'S5T74F2A' };
  assert.equal(isFormatted(disk, format), true);
  assert.equal(isFormatted({ ...disk, serial: '91C0' }, format), false);
  const noSerial = { ...format, disk: { ...format.disk, serial: '' } };
  assert.equal(isFormatted({ ...disk, serial: '' }, noSerial), false);
  assert.equal(isFormatted({ ...disk, serial: '', name: 'sda' }, noSerial), true);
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
  const disk = { blank: false, broken: false, part: 'sda1', ejected: false };
  assert.equal(conditionOf(disk), 'ready');
  assert.equal(conditionOf({ ...disk, part: '' }), 'unknown');
  assert.equal(conditionOf({ ...disk, part: '', blank: true }), 'blank');
  assert.equal(conditionOf({ ...disk, part: '', blank: true, broken: true }), 'broken');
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
